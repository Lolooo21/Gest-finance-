# TODO — suivi d'avancement

Statuts : `À faire` · `En cours` · `En test` · `Terminé` (voir DONE.md)

## Socle
| Tâche | Statut |
|---|---|
| Monorepo pnpm, tsconfig, ESLint | Terminé |
| Compose dev (Postgres, Redis) | Terminé (non démarré/testé) |
| CI de base (lint, typecheck, tests, audit, Gitleaks) | Terminé (exécutée sur chaque pull request) |
| Push GitHub | Terminé |
| Dockerfiles multi-stage non-root, compose prod + Caddy + Tailscale | Terminé (jalon 8a) ; construction, démarrage, test de fumée et Trivy vérifiés par la CI GitHub (pas de déploiement réel sur VPS) |
| Premier déploiement réel sur un VPS suivant `docs/deploiement.md` | Terminé (production depuis le 18 novembre 2026, mises à jour automatiques) ; reste : test de restauration d'une sauvegarde |
| Sauvegardes chiffrées (age) + envoi S3 + restauration testée + runbook | Terminé (jalon 8a) |
| Sauvegardes : afficher la date de la dernière sauvegarde dans l'application et alerter si trop ancienne | Terminé (jalon 15) ; reste : notification push en cas d'alerte |
| CI complète : Semgrep, CodeQL (dépôt public), Trivy, hadolint, Gitleaks, build des images + test de fumée | Terminé (jalon 8a) ; « Images Docker » vert ; hadolint/Semgrep corrigés, à confirmer au prochain push sur develop ou à la première pull request |
| CI : e2e Playwright et ZAP baseline | À faire |
| CI : retentatives des téléchargements fragiles (modules Go de Caddy, base de failles Trivy) | Terminé (novembre 2026) |
| Publication des images GHCR signées (tags `v*`) | Terminé (jalon 8a), non exécutée |
| Circuit Git : branche `develop`, workflows déclenchés sur develop/main/PR | Terminé |
| GitHub : définir `develop` par défaut et protéger `develop`/`main` (PR obligatoire, contrôles requis) | À faire (réglage utilisateur) |
| CD : déploiement automatique via Tailscale, rollback | Terminé autrement (jalon 25) : le VPS tire les versions signées chaque nuit, sans accès de GitHub au serveur ; sauvegarde, contrôle de santé et retour arrière testés par la CI ; reste : premier essai réel sur le VPS |
| Veille de sécurité planifiée (dépendances et images publiées, issue d'alerte) | Terminé (jalon 23) ; reconstruction automatique réparée (décembre 2026, age manquant), à confirmer à la prochaine veille |
| Mises à jour de sécurité automatiques (fusion Dependabot, publication si failles corrigées) | Terminé (jalon 24) ; à confirmer à la première pull request Dependabot après fusion ; réglage GitHub « Allow GitHub Actions to create and approve pull requests » à cocher |
| Production : désactiver l'inscription publique une fois le foyer créé | Terminé (jalon 14) |
| Production : rotation des secrets, épinglage des images par empreinte, compilation de l'API (sans chargeur swc) | À faire |

## Features
| Feature | Statut |
|---|---|
| Reste à vivre (`finance-core`) | Terminé (jalon 1) |
| Récurrences (expansion des occurrences) | Terminé (jalon 1) |
| Recalcul du reste à vivre à chaque entrée/sortie (`GET /summary`, recalculé à la lecture ; cache/événements à faire si besoin de perf) | Terminé (jalon 3) |
| Auth foyer : users, Argon2id, 2FA TOTP, rôles OWNER/ADULT/CHILD | Terminé (jalon 2) |
| Passkeys WebAuthn | Terminé (jalon 20) ; reste : essai réel sur iPhone, Android et ordinateur après le déploiement en https |
| Afficher / masquer le mot de passe à la connexion et à l'inscription | Terminé (jalon 12) |
| Réinitialisation du mot de passe par lien e-mail (SMTP en production, Mailpit en développement) | Terminé (jalon 12) ; envoi réel à vérifier avec votre SMTP en production |
| Propriétaire : réinitialiser le mot de passe d'un membre sans e-mail (secours) | Terminé (jalon 16) |
| Sécurité : vérifier au premier déploiement que chaque appareil Tailscale a sa propre IP côté API (limites de débit) | À faire (déploiement) ; Caddy fait confiance à Tailscale (`trusted_proxies` 100.64.0.0/10 et réseaux privés) et transmet l'IP de l'appareil : reste à le constater dans les journaux en production |
| Sécurité : chiffrer d'autres champs sensibles (libellés, montants) ou le disque du VPS | Libellés, employeurs et notes : Terminé (jalon 21) ; montants : non (calculs SQL), à compenser par un disque chiffré sur le VPS |
| Sécurité : jetons d'accès coupés aussi à la simple déconnexion (liste de révocation) | Terminé (novembre 2026) : sessions révocables, voir DONE.md |
| Page de consultation du journal d'audit (API prête : `GET /household/audit`) | Terminé (jalon 16) ; reste : export du journal |
| Comptes bancaires (solde, opérations, IBAN chiffré) | Terminé (jalon 3) ; couleur pastel et correction du solde du jour (novembre 2026) |
| Accueil lisible (carte « Mes comptes », couleurs, courbe de prévision), budgets (couleur, dépense depuis le budget, remise à zéro), objectifs (créer / modifier / supprimer) | En test : tests automatiques verts ; vérification visuelle sur téléphone à faire |
| Revenus/dépenses ponctuels et récurrents : création, liste, suppression | Terminé (jalon 3) ; paiement en plusieurs fois et libellés visibles du formulaire (novembre 2026) |
| Modification d'un compte, d'une opération ou d'une règle (PATCH + édition en ligne) | Terminé (jalon 4) |
| Interface 2FA (activation TOTP depuis le tableau de bord) | Terminé (jalon 4) ; QR code à faire |
| Solde des comptes incluant les occurrences récurrentes échues | Terminé (jalon 4) ; opérations futures exclues du solde du jour et solde de fin de mois (correctif novembre 2026) |
| Occurrences récurrentes affichées dans l'historique des opérations | À faire |
| UI PWA (React/Vite, installable) : connexion, inscription, tableau de bord | Terminé (jalon 3) ; bandeau « Nouvelle version disponible » (novembre 2026, à confirmer sur téléphone à la version suivante) ; lecture hors-ligne à faire |
| Mode confidentialité (masquer les montants) | Terminé (jalon 3) |
| Messages d'erreur clairs, notifications, confirmations, boutons et actions rapides lisibles | Terminé |
| Accessibilité : audit complet (clavier, lecteur d'écran, contrastes) et tests Playwright | À faire |
| Interface : thème sombre, navigation par pages (comptes, opérations, paramètres) si l'écran devient trop long | Navigation par onglets et palette : Terminé (jalon 17) ; reste : thème sombre, vérification visuelle sur téléphone |
| Rappel hebdomadaire « faire les comptes » (planificateur interne + Web Push + bannière) | Terminé (jalon 5) |
| Bilan hebdomadaire interactif (entrées/sorties, récurrences, à venir, « bilan fait ») | Terminé (jalon 5) |
| Rappel : déplacer le planificateur dans un worker dédié (BullMQ) si plusieurs instances de l'API | À faire |
| Rappel : test réel des notifications sur appareil (clés VAPID, navigateur) | À faire — non vérifié ici |
| Rappel : écarts vs budget dans le bilan (dépend des enveloppes) | Terminé (jalon 10) |
| Documents : upload, antivirus, chiffrement | À faire |
| Lecture des fiches de paie (PDF numérique, parseur générique, validation humaine, anti-doublon, sans conservation) | Terminé (jalon 6) ; à confronter à de vraies fiches |
| Fiches de paie : OCR des scans et photos (Tesseract) | Terminé (jalon 22) ; reste : à confronter à vos vraies photos, redressement automatique d'une photo de travers, PDF scannés hors JPEG (fax, JBIG2) |
| Fiches de paie : lecture robuste (espaces insécables, position des fragments, libellés élargis, plage de dates, employeur par forme juridique) | Terminé |
| Fiches de paie : parseurs par employeur / logiciel de paie selon vos vrais PDF | En cours : dépend de vos vrais PDF (utiliser `pnpm payslip:debug --anonymize`) |
| Fiches de paie : isoler l'extraction PDF dans un processus ou worker avec délai maximal | OCR : Terminé (jalon 22, thread dédié, 60 s, une lecture à la fois) ; reste : extraction du texte des PDF numériques |
| Fiches de paie : conservation chiffrée du PDF dans le coffre-fort | À faire |
| Page actualités financières : taux réglementés, indicateurs de marché automatiques, fiches d'épargne, simulateur d'intérêts | Terminé (jalon 7) ; appels réels BCE/Eurostat à vérifier chez vous (`pnpm market:check`) |
| Actualités : confirmer chez vous les 3 indicateurs avec `pnpm market:check` (taux de dépôt BCE vérifié ; OAT et inflation corrigés, à confirmer) | En test |
| Actualités : taux réglementés à mettre à jour à chaque arrêté (1er février / 1er août) ; taux du CEL non renseigné | À faire (récurrent) |
| Actualités : historique et graphiques des indicateurs, alerte quand un taux change | À faire |
| Actualités : comparaison des taux de crédit et simulateur de crédit conso/immo | À faire |
| Actualités : lecture automatique des taux réglementés depuis une source officielle (aujourd'hui saisie à la main) | À faire |

## Sécurité
| Tâche | Statut |
|---|---|
| Modèle de menaces v0 | Terminé |
| Garde `householdId` (issu du JWT) + tests IDOR | Terminé (jalon 2) |
| RLS PostgreSQL (défense en profondeur) | Terminé (jalon 8b) |
| Chiffrement AES-256-GCM de l'IBAN | Terminé (jalon 3) |
| Chiffrement des documents | À faire (avec le coffre-fort) |
| Rate limiting, Helmet/CSP, audit log | Terminé (jalon 2) |
| Journalisation des erreurs 5xx sans fuite de données + diagnostic de base non migrée au démarrage | Terminé |
| Sauvegardes chiffrées + runbook de restauration | Terminé (jalon 8a) |

## Tests
| Tâche | Statut |
|---|---|
| Unitaires `finance-core` (100 %) | Terminé |
| Intégration API (Postgres réel) | Terminé (256 tests, exécutés par la CI) |
| Tests du front (Vitest + Testing Library) | Terminé (113 tests) |
| E2E Playwright | À faire |
| Sécurité (SAST, DAST, dépendances, images) | Terminé hors DAST : Semgrep, CodeQL, audit des dépendances, Trivy, Gitleaks en CI ; tests CSRF, force brute, sessions, JWT, injection SQL (jalon 14) ; ZAP (DAST) à faire |

---

## Backlog d'idées (priorisé) — toutes `À faire`
Priorité : **P1** = MVP évolutif · **P2** = version 2 · **P3** = plus tard.

### Intelligence et automatisation (100 % local, aucune donnée envoyée à un tiers)
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Import de relevés bancaires CSV/OFX (PDF en repli OCR) + rapprochement avec opérations déjà saisies | P1 · **Terminé (jalon 11a)** ; reste : PDF, catégorie à l'import | Parser par format, aperçu avant validation, empreinte (hash) par opération pour l'idempotence ; PDF plus tard car moins fiable |
| Catégorisation automatique (règles + apprentissage des corrections) | P1 · **Terminé (jalon 11b)** ; reste : règles par montant, catégorie à la création d'une récurrence détectée | Règles par libellé/montant d'abord, puis classifieur léger local (naïve Bayes/TF-IDF) ; chaque correction crée ou ajuste une règle |
| Détection des doublons | P1 · **Terminé (jalon 11a)** : empreinte par ligne, rapprochement ± 2 jours | Fait partie du rapprochement d'import (même date ± 2 j, montant, libellé proche) |
| Détection des abonnements et récurrences oubliées + alerte hausse de prix | P1 · **Terminé (jalon 13)** ; reste : notification push d'une hausse, détection sur montants variables (énergie) | Détecter les montants périodiques dans l'historique → proposer de créer une `RecurringRule` ; alerte si variation > seuil configurable |
| Détection d'anomalies (dépense inhabituelle, prime absente de la fiche de paie, prélèvement en double) | P2 | Comparer à la médiane par catégorie ; comparer fiche de paie courante à la précédente |

### Prévision et pilotage
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Reste à vivre prévisionnel à 30/60/90 jours | P1 · **Terminé (jalon 9a)** | Réutilise `occurrences()` et `resteAVivre()` de `finance-core` ; ajouter une fonction `projectBalance()` pure + alerte si solde projeté < 0 |
| Enveloppes et budgets par catégorie, alerte à 80 % du plafond | P1 · **Terminé (jalon 10)** ; remise à zéro manuelle seulement et détail des sorties (décembre 2026) ; reste : notification push quand un budget passe 80 %/100 %, budgets par membre | Alerte à 80 % et 100 %, report optionnel du reliquat au mois suivant |
| Provisions lissées des dépenses annuelles (impôts, assurances, vacances, rentrée) | P2 | Mensualité = montant annuel / 12 déduite du reste à vivre ; lien avec les enveloppes |
| Simulateur « et si ? » (crédit, changement de salaire, dépense ponctuelle) | P2 | Scénarios non persistés dans les vraies données, comparés au prévisionnel ; s'appuie sur `projectBalance()` |

### Spécifique à un foyer de 5
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Multi-membres avec rôles, comptes individuels/joints, vues par personne | P1 · **Terminé (jalon 18)**, vue appliquée au reste à vivre, au prévisionnel et aux budgets ; reste : compte personnel visible aussi d'un second membre choisi, bilan de la semaine par vue | Étend le modèle `User`/RLS : rôles OWNER / ADULTE / ENFANT (lecture seule) ; propriété d'un compte = individuel ou joint |
| Argent de poche et objectifs des enfants (mode lecture seule) | P2 | Sous-compte virtuel par enfant, versement récurrent, vue simplifiée sans autres données du foyer |
| Suivi du coût par enfant (cantine, activités, santé) | P3 | Étiquette « bénéficiaire » sur les opérations plutôt qu'un modèle séparé |

### Objectifs et patrimoine
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Objectifs d'épargne avec progression et versement mensuel conseillé | P2 · **Terminé (jalon 9b)** | Versement conseillé = reste / mois restants, plafonné par le reste à vivre |
| Suivi du patrimoine net avec courbe d'évolution | P2 | Snapshot mensuel : comptes + épargne − crédits |
| Suivi des crédits : tableau d'amortissement, simulation de remboursement anticipé | P2 | Fonctions pures dans `finance-core` (mensualité, capital restant dû, économie d'intérêts) |

### Documents et rappels
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Rappel hebdomadaire interactif : push → assistant « bilan de la semaine » en 2 minutes | P1 · **Terminé (jalon 5, enrichi aux jalons 9 à 13)** | Remplace le rappel simple : opérations à valider, écarts vs budget, reste à vivre ; état « bilan fait » enregistré |
| Coffre-fort de justificatifs (factures, contrats, garanties) avec rappels d'échéance (fin de garantie, résiliation d'assurance) | P2 | Réutilise le stockage chiffré des documents ; date d'échéance + alerte J-60/J-30 (loi Hamon / résiliation infra-annuelle) |
| OCR des tickets et factures (pas seulement fiches de paie) | P3 | Même pipeline worker local (Tesseract), validation humaine obligatoire |

### Sécurité et confiance
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Passkeys WebAuthn (verrouillage biométrique) en plus ou à la place du TOTP | P1 · **Terminé (jalon 20)** | Intégré à l'auth dès le jalon 2 plutôt qu'en ajout tardif |
| Chiffrement des champs sensibles (E2E complet = option ultérieure) | P1 · **Terminé (jalon 21)** ; reste : rotation de la clé | E2E complet empêcherait parsing/catégorisation côté serveur et le reste à vivre : on garde le chiffrement applicatif des champs + volume chiffré ; E2E à reconsidérer plus tard |
| Mode confidentialité (masquer les montants d'un geste) | P1 · **Terminé (jalon 3)** | Purement front, quasi gratuit, stocké par appareil |
| Export complet et suppression des données (RGPD) + sauvegardes chiffrées automatiques | P1 · **Terminé (jalon 19)** ; reste : export CSV des opérations pour un tableur | Export JSON/CSV + documents ; suppression vérifiée ; sauvegarde quotidienne chiffrée avec test de restauration en CI |
| Journal d'audit des accès et modifications (consultable par le propriétaire) | P1 · **Terminé (jalon 16)** | Déjà prévu en base ; ajouter une page de consultation |

### IA locale
| Idée | Prio | Notes / ajustements |
|---|---|---|
| Extraction fiches de paie et catégorisation en local (Tesseract + règles ; petit modèle auto-hébergé en option) | P1 · **Terminé (jalons 6, 11b et 22)** | Conteneur worker sans accès réseau sortant ; modèle LLM local seulement si les règles sont insuffisantes |

### Simulateurs bancaires (ajout)
| Idée | Prio | Notes / faisabilité des données |
|---|---|---|
| Simulateur de crédit conso / immo : mensualité, coût total, TAEG, assurance, tableau d'amortissement, capacité d'emprunt (taux d'endettement ~35 %), impact sur le reste à vivre | P2 | **Calcul faisable à 100 % hors ligne** (formules d'annuité, fonctions pures dans `finance-core`, partagées avec le suivi des crédits). Taux indicatifs : taux d'usure et taux moyens publiés par la Banque de France (source publique, à vérifier), ajustables à la main. Taux réels par banque non disponibles librement : l'utilisateur saisit l'offre reçue |
| Comparateur de frais bancaires (banques en ligne et physiques) : coût annuel estimé selon l'usage du foyer (carte, retraits, virements, découvert, tenue de compte) | P3 | **Données moins faciles** : pas d'API ouverte unique ; les banques publient leurs tarifs en PDF (extrait standard des tarifs, format normalisé) et un comparateur public existe côté pouvoirs publics (à vérifier avant d'envisager un import). Approche : jeu de données **versionné et maintenu à la main** (`data/bank-fees.json`, date de mise à jour et source par banque, avertissement « indicatif »), puis calcul du coût annuel à partir de l'usage réel déduit des opérations importées. Pas de scraping |

### Objectifs et bonnes pratiques d'épargne (ajout)
| Idée | Prio | Notes |
|---|---|---|
| Objectifs de comportement mensuels : « pas de découvert ce mois-ci », « reste à vivre positif », « dépenses sous X € » | P1 · **Terminé (jalon 9a)** ; état affiché dans le bilan de la semaine (jalon 9b) | Évalués par une fonction pure dans `finance-core` (`projectBalance()` partagée avec le prévisionnel) : statut en bonne voie / à risque / raté, alerte si le solde projeté passe sous zéro, série de mois réussis |
| Objectifs d'épargne typés : **épargne de secours**, **court terme** (voyage, travaux), **long terme** (retraite, études des enfants) | P1 · **Terminé (jalon 9b)** : enveloppes virtuelles par objectif ; reste : comptes d'épargne liés avec part, objectifs des enfants | Chaque objectif : montant cible, date, comptes d'épargne liés, progression, versement mensuel conseillé calculé avec `projectSavings()` |
| Épargne de secours : cible calculée automatiquement (3 à 6 mois de dépenses moyennes d'après l'historique), alerte si le fonds passe sous 3 mois | P1 · **Terminé (jalon 9b)** | Supports suggérés : Livret A / LDDS (disponibles, garantis) via les fiches de l'onglet Actualités |
| Bonnes pratiques guidées : ordre des priorités (secours → court terme → long terme), « payez-vous en premier » (virement d'épargne dès le salaire), répartition 50/30/20 en simple repère optionnel | P2 | Page d'aide courte, jamais présentée comme un conseil en investissement ; le long terme renvoie vers les fiches adaptées à l'horizon (PEA, assurance-vie, PEL…) |
| Carte « Objectifs » sur le tableau de bord : statuts, jauges de progression, prochaine action recommandée | P1 · **Terminé (jalons 9a et 9b)**, hors « prochaine action recommandée » | Rappel hebdomadaire : le bilan de la semaine affiche l'état des objectifs |
| Modèles d'objectifs prédéfinis (fonds d'urgence, vacances, apport immobilier, rentrée scolaire) | P2 · **Terminé (jalon 9b)** | Montant et durée proposés puis modifiables |

### Argent de poche des enfants (ajout)
| Idée | Prio | Notes |
|---|---|---|
| Sous-compte d'argent de poche par enfant avec versement automatique (hebdomadaire ou mensuel) | P2 | Réutilise `RecurringRule` ; solde virtuel suivi dans l'application, sans compte bancaire réel |
| Vue enfant simplifiée : solde, historique, objectifs de l'enfant, saisie de ses dépenses | P2 | Étend le rôle `CHILD` (aujourd'hui lecture seule) : il ne voit que son propre argent de poche, jamais les finances du foyer |
| Demandes de dépense ou de retrait de l'enfant, validées ou refusées par un parent | P2 | Notification aux parents (rappel/push existant), historique des décisions |
| Objectifs d'épargne de l'enfant (jauge, date cible, « bravo » à l'atteinte) | P2 | Pédagogie : répartition dépenser / épargner / donner configurable par les parents |
| Missions ou tâches rémunérées (optionnel) : un parent crée la tâche, valide, le montant est versé | P3 | |
| Plafonds et règles fixés par les parents (montant maximum par dépense, par semaine) | P3 | Messages clairs pour l'enfant en cas de refus |

## Sélection MVP évolutif (P1 prioritaires)
1. Import de relevés + catégorisation auto + doublons
2. Reste à vivre prévisionnel
3. Détection des abonnements et récurrences
4. Bilan hebdomadaire interactif
Puis sécurité de base (passkeys, mode confidentialité, export/suppression, audit).
