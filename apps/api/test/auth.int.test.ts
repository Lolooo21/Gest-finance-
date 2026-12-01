import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import jwt from "jsonwebtoken";
import { authenticator } from "otplib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { get, owner, post, resetDb, sessionCookies, startApp, admin } from "./helpers.js";

let app: NestFastifyApplication;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());
beforeEach(() => resetDb(app));

describe("inscription et connexion", () => {
  it("inscrit un propriétaire, pose des cookies HttpOnly/Strict et stocke un hash Argon2id", async () => {
    const res = await post(app, "/auth/register", owner());
    expect(res.statusCode).toBe(201);
    const cookie = res.cookies.find((c) => c.name === "access")!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Strict");
    const user = await admin.user.findFirstOrThrow();
    expect(user.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(JSON.stringify(res.json())).not.toContain("passwordHash");
  });

  it("refuse un mot de passe trop court et un e-mail invalide", async () => {
    expect((await post(app, "/auth/register", { ...owner(), password: "court" })).statusCode).toBe(400);
    expect((await post(app, "/auth/register", { ...owner(), email: "pas-un-mail" })).statusCode).toBe(400);
  });

  it("répond identiquement pour un compte inconnu et un mauvais mot de passe", async () => {
    await post(app, "/auth/register", owner());
    const bad = await post(app, "/auth/login", { email: owner().email, password: "mauvais-mot-de-passe" });
    const unknown = await post(app, "/auth/login", { email: "inconnu@example.com", password: "mauvais-mot-de-passe" });
    expect(bad.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(bad.json().message).toBe(unknown.json().message);
  });

  it("verrouille le compte après 5 échecs", async () => {
    await post(app, "/auth/register", owner());
    for (let i = 0; i < 5; i++) await post(app, "/auth/login", { email: owner().email, password: "mauvais-mot-de-passe" });
    const locked = await post(app, "/auth/login", { email: owner().email, password: owner().password });
    expect(locked.statusCode).toBe(403);
  });
});

describe("refresh token", () => {
  it("fait tourner le token et révoque tout en cas de réutilisation", async () => {
    const reg = await post(app, "/auth/register", owner());
    const first = sessionCookies(reg);
    const rotated = await post(app, "/auth/refresh", undefined, { refresh: first.refresh! });
    expect(rotated.statusCode).toBe(200);
    const second = sessionCookies(rotated);
    const replay = await post(app, "/auth/refresh", undefined, { refresh: first.refresh! });
    expect(replay.statusCode).toBe(401);
    const afterReplay = await post(app, "/auth/refresh", undefined, { refresh: second.refresh! });
    expect(afterReplay.statusCode).toBe(401);
  });

  it("invalide le refresh token après déconnexion", async () => {
    const reg = await post(app, "/auth/register", owner());
    const s = sessionCookies(reg);
    await post(app, "/auth/logout", undefined, s as Record<string, string>);
    expect((await post(app, "/auth/refresh", undefined, { refresh: s.refresh! })).statusCode).toBe(401);
  });
});

describe("déconnexion", () => {
  const login = async () => sessionCookies(await post(app, "/auth/login", { email: owner().email, password: owner().password }));

  it("coupe aussitôt le jeton d'accès de cet appareil, sans toucher aux autres appareils", async () => {
    await post(app, "/auth/register", owner());
    const phone = await login();
    const laptop = await login();
    expect((await get(app, "/accounts", { access: phone.access! })).statusCode).toBe(200);
    // Rotation : le jeton d'accès renouvelé appartient toujours à la même session.
    const rotated = sessionCookies(await post(app, "/auth/refresh", undefined, { refresh: phone.refresh! }));
    expect((await get(app, "/accounts", { access: rotated.access! })).statusCode).toBe(200);

    expect((await post(app, "/auth/logout", undefined, rotated as Record<string, string>)).statusCode).toBe(200);
    expect((await get(app, "/accounts", { access: rotated.access! })).statusCode).toBe(401);
    expect((await get(app, "/accounts", { access: phone.access! })).statusCode).toBe(401);
    expect((await get(app, "/accounts", { access: laptop.access! })).statusCode).toBe(200);
    expect((await post(app, "/auth/refresh", undefined, { refresh: laptop.refresh! })).statusCode).toBe(200);
  });

  it("ferme la session même sans refresh token (jeton d'accès valide seul), et répond 200 sans aucun cookie", async () => {
    await post(app, "/auth/register", owner());
    const s = await login();
    expect((await post(app, "/auth/logout", undefined, { access: s.access! })).statusCode).toBe(200);
    expect((await get(app, "/accounts", { access: s.access! })).statusCode).toBe(401);
    expect((await post(app, "/auth/refresh", undefined, { refresh: s.refresh! })).statusCode).toBe(401);
    expect((await post(app, "/auth/logout")).statusCode).toBe(200);
  });

  it("ne ferme pas la session d'un autre utilisateur avec un jeton d'accès forgé ou expiré", async () => {
    await post(app, "/auth/register", owner());
    const victim = await login();
    const { sessionId } = await admin.refreshToken.findFirstOrThrow({ where: { revokedAt: null }, orderBy: { createdAt: "desc" } });
    const attacker = sessionCookies(await post(app, "/auth/register", owner(2)));
    const me = await admin.user.findFirstOrThrow({ where: { email: owner(2).email } });
    const secret = process.env.JWT_SECRET!;
    // Jeton bien signé de l'attaquant mais portant la session de la victime : la révocation est bornée à son propre utilisateur.
    const forged = jwt.sign({ userId: me.id, householdId: me.householdId, role: "OWNER", sv: 0, sid: sessionId }, secret, { algorithm: "HS256", expiresIn: "15m" });
    await post(app, "/auth/logout", undefined, { access: forged });
    // Jeton expiré : ignoré.
    const victimUser = await admin.user.findFirstOrThrow({ where: { email: owner().email } });
    const expired = jwt.sign({ userId: victimUser.id, householdId: victimUser.householdId, role: "OWNER", sv: 0, sid: sessionId }, secret, { algorithm: "HS256", expiresIn: -10 });
    await post(app, "/auth/logout", undefined, { access: expired });
    expect((await get(app, "/accounts", { access: victim.access! })).statusCode).toBe(200);
    expect((await get(app, "/accounts", { access: attacker.access! })).statusCode).toBe(200);
  });

  it("note la déconnexion dans le journal d'audit", async () => {
    await post(app, "/auth/register", owner());
    const s = await login();
    await post(app, "/auth/logout", undefined, s as Record<string, string>);
    expect(await admin.auditLog.count({ where: { action: "auth.logout" } })).toBe(1);
  });
});

describe("2FA TOTP", () => {
  it("exige le code après activation", async () => {
    const reg = await post(app, "/auth/register", owner());
    const s = sessionCookies(reg);
    const setup = await post(app, "/auth/2fa/setup", undefined, { access: s.access! });
    const { secret } = setup.json();
    expect((await post(app, "/auth/2fa/enable", { code: "000000" }, { access: s.access! })).statusCode).toBe(401);
    // Même code réutilisé pour le test d'anti-rejeu : en le régénérant, un passage de pas (30 s) entre les deux appels donnait un
    // code différent, légitimement accepté (test instable).
    const used = authenticator.generate(secret);
    expect((await post(app, "/auth/2fa/enable", { code: used }, { access: s.access! })).statusCode).toBe(200);

    const noCode = await post(app, "/auth/login", { email: owner().email, password: owner().password });
    expect(noCode.statusCode).toBe(401);
    // Anti-rejeu : le code qui a servi à l'activation est refusé ; celui du pas suivant (dans la fenêtre de tolérance) passe, une fois.
    const replay = await post(app, "/auth/login", { email: owner().email, password: owner().password, totp: used });
    expect(replay.statusCode).toBe(401);
    const next = authenticator.clone({ epoch: Date.now() + 30_000 }).generate(secret);
    const withCode = await post(app, "/auth/login", { email: owner().email, password: owner().password, totp: next });
    expect(withCode.statusCode).toBe(200);
    expect((await post(app, "/auth/login", { email: owner().email, password: owner().password, totp: next })).statusCode).toBe(401);
  });
});

describe("accès protégé", () => {
  it("refuse sans cookie ou avec un jeton falsifié", async () => {
    expect((await get(app, "/household/members")).statusCode).toBe(401);
    expect((await get(app, "/household/members", { access: "faux.jeton.ici" })).statusCode).toBe(401);
  });
});
