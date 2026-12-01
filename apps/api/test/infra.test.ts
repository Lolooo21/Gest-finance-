/* eslint-disable @typescript-eslint/no-explicit-any -- les fichiers YAML analysés sont des structures libres : on les vérifie par leurs valeurs */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { API_ROUTE_PREFIXES } from "@gest-finance/shared";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
// `merge: true` : Compose applique les alias de fusion (<<: *hardening), pas l'analyseur YAML par défaut.
const yaml = (p: string) => parse(read(p), { merge: true }) as Record<string, any>;

const prod = yaml("infra/docker/compose.prod.yml");
const services = prod.services as Record<string, any>;

describe("pile de production (compose.prod.yml)", () => {
  it("ne publie aucun port : l'accès passe uniquement par Tailscale", () => {
    for (const [name, s] of Object.entries(services)) expect(s.ports, `${name} publie des ports`).toBeUndefined();
  });

  it("applique le durcissement à tous les conteneurs applicatifs", () => {
    for (const name of ["postgres", "migrate", "api", "proxy", "tailscale", "backup"]) {
      const s = services[name];
      expect(s.read_only, `${name} : read_only`).toBe(true);
      expect(s.cap_drop, `${name} : cap_drop`).toEqual(["ALL"]);
      expect(s.security_opt, `${name} : no-new-privileges`).toContain("no-new-privileges:true");
      expect(s.deploy?.resources?.limits?.memory, `${name} : limite mémoire`).toBeTruthy();
    }
  });

  it("n'utilise aucune image « latest » ni sans version", () => {
    for (const [name, s] of Object.entries(services)) {
      const image = String(s.image ?? "");
      if (image.startsWith("ghcr.io/lolooo21/")) continue; // images du projet : étiquette de version configurable
      expect(image, `${name}`).toMatch(/:v?[0-9][\w.-]*$/);
      expect(image).not.toMatch(/:latest$/);
    }
  });

  it("garde les secrets hors de l'environnement : uniquement des fichiers", () => {
    const secrets = Object.keys(prod.secrets);
    for (const name of ["postgres_password", "database_owner_url", "database_url", "database_system_url", "jwt_secret", "field_encryption_key", "ts_authkey", "age_recipient", "rclone_conf"]) {
      expect(secrets).toContain(name);
      expect(prod.secrets[name].file).toMatch(/^\.\.\/\.\.\/secrets\//);
    }
    for (const [name, s] of Object.entries(services)) {
      for (const [key, value] of Object.entries((s.environment ?? {}) as Record<string, string>)) {
        if (/PASSWORD|SECRET|KEY|TOKEN|DATABASE_\w*URL/i.test(key)) {
          expect(key, `${name}.${key}`).toMatch(/_FILE$|^TS_AUTHKEY$/);
          expect(String(value), `${name}.${key}`).toMatch(/^(\/run\/secrets\/|file:\/run\/secrets\/)/);
        }
      }
    }
  });

  it("sépare les rôles de base de données : seul le service de migration connaît le propriétaire", () => {
    const secretsOf = (name: string) => (services[name].secrets ?? []) as string[];
    expect(secretsOf("migrate")).toEqual(expect.arrayContaining(["database_owner_url", "database_url", "database_system_url"]));
    expect(secretsOf("api")).toEqual(expect.arrayContaining(["database_url", "database_system_url"]));
    for (const name of Object.keys(services)) {
      if (name !== "migrate") expect(secretsOf(name), name).not.toContain("database_owner_url");
    }
    const migrate = JSON.stringify(services.migrate.entrypoint);
    expect(migrate).toContain("prisma migrate deploy");
    expect(migrate).toContain("scripts/setup-roles.mjs");
    const api = (services.api.environment ?? {}) as Record<string, string>;
    expect(Object.keys(api).some((k) => k.startsWith("DATABASE_OWNER_URL"))).toBe(false);
  });

  it("la migration RLS active la sécurité par ligne et ne contient aucun mot de passe", () => {
    const sql = read("apps/api/prisma/migrations/20261021160000_rls_foyer/migration.sql");
    expect(sql).toMatch(/CREATE ROLE gest_app .*NOBYPASSRLS/);
    expect(sql).toMatch(/CREATE ROLE gest_system .*BYPASSRLS/);
    expect(sql).not.toMatch(/PASSWORD/i);
    expect(sql).not.toMatch(/GRANT[^;]*(BankAccount|Transaction|RecurringRule|PayslipImport)[^;]*TO[^;]*gest_system/);
  });

  it("isole les réseaux : base et sauvegardes sans accès direct depuis Internet", () => {
    expect(prod.networks.backend.internal).toBe(true);
    expect(prod.networks.frontend.internal).toBe(true);
    expect(services.postgres.networks).toEqual(["backend"]);
    expect(services.proxy.networks).toEqual(["frontend"]);
    expect(services.api.networks).toEqual(expect.arrayContaining(["backend", "frontend"]));
    expect(services.migrate.networks).toEqual(["backend"]);
  });

  it("démarre les services dans le bon ordre et surveille leur santé", () => {
    expect(services.postgres.healthcheck).toBeTruthy();
    expect(services.migrate.depends_on.postgres.condition).toBe("service_healthy");
    expect(services.api.depends_on.migrate.condition).toBe("service_completed_successfully");
    expect(services.proxy.depends_on.api.condition).toBe("service_healthy");
    expect(services.tailscale.depends_on.proxy.condition).toBe("service_healthy");
    expect(services.migrate.restart).toBe("no");
    for (const name of ["postgres", "api", "proxy", "tailscale", "backup"]) expect(services[name].restart).toBe("unless-stopped");
  });

  it("autorise l'exécution sur le tmpfs de l'API et de migrate seulement (module natif de SWC), avec nosuid/nodev et une taille bornée", () => {
    for (const name of ["api", "migrate"]) {
      const tmp = String(services[name].tmpfs[0]);
      expect(tmp, name).toMatch(/\bexec\b/);
      expect(tmp, name).toMatch(/nosuid/);
      expect(tmp, name).toMatch(/nodev/);
      expect(tmp, name).toMatch(/size=\d+m/);
    }
    for (const name of ["postgres", "proxy", "tailscale", "backup"]) {
      expect(JSON.stringify(services[name].tmpfs), `${name} : tmpfs sans exécution`).not.toMatch(/exec/);
    }
  });

  it("réserve Tailscale au profil « prod » et le retire de la CI", () => {
    expect(services.tailscale.profiles).toEqual(["prod"]);
    const ci = yaml("infra/docker/compose.ci.yml");
    expect(ci.services.proxy.ports).toEqual(["127.0.0.1:8080:8080"]);
    expect(ci.services.proxy.networks).toContain("ci"); // un port ne peut pas être publié depuis un réseau interne
  });

  it("serve Tailscale vers le proxy interne en HTTPS", () => {
    const serve = JSON.parse(read("infra/tailscale/serve.json"));
    expect(serve.TCP["443"].HTTPS).toBe(true);
    expect(JSON.stringify(serve.Web)).toContain("http://proxy:8080");
  });
});

describe("images Docker", () => {
  const dockerfiles = ["infra/docker/api.Dockerfile", "infra/docker/proxy.Dockerfile", "infra/backup/Dockerfile"];

  it("tournent sans privilèges root et déclarent une vérification de santé", () => {
    for (const f of dockerfiles) {
      const text = read(f);
      const finalStage = text.split(/^FROM /m).pop()!;
      expect(finalStage, `${f} : USER`).toMatch(/^USER (node|app)$/m);
      expect(finalStage, `${f} : HEALTHCHECK`).toMatch(/^HEALTHCHECK /m);
    }
  });

  it("épinglent leurs images de base sur une version et ne contiennent aucun secret", () => {
    for (const f of dockerfiles) {
      const text = read(f);
      for (const [, image] of text.matchAll(/^FROM (\S+)/gm)) {
        if (["base", "build", "runtime", "web-build"].includes(image!)) continue;
        expect(image, `${f}`).toMatch(/:[0-9][\w.-]*/);
        expect(image).not.toMatch(/:latest/);
      }
      expect(text, `${f}`).not.toMatch(/^\s*(ENV|ARG)\s+\S*(PASSWORD|SECRET|TOKEN|PRIVATE)\S*[= ]/im);
    }
  });

  it("l'image de l'API charge TypeScript depuis un dossier hors node_modules et ne copie aucun secret", () => {
    const api = read("infra/docker/api.Dockerfile");
    expect(api).toContain("--frozen-lockfile");
    expect(api).toContain("prisma generate");
    expect(api).not.toMatch(/COPY .*(\.env|secrets)/);
    expect(api).not.toContain("pnpm deploy"); // le chargeur swc ne compile pas les paquets copiés dans node_modules
    const tsconfig = JSON.parse(read("infra/docker/api.tsconfig.json"));
    expect(tsconfig.compilerOptions).toMatchObject({ experimentalDecorators: true, emitDecoratorMetadata: true });
    expect(tsconfig.extends).toBeUndefined();
  });

  it("le proxy exécute un Caddy recompilé sans capacité de fichier (compatible cap_drop: ALL)", () => {
    const proxy = read("infra/docker/proxy.Dockerfile");
    expect(proxy).toContain("COPY --from=caddy-build /go/bin/caddy /usr/local/bin/caddy");
    expect(proxy).toMatch(/CMD \["\/usr\/local\/bin\/caddy"/);
  });

  it("l'image d'exécution de l'API applique les correctifs Debian et ne contient ni npm ni Corepack", () => {
    const api = read("infra/docker/api.Dockerfile");
    const runtime = api.split(/^FROM /m).pop()!;
    expect(runtime).toContain("apt-get -y upgrade");
    expect(runtime).toMatch(/rm -rf \/usr\/local\/lib\/node_modules\/npm/);
    expect(runtime).toContain("/usr/local/bin/corepack");
  });

  it(".dockerignore exclut secrets, environnement, historique et dépendances", () => {
    const ignore = read(".dockerignore").split(/\r?\n/);
    for (const entry of [".env", "secrets/", ".git/", "node_modules/"]) expect(ignore).toContain(entry);
  });

  it("le dépôt ne versionne aucun secret ni fichier d'environnement", () => {
    const gitignore = read(".gitignore");
    expect(gitignore).toMatch(/^\.env$/m);
    expect(gitignore).toMatch(/^secrets\/$/m);
  });
});

describe("proxy Caddy", () => {
  const caddy = read("infra/caddy/Caddyfile");

  it("relaie vers l'API chaque préfixe de routes déclaré (sinon 404 du front, comme avant le correctif du proxy)", () => {
    const matcher = /@api path (.+)/.exec(caddy)![1]!.split(/\s+/);
    for (const prefix of API_ROUTE_PREFIXES) {
      expect(matcher, `${prefix} absent du Caddyfile`).toContain(prefix);
      expect(matcher, `${prefix}/* absent du Caddyfile`).toContain(`${prefix}/*`);
    }
  });

  it("est en HTTP interne uniquement, sans API d'administration, avec les en-têtes de sécurité", () => {
    expect(caddy).toContain("auto_https off");
    expect(caddy).toContain("admin off");
    for (const header of ["Strict-Transport-Security", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy", "Content-Security-Policy", "frame-ancestors 'none'"]) {
      expect(caddy).toContain(header);
    }
    expect(caddy).toContain("-Server");
    expect(caddy).not.toMatch(/script-src [^;"]*unsafe-(inline|eval)/);
    expect(caddy).toContain("try_files {path} /index.html");
    expect(caddy).toMatch(/\/sw\.js[^\n]*\n[^\n]*no-cache|no-cache/);
  });
});

/** Droit d'exécution tel que Git le conserve (100755) : fiable aussi sur Windows, où le système de fichiers n'a pas ce droit. */
function isExecutable(file: string): boolean {
  try {
    return execFileSync("git", ["ls-files", "-s", file], { cwd: ROOT, encoding: "utf8" }).startsWith("100755");
  } catch {
    return (statSync(join(ROOT, file)).mode & 0o111) > 0;
  }
}

/** `sh` n'existe pas sous Windows sans Git Bash : la vérification de syntaxe est alors laissée à la CI (Linux). */
const hasSh = (() => {
  try {
    execFileSync("sh", ["-c", "true"]);
    return true;
  } catch {
    return false;
  }
})();

describe("scripts d'exploitation", () => {
  const scripts = ["infra/backup/backup.sh", "infra/backup/restore.sh", "infra/backup/scheduler.sh", "infra/backup/test-backup.sh", "infra/scripts/init-secrets.sh", "infra/scripts/smoke.sh", "infra/scripts/trivy-db.sh"];

  it("sont exécutables, stricts (set -eu) et syntaxiquement valides", () => {
    for (const f of scripts) {
      const text = read(f);
      expect(text.startsWith("#!/bin/sh"), `${f} : shebang`).toBe(true);
      expect(text, `${f} : set -eu`).toMatch(/^set -eu$/m);
      expect(isExecutable(f), `${f} : exécutable`).toBe(true);
      if (hasSh) expect(() => execFileSync("sh", ["-n", join(ROOT, f)]), `${f} : syntaxe`).not.toThrow();
    }
  });

  it("la CI retente les téléchargements fragiles : modules Go de Caddy et base de failles Trivy", () => {
    const proxy = read("infra/docker/proxy.Dockerfile");
    expect(proxy).toContain("--mount=type=cache,id=go-mod,target=/go/pkg/mod");
    expect(proxy).toMatch(/until go get .* && go mod tidy; do/);
    const db = read("infra/scripts/trivy-db.sh");
    expect(db).toContain("--download-db-only");
    expect(db).toContain("ghcr.io/aquasecurity/trivy-db:2");
    // Chaque analyse Trivy de la CI réutilise la base téléchargée au lieu de la retélécharger.
    for (const wf of ["docker.yml", "security.yml", "publication-auto.yml", "veille-securite.yml"]) {
      const text = read(`.github/workflows/${wf}`);
      expect(text, `${wf} : base téléchargée avec retentatives`).toContain("infra/scripts/trivy-db.sh");
      const runs = text.match(/docker run --rm [^\n]*aquasec\/trivy|docker run --rm [^\n]*"\$TRIVY"/g) ?? [];
      expect(runs.length, `${wf} : analyse Trivy`).toBeGreaterThan(0);
      for (const r of runs) expect(r, `${wf} : ${r}`).toContain("TRIVY_SKIP_DB_UPDATE=true");
    }
  });

  it("la reconstruction automatique installe age avant de préparer les secrets de test", () => {
    const text = read(".github/workflows/publication-auto.yml");
    const install = text.indexOf("apt-get install -y -qq age");
    expect(install, "installation de age").toBeGreaterThan(-1);
    expect(install, "age installé avant init-secrets").toBeLessThan(text.indexOf("sh infra/scripts/init-secrets.sh --ci > /dev/null"));
  });

  it("init-secrets ne régénère jamais un secret existant et restreint les droits", () => {
    const text = read("infra/scripts/init-secrets.sh");
    expect(text).toContain("existe déjà");
    expect(text).toContain("umask 077");
    expect(text).toContain('chmod 700 "$DIR"'); // dossier fermé aux autres utilisateurs
    expect(text).toContain('chmod 644 "$DIR/$1"'); // fichiers lisibles par les conteneurs non root (uid différent de l'hôte)
  });

  it("la sauvegarde refuse une clé privée et n'a besoin que de la clé publique", () => {
    const text = read("infra/backup/backup.sh");
    expect(text).toContain("AGE-SECRET-KEY");
    expect(text).toContain("age -r");
    expect(text).not.toContain("age -d");
  });

  it("la restauration bloque la cible de production sans confirmation explicite", () => {
    expect(read("infra/backup/restore.sh")).toContain("RESTORE_FORCE");
  });
});

describe("CI/CD", () => {
  it("fournit les workflows et la mise à jour automatique des dépendances", () => {
    for (const f of [".github/workflows/ci.yml", ".github/workflows/security.yml", ".github/workflows/docker.yml", ".github/workflows/release.yml", ".github/dependabot.yml"]) {
      expect(existsSync(join(ROOT, f)), f).toBe(true);
      expect(() => yaml(f), `${f} : YAML valide`).not.toThrow();
    }
    const dependabot = yaml(".github/dependabot.yml");
    expect((dependabot.updates as { "package-ecosystem": string }[]).map((u) => u["package-ecosystem"])).toEqual(expect.arrayContaining(["npm", "docker", "github-actions"]));
  });

  it("déclenche CI, images et sécurité sur develop et main (circuit : branche de fonctionnalité -> pull request -> develop -> main)", () => {
    for (const f of [".github/workflows/ci.yml", ".github/workflows/docker.yml", ".github/workflows/security.yml"]) {
      const on = yaml(f).on as Record<string, any>;
      expect(on.push.branches, `${f} : push`).toEqual(expect.arrayContaining(["main", "develop"]));
      expect(on, `${f} : pull_request`).toHaveProperty("pull_request");
    }
    expect(yaml(".github/workflows/security.yml").on).toHaveProperty("workflow_dispatch");
    expect(yaml(".github/workflows/release.yml").on.push.tags).toEqual(["v*"]);
  });

  it("limite les droits des workflows et n'expose aucun secret en clair", () => {
    for (const f of [".github/workflows/ci.yml", ".github/workflows/security.yml", ".github/workflows/docker.yml", ".github/workflows/release.yml"]) {
      const text = read(f);
      expect(yaml(f).permissions, `${f} : permissions`).toBeTruthy();
      expect(text, `${f}`).not.toMatch(/(password|secret|token)\s*:\s*['"]?(?!ci-|\$\{\{)[A-Za-z0-9+/=_-]{20,}/i);
    }
  });
});
