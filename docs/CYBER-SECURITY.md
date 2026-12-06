# Sécurité de qoe.fi — registre vivant

> **Statut** : document de travail permanent, mis à jour à chaque durcissement.
> **Dernière passe** : 2026-12-06 (sécurité applicative, dépendances, CI).
> **Périmètre** : tout le dépôt, sauf `apps/mobile/**` et
> `apps/studio/src/features/stage/**`, en pause explicite (voir `AGENTS.md`).
> Le mobile et Stage restent **dans l’inventaire des risques**, pas dans le
> périmètre de correction sans demande explicite.

## 1. Contrat de sécurité — ce que ce document garantit, et ce qu’il ne garantit pas

Aucune plateforme ne peut être « inattaquable » ni couvrir « 100 % des failles » :
une garantie absolue supposerait de connaître à l’avance toutes les failles du
noyau, des navigateurs, de Go, de Next.js, de PostgreSQL, de Supabase et des
fournisseurs. Un audit ne prouve pas l’absence de faille ; il prouve qu’un
ensemble de contrôles existe, qu’ils sont testés, et qu’ils échouent dans le bon
sens.

Ce que ce registre engage :

1. **Défense en profondeur** : chaque actif critique a plusieurs barrières
   indépendantes (authentification, autorisation, validation, chiffrement,
   journalisation, quota).
2. **Fail-closed par défaut** : une décision d’autorisation incertaine refuse ;
   une ressource non autorisée n’est jamais servie parce qu’un mode
   d’observation est actif.
3. **Moindre privilège** : les clés API, les rôles média, les capacités admin
   et les requêtes SQL sont limités au strict nécessaire.
4. **Traçabilité** : les refus, les changements sensibles et les événements de
   sécurité laissent une trace exploitable.
5. **Régression bloquée** : les gardes CI (`audit:guard`, `guard:secrets`,
   `guard:dangerous-html`, tests Go/TS) empêchent de réintroduire les défauts
   déjà corrigés.
6. **Honnêteté** : les risques résiduels sont listés avec leur raison, leur
   impact et leur plan. Un risque accepté n’est pas un risque nié.

Ce que ce registre ne garantit pas : l’absence de 0-day, la sécurité du poste
de développement, la configuration du VPS, du reverse proxy, de Supabase ou du
fournisseur d’e-mail, ni la conformité juridique (RGPD, PCI-DSS).

## 2. Périmètre, actifs et adversaires

### Actifs

| Actif                       | Pourquoi il est critique                                         |
| --------------------------- | ---------------------------------------------------------------- |
| Comptes et sessions         | Usurpation, accès aux données privées, actions au nom d’un tiers |
| Publications et médias      | Contenu public, réputation, propriété intellectuelle             |
| Clés API créateur           | Accès programmatique en lecture/écriture au compte               |
| Rôles média / organisations | Séparation entre membres, editors, owners                        |
| Console admin               | Capacités d’administration, de modération et de support          |
| Fichiers EPUB et médias     | Parsing de formats complexes, stockage, coût CPU/mémoire         |
| Abonnements et campagnes    | E-mail, réputation du domaine, consentement                      |
| Paiements Stripe            | Argent, webhooks signés, anti-rejeu                              |
| Webhooks sortants           | SSRF, exfiltration de données, notification d’un tiers           |
| Secrets d’infrastructure    | Base, Redis, JWT, Stripe, Supabase, e-mail                       |

### Adversaires considérés

- **Anonyme** : scraping, force brute, injection, SSRF via formulaire public.
- **Utilisateur authentifié** : IDOR, élévation de rôle, accès à un autre média,
  abus de quota, XSS stocké dans un article ou un profil.
- **Membre malveillant d’une organisation** : accès aux ressources d’un autre
  média, modification de rôles, exfiltration de brouillons.
- **Admin compromis** : contournement des capacités, actions non journalisées.
- **Fournisseur / dépendance compromise** : chaîne npm, image Docker, action CI,
  package Go, CDN.
- **Attaquant réseau** : DNS rebinding, redirections ouvertes, IP privées,
  metadata cloud.
- **Insider** : secret commité, logs trop bavards, export de base.

### Hors périmètre de correction (mais surveillé)

- `apps/mobile/**` (lot L26 en pause) et `apps/studio/src/features/stage/**`
  (pause produit) : aucun fichier modifié sans demande explicite.
- Configuration du VPS Hetzner, de Supabase self-hosted, du DNS et des
  fournisseurs externes. Le `docker/caddy/Caddyfile` du dépôt est couvert et sa
  syntaxe est validée ; son runtime réel et les certificats restent vérifiés
  sur le VPS. Les hypothèses sont documentées au § 9.
- Sécurité physique, poste de développement, navigateur de l’utilisateur.

## 3. Frontières de confiance

```text
Navigateur / mobile
   │  HTTPS, cookie de session Supabase, clé API qoe_live_
   ▼
Next.js (core, studio, admin, tenants, hi)
   │  server actions / proxy same-origin
   ▼
API Go (chi)  ──►  PostgreSQL (pgx, sqlc, goose)
   │                 │
   │                 └── RLS non utilisée : l’autorisation est applicative
   ├──► Redis (rate-limit, asynq, cache)
   ├──► Supabase Auth (JWT HS256 legacy ou JWKS RS/ES)
   ├──► S3 / stockage média (URL présignées)
   ├──► Stripe (webhooks HMAC + anti-rejeu)
   ├──► SMTP / fournisseur e-mail
   └──► Webhooks clients (HTTPS sortant, netguard anti-SSRF)

CI GitHub Actions ──► npm / Go / Docker / GHCR
```

Chaque flèche est une frontière : une donnée qui la traverse est traitée comme
non fiable, même si elle vient d’un composant interne.

## 4. Inventaire des surfaces et contrôles

### 4.1 Authentification et sessions (`apps/api/internal/middleware/auth.go`)

- `Authorization: Bearer` uniquement ; un schéma différent est refusé.
- JWT HS256 : algorithme vérifié **avant** la clé, signature et `exp` vérifiés
  par `golang-jwt`.
- JWT RS256/ES256 : résolution JWKS, algorithmes autorisés uniquement
  (`RS256`, `ES256`, `ES384`, `ES512`), essai des clés publiées puis re-parse
  avec liste d’algorithmes explicite.
- `sub` obligatoire ; un jeton sans sujet est refusé.
- **Nouveau** : une audience présente et différente de `authenticated` est
  refusée ; un rôle `anon` ou `service_role` est refusé. Une clé anon/service
  Supabase ne peut donc pas ouvrir une route utilisateur même si elle est
  correctement signée par le projet.
- Les clés API `qoe_live_` sont hachées en base, comparées en temps constant,
  révocables et rate-limitées par clé.
- Les routes publiques utilisent `OptionalAuth` : un jeton invalide retombe en
  anonyme, jamais en erreur 500.

**Limite connue** : `iss` et l’absence de `exp` ne sont pas exigés pour les
jetons legacy/tests. Un jeton sans `exp` reste valide s’il est signé. Voir § 8.

### 4.2 Autorisation et anti-IDOR (`apps/api/internal/middleware/authzguard.go`)

- `RequireAction` vérifie l’acteur, la ressource, la capacité et le rôle.
- Le mode observation (`AUTHZ_OBSERVE`) ne désarme plus les refus de ressource :
  `deny_no_session`, `deny_actor_suspended`, `deny_unknown_action`,
  `deny_no_resource_permission`, `deny_missing_capability` et
  `deny_capability_lookup` sont **toujours** refusés.
- Les services média refont la vérification (`authorizeMedia`) : une route qui
  oublierait le middleware ne devient pas un IDOR.
- Les routes admin passent par `CombinedAuth` et `requireCapability` ; aucun
  `requireCapability` ne doit être retiré.
- Les requêtes SQL sont paramétrées (sqlc/pgx) ; aucun SQL construit par
  concaténation d’entrée utilisateur.

**Limite connue** : la base ne porte pas de RLS. Un accès direct à PostgreSQL
avec le rôle applicatif contourne l’autorisation Go. Voir § 8.

### 4.3 Validation des entrées et injection

- Décodage JSON avec limites de taille et types stricts dans les handlers.
- Identifiants UUID validés avant requête.
- Aucune commande shell construite depuis une entrée utilisateur.
- Les URLs de webhook sont validées par `netguard` avant stockage et avant
  chaque envoi.
- Les redirections sont limitées à 3 sauts et revalidées à chaque saut.
- Les logs n’incluent pas les secrets ; les erreurs SQL ne sont pas renvoyées
  au client.

### 4.4 HTML éditorial et XSS (`packages/ui/src/security/article-html.ts`)

- `sanitizeArticleHtml` s’appuie sur DOMPurify + jsdom, avec une allowlist de
  balises et d’attributs.
- Les balises `script`, `iframe`, `object`, `embed`, `form`, `input`, `button`,
  `style`, `meta`, `link`, `video` sont retirées.
- Les gestionnaires `on*`, `srcdoc`, `formaction`, `srcset`, `poster` sont
  retirés.
- Les URLs `javascript:` sont neutralisées par DOMPurify.
- **Nouveau** : l’attribut `style` est réduit à une allowlist CSS
  (`text-align`, marges/retraits, `text-indent`, graisse, style, décoration,
  interligne) et à des valeurs numériques ou symboliques. `background:url(...)`,
  `position:fixed`, `filter`, `mask`, `color` et `!important` sont supprimés :
  plus de pixel de suivi CSS, plus de faux écran superposé.
- **Nouveau** : tout `<a target="_blank">` reçoit
  `rel="noopener noreferrer"` (anti-reverse-tabnabbing), même si l’auteur ne
  l’a pas fourni.
- Le hook est global et idempotent : aucun autre appel DOMPurify du processus ne
  peut réintroduire un `style` non contrôlé.

**Limite connue** : les exemples `examples/creator-front-nextjs` utilisent
`dangerouslySetInnerHTML` brut ; ce sont des exemples non déployés. Voir § 8.

### 4.5 Uploads, images et EPUB (`apps/api/internal/modules/ebooks`)

- Taille maximale, nombre d’entrées, taille décompressée totale et ratio de
  compression sont bornés avant et pendant la lecture du ZIP.
- **Nouveau** : `read` borne la lecture réelle à `maxExpandedBytes + 1` et
  échoue si la taille réellement décompressée dépasse la borne. Un en-tête ZIP
  menteur ne peut plus faire gonfler un fichier jusqu’à 50 Mo avant rejet.
- Les noms d’entrée sont normalisés ; les traversées `..` sont refusées.
- Les images passent par `sharp` (versions corrigées) et les types MIME sont
  vérifiés.

### 4.6 Sorties réseau et SSRF (`apps/api/internal/netguard`)

- `ValidateExternalURL` refuse les schémas autres que `http`/`https`, les
  identifiants dans l’URL, `localhost`, `*.local`, `*.internal`, les IP
  privées/réservées et les identifiants de zone IPv6.
- `SafeHTTPClient` désactive les proxies d’environnement et vérifie l’IP
  **au moment de la connexion** via `Dialer.Control` : le DNS rebinding est
  bloqué, pas seulement l’URL initiale.
- Les redirections sont revalidées et limitées à 3.
- Les webhooks clients doivent être en HTTPS ; une URL interne est refusée
  avant même le contrôle de schéma.

### 4.7 Webhooks, Stripe et e-mail

- Webhooks sortants : HMAC SHA-256 sur le corps exact, secret affiché une seule
  fois, livraisons journalisées, réponse tronquée à 4 Ko.
- Stripe : signature HMAC vérifiée, tolérance temporelle et anti-rejeu ; un
  événement rejoué ne modifie pas deux fois l’état.
- Newsletter : contenu HTML échappé avant insertion dans l’e-mail ; les liens
  de désabonnement sont signés.
- E-mail public : rate-limit par IP et confirmation double opt-in.

### 4.8 Surface publique multi-tenant (`apps/tenants`)

- Résolution du tenant par slug, jamais par un `publisherId` fourni par le
  client.
- Les pages publiques ne rendent que le contenu publié ; les brouillons sont
  filtrés côté Go.
- Les en-têtes de sécurité sont posés par Next (`next.config.ts`) ; CORS de
  l’API est une allowlist explicite, vide par défaut (fail-closed).
- Les cookies de session Supabase sont `HttpOnly`, `SameSite=Lax`/`Strict` et
  `Secure` en production (configuration Supabase).

### 4.9 En-têtes HTTP (`apps/api/internal/middleware/middleware.go`)

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` restrictive
- `Cross-Origin-Resource-Policy` selon la route
- `Strict-Transport-Security` en production
- CORS : origines explicites, méthodes/headers limités, credentials jamais
  combinés avec `*`.

### 4.10 Dépendances et chaîne d’approvisionnement

- `pnpm audit:guard` : cliquet sur les avis **high/critical** de production.
  Un nouvel avis échoue ; un avis corrigé est signalé pour mise à jour de la
  référence (`scripts/audit-baseline.json`).
- `guard:secrets` : refuse les clés privées, jetons AWS/GitHub/Slack/Google/
  Stripe/Supabase/OpenAI et tout `.env` réel suivi par Git.
- `guard:dangerous-html` : aucun `dangerouslySetInnerHTML` sans assainisseur.
- Versions corrigées dans cette passe : Next 16.4.1, `@sentry/nextjs` 10.75.2,
  `sharp` 0.35.6, Tiptap 3.35.1 (core, pm, starter-kit et extensions) avec une
  seule instance `prosemirror-view` 1.44.1, `tinypool` 2.1.2, `postcss`
  8.5.18+, `undici` 8.12.2+, `prosemirror-view` 1.42.3+, `fast-uri` 3.1.7+,
  `source-map-js` 1.2.2+, `js-yaml` 4.3.2+, `image-size` 2.0.3+,
  `decode-uri-component` 0.5.1+, `compression` 1.8.2+, `vite` 8.2.0+.
- Les overrides pnpm v11 vivent dans `pnpm-workspace.yaml` (pas dans
  `package.json`).

### 4.11 CI, images et secrets d’exécution

- CI : `permissions: contents: read` par défaut, pas de secret exposé aux PR.
- Images Docker : utilisateur non-root, pas de secret dans les couches, build
  reproductible par lockfile.
- Secrets d’exécution : variables d’environnement ou coffre, jamais dans le
  dépôt ; `.env.example` ne contient que des valeurs factices.
- `guard:secrets` lit l’index Git, pas le disque : un `.env` local n’est pas
  signalé, un `.env` commité l’est.

## 5. Correctifs de la passe 2026-12-06

| ID     | Sévérité | Correctif                                                                                                      | Fichiers                                                                | Preuve                                                                                                                                             |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Critique | Autorisation ressource fail-closed même en observation                                                         | `apps/api/internal/middleware/authzguard.go`                            | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-02 | Critique | Chaîne Next/Sentry/Tiptap/sharp corrigée, 0 critique restant                                                   | 11 `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`              | `pnpm audit --prod --audit-level high`                                                                                                             |
| SEC-03 | Élevée   | `style` HTML réduit à une allowlist CSS ; `rel=noopener` forcé                                                 | `packages/ui/src/security/article-html.ts` + tests                      | `vitest run src/security/__tests__/security.test.ts` (36 tests)                                                                                    |
| SEC-04 | Élevée   | `read` EPUB borne la taille réellement décompressée                                                            | `apps/api/internal/modules/ebooks/epub.go`                              | `go test -p 1 ./internal/modules/ebooks`                                                                                                           |
| SEC-05 | Élevée   | Audience `authenticated`, rôle utilisateur et `exp` obligatoire pour les JWT                                   | `apps/api/internal/middleware/auth.go` + tests                          | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-06 | Moyenne  | Garde `guard:secrets` + étape CI + `verify`                                                                    | `scripts/guard-secrets.mjs`, `package.json`, `.github/workflows/ci.yml` | `pnpm guard:secrets`                                                                                                                               |
| SEC-07 | Moyenne  | Cliquet d’audit mis à jour après triage                                                                        | `scripts/audit-baseline.json`                                           | `pnpm audit:guard`                                                                                                                                 |
| SEC-08 | Moyenne  | Upload média : préflight avant écriture + suppression de l’objet si le registre refuse                         | `apps/api/internal/modules/creator/api_media.go`                        | tests créateur + `go vet`                                                                                                                          |
| SEC-09 | Basse    | Image runtime API sortie d’Alpine 3.20 (EOL) vers 3.22                                                         | `apps/api/Dockerfile`                                                   | build image (CI)                                                                                                                                   |
| SEC-10 | Basse    | Une seule instance `prosemirror-view` 1.44.1 ; Tiptap aligné 3.35.1                                            | `pnpm-workspace.yaml`, `apps/studio/package.json`                       | `pnpm typecheck`                                                                                                                                   |
| SEC-11 | Moyenne  | Configuration de scopes API illisible/vide : fail-closed au lieu de tout rouvrir                               | `apps/api/internal/middleware/apikey.go` + `apikey_scopes_test.go`      | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-12 | Élevée   | HTML d’article assaini avant écriture dans l’EPUB (script/iframe/on*)                                          | `apps/api/internal/modules/books/epub.go` + test                        | `go test -p 1 ./internal/modules/books`                                                                                                            |
| SEC-13 | Basse    | CDN média : `nosniff`, CSP sandbox et CORP cross-origin                                                        | `docker/caddy/Caddyfile`                                                | `caddy validate` (syntaxe ; certificat absent en local)                                                                                            |
| SEC-14 | Moyenne  | Domaines personnalisés : refus des hôtes plateforme/IP, HTTPS obligatoire, TLS on-demand après accord de l’API | `media/service.go`, `publishers/service.go`, `docker/caddy/Caddyfile`   | `go test -p 1 ./internal/modules/media ./internal/modules/publishers` ; `caddy adapt` (syntaxe ; `validate` local bloqué par le certificat absent) |
| SEC-15 | Basse    | Exports CSV : neutralisation des formules tableur                                                              | `apps/api/internal/csvsafe` + exports/audit                             | `go test -p 1 ./internal/csvsafe ./internal/modules/admin`                                                                                         |
| SEC-16 | Basse    | Erreurs de config Redis/Postgres sans URL ni mot de passe dans les logs                                        | `internal/cache`, `internal/queue`, `internal/dbpool`, `cmd/migrate`    | `go test -p 1 ./internal/dbpool ./internal/cache ./internal/queue`                                                                                 |
| SEC-17 | Basse    | Sentry : PII, `Authorization`, cookies et jetons en query scrubés avant envoi                                  | `packages/observability/src/sentry.ts` + test                           | `pnpm --filter @qoe/observability test && … typecheck`                                                                                             |
| SEC-18 | Basse    | Page de connexion `auth.qoe.fi` non frameable, `nosniff`, HSTS                                                 | `docker/caddy/Caddyfile`                                                | `caddy adapt` (syntaxe)                                                                                                                            |

### Détail SEC-01 — pourquoi c’était critique

Le mode observation était prévu pour déployer la MFA progressivement : il
journalisait `deny_*` au lieu de refuser. Mais il s’appliquait aussi aux refus
de ressource. Un utilisateur sans permission pouvait donc lire ou modifier une
ressource d’un autre média pendant la période d’observation. Le correctif
sépare les refus « progressifs » (`needs_step_up`, `deny_weak_auth`) des refus
d’autorisation, qui sont désormais toujours bloquants. Deux tests de
non-régression couvrent la permission ressource et le compte suspendu.

Deux effets de bord ont été traités dans la même passe : une identité vérifiée
sans claims JWT (chemin clé API, tests de module) alimente désormais la session
autorisée mais **jamais** une preuve MFA inventée ; et une publication
`PERSONAL` sans ligne `Media` est résolue comme appartenant à son seul
propriétaire vérifié, au lieu d’être refusée faute de membership média. Sans
cela, le durcissement cassait les newsletters personnelles et les tests de
route. Une absence totale de session répond maintenant `401`, pas `403`.

### Détail SEC-03 — CSS, pas seulement HTML

DOMPurify comprend les URL `javascript:` mais pas la sémantique CSS. Un
`style="background:url(https://attaquant/pixel)"` reste une requête sortante
involontaire (IP, referer, pixel de suivi), et `position:fixed` permet de
superposer un faux formulaire. L’allowlist ne garde que les propriétés
typographiques réellement produites par l’éditeur. Un test vérifie que
`text-align:center` survit et que `background`, `position`, `color` et
`evil.test` disparaissent.

Le même profil est désormais appliqué aux pages **tenant** : `apps/tenants`
avait sa propre copie DOMPurify, plus permissive (`ALLOW_DATA_ATTR: true`,
`style` sans liste blanche CSS). Elle est remplacée par un délégué à
`sanitizeArticleHtml`; les attributs nécessaires au rendu tenant
(`data-credit`, `data-highlight-*`, `tfoot`, `caption`, `section`) ont été
ajoutés à la liste partagée plutôt que dupliqués. Un test tenant prouve que
`background` et `position` sont retirés alors que `text-align` est conservé.

### Détail SEC-05 — jeton valide mais pas utilisateur

Supabase signe aussi des jetons `anon` et `service_role` avec la même clé de
projet. Sans contrôle d’audience, un jeton `anon` valide pouvait être accepté
comme utilisateur s’il portait un `sub` (ou si un futur handler en ajoutait un).
Le contrôle refuse une audience présente et différente de `authenticated`, et
refuse les rôles `anon`/`service_role`. Un jeton sans audience reste accepté
pour la compatibilité legacy et les tests, mais ne peut pas être forgé sans la
clé. `exp` est en revanche **obligatoire** en HS256 comme en JWKS : un jeton
sans expiration ne peut plus rester valable éternellement. Les tests qui
construisent un jeton sans `exp` prouvent le 401 ; les helpers de test ajoutent
une expiration future, comme Supabase.

## 6. Preuves d’exécution

À recoller après chaque passe (commandes et codes de sortie réels) :

```bash
# Dépendances
pnpm install
pnpm audit --prod --audit-level high        # attendu : 0 critique, 1 high dev-only (zod)
pnpm audit:guard                            # attendu : aucune NOUVELLE vulnérabilité high/critical

# Secrets
pnpm guard:secrets                          # attendu : 0 secret sur 3 474 fichiers suivis

# Go
cd apps/api
go vet ./...
go run golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...   # 0 vulnérabilité connue
go test -p 1 -count=1 ./...                 # PostgreSQL local démarré (pnpm db:local:start)
go test -p 1 -count=1 ./internal/middleware ./internal/modules/ebooks

# Front
pnpm typecheck
pnpm --filter @qoe/ui exec vitest run src/security/__tests__/security.test.ts
pnpm verify
pnpm format:check
```

Résultats de la passe :

- `pnpm install` : exit 0.
- `pnpm audit --prod --audit-level high` : **21 vulnérabilités, 0 critique,
  1 high** (zod, outillage Expo/eslint — voir § 8), 18 moderate, 2 low ;
  code de sortie 1 attendu, `audit:guard` reste vert.
- `go vet ./...` : exit 0.
- `go test -p 1 ./internal/middleware ./internal/modules/ebooks` : exit 0.
- `golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...` : `No vulnerabilities found.`
- `vitest security.test.ts` : tests, exit 0 ; sanitizer tenant 12/12 ;
  Sentry 34/34 (dont le scrub d’en-têtes, cookies, query et spans).
- `node scripts/guard-secrets.mjs` : exit 0 sur les fichiers suivis.
- `pnpm audit:guard` : exit 0 ; 1 avis high/critical trié (zod outillage).
- `pnpm verify` : exit 0 (lint, typecheck, tests, scripts, UI audit, catalogue,
  guard:secrets).
- `pnpm format:check` : exit 0.
- `caddy adapt` : exit 0 ; `caddy validate` local échoue uniquement sur le
  certificat `/etc/letsencrypt/...` absent du poste, pas sur la syntaxe.

- `go test -p 1 -count=1 ./...` : **exit 0** sur toute la suite (PostgreSQL
  local). Le test d’ordre des conversations, qui pouvait tomber dans la même
  milliseconde que la création d’une autre conversation, attend désormais
  10 ms ; `go test ./internal/modules/conversations` : exit 0.

`pnpm verify` (exit 0) inclut lint, typecheck, tests, scripts, audit UI,
catalogue et `guard:secrets`. Les résultats ci-dessus sont ceux de la passe du
2026-12-06 ; ils doivent être recollés après tout changement.

## 7. Scénarios d’attaque et réponse

### 7.1 IDOR sur une ressource média

1. L’attaquant s’authentifie, obtient un jeton valide.
2. Il appelle `/v1/creator/media/{id}` avec l’ID d’un autre média.
3. `RequireAction` résout l’acteur, la ressource et la capacité ; le service
   `authorizeMedia` revérifie l’appartenance.
4. Refus 403, journalisé ; aucune fuite de l’existence de la ressource.

**Régression** : le test `TestRequireActionObserveStillDeniesResourcePermission`
échoue si le mode observation réintroduit le fail-open.

### 7.2 XSS stocké dans un article

1. L’attaquant publie un article contenant `<p style="background:url(...)">`
   ou `<a target="_blank">`.
2. Le sanitizer retire le CSS dangereux et force `rel`.
3. Le rendu n’émet aucune requête vers l’attaquant et ne peut pas détourner
   l’onglet d’origine.

**Régression** : `security.test.ts` couvre le style, `javascript:`, `srcdoc`,
`srcset`, `formaction` et `rel`.

### 7.3 SSRF via webhook

1. L’attaquant crée un webhook vers `http://169.254.169.254/latest/meta-data`.
2. `ValidateExternalURL` refuse l’IP réservée avant stockage.
3. S’il utilise un domaine public qui résout vers une IP privée,
   `Dialer.Control` refuse la connexion au moment du dial (DNS rebinding).

**Régression** : tests `netguard` (IP privées, redirections, userinfo, zone
IPv6).

### 7.4 Rejeu d’un webhook Stripe

1. L’attaquant capture un événement signé.
2. La signature est valide, mais l’horodatage est hors tolérance ou l’ID a déjà
   été consommé : refus, pas de double écriture.

### 7.5 Fuite d’une clé API créateur

1. La clé `qoe_live_...` est révoquée depuis l’interface.
2. Le hash en base est supprimé ; les requêtes suivantes reçoivent 401.
3. L’événement est journalisé et une alerte e-mail peut être envoyée au
   propriétaire.

### 7.6 Bombe ZIP dans un EPUB

1. L’attaquant forge un en-tête ZIP annonçant une petite taille.
2. `read` lit au plus `maxExpandedBytes + 1` octets réels et refuse au-delà.
3. Le worker ne peut pas être épuisé par une expansion non bornée.

## 8. Risques résiduels et décisions

| Risque                                                            | Sévérité                 | Pourquoi il reste                                                                                                                                                                                                                                                                                      | Décision / plan                                                                                                                                                        |
| ----------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSP Next en `Report-Only`, avec `unsafe-inline`/`unsafe-eval`     | Moyenne                  | Le passage en enforce casse les styles inline et le runtime Next ; il faut une passe nonce/hash et un parcours e2e dédié                                                                                                                                                                               | Garder report-only, collecter les violations, planifier l’enforce avec nonce. Ne pas prétendre que la CSP protège aujourd’hui.                                         |
| JWT sans `iss` obligatoire                                        | Basse                    | `exp` est désormais requis (HS256 et JWKS) ; `iss` reste variable selon les émetteurs Supabase auto-hébergés                                                                                                                                                                                           | Ajouter un `iss` configurable et une allowlist d’émetteurs quand l’infrastructure l’expose ; ne pas casser les jetons legacy sans migration.                           |
| Rate-limit Redis fail-open                                        | Moyenne                  | Une panne Redis ne doit pas rendre l’API indisponible ; le fail-open est tracé et métrique                                                                                                                                                                                                             | Conservé pour la disponibilité. Les routes sensibles (envoi newsletter) utilisent le mode fail-closed. Surveiller `qoe_ratelimit_decisions_total{result="fail_open"}`. |
| `zod` 3.25.76 (high, outillage)                                   | Basse                    | La correction est un changement majeur vers 4.6.6, exigé par `@expo/cli` et `eslint-config-next` ; aucun chemin runtime serveur                                                                                                                                                                        | Accepter dans le cliquet, monter dès que les dépendances amont le permettent. Ne pas forcer un override majeur.                                                        |
| Pas de RLS PostgreSQL                                             | Moyenne                  | L’autorisation est dans Go ; activer RLS demanderait de repenser toutes les requêtes et les migrations                                                                                                                                                                                                 | Documenté. Un accès direct à la base avec le rôle applicatif contourne l’autorisation ; le rôle doit rester limité au réseau interne.                                  |
| Actions CI épinglées par tag (`@v7`, `@v6`)                       | Basse                    | Un tag peut être déplacé ; l’épinglage SHA est plus fort                                                                                                                                                                                                                                               | Planifier l’épinglage SHA des actions et la vérification Dependabot.                                                                                                   |
| Exemples `examples/creator-front-nextjs` en HTML brut             | Basse                    | Ce sont des exemples non déployés, hors runtime                                                                                                                                                                                                                                                        | Ne pas les déployer tels quels ; ajouter un avertissement dans leur README.                                                                                            |
| `apps/mobile/**`, Stage                                           | Inconnue                 | Pause explicite ; non audités en profondeur dans cette passe                                                                                                                                                                                                                                           | Reprendre avec une passe dédiée avant réactivation.                                                                                                                    |
| Configuration Supabase (MFA, politique de mot de passe, RLS Auth) | Moyenne                  | Hors dépôt, dépend de l’instance self-hosted                                                                                                                                                                                                                                                           | Vérifier dans la console Supabase : MFA, longueur de mot de passe, rotation des clés, restriction réseau.                                                              |
| Secrets du VPS / Caddy / DNS                                      | Élevée si mal configurés | Hors dépôt                                                                                                                                                                                                                                                                                             | Runbook d’exploitation séparé ; jamais dans ce dépôt.                                                                                                                  |
| Deux jetons dans l’histoire Git                                   | Élevée                   | Capturés dans des journaux d’agents avant d’être ignorés ; toujours lisibles dans l’historique                                                                                                                                                                                                         | Révoquer puis réécrire l’histoire (§ 8.1). Ne pas déclarer clos avant rotation confirmée.                                                                              |
| Upload Go `/v1/creator/media` sans ré-encodage                    | Basse                    | Ce chemin valide les magic bytes mais stocke les octets d’origine (EXIF, éventuel polyglotte) ; le chemin Next/Sharp ré-encode, lui                                                                                                                                                                    | Ajouter le ré-encodage Sharp (ou supprimer ce chemin au profit du pipeline Next) ; le CDN porte désormais `nosniff` + CSP sandbox (SEC-13).                            |
| Domaine personnalisé sans preuve DNS                              | Basse                    | `Publisher.customDomain` est unique, les hôtes plateforme/IP sont refusés et le HTTPS est désormais obligatoire : Caddy n’émet le cert on-demand qu’après l’accord de `/internal/tls-ask`, et ACME exige que le DNS pointe vers le serveur. Reste le squatting avant que la victime ne pointe son DNS. | Ajouter une table `PublisherDomain` (jeton TXT, statut pending/verified) pour prouver la propriété avant même le premier pointage DNS.                                 |
| Step-up MFA en observation par défaut                             | Moyenne                  | Le flag `authz-enforce` vaut `false` au démarrage : une preuve MFA insuffisante est journalisée, pas refusée ; les refus de ressource, session et suspension restent bloquants                                                                                                                         | Armer `authz-enforce` après inventaire des comptes ; ne jamais réintroduire l’observation sur les refus de ressource.                                                  |
| Jetons en query et logs d’accès Caddy                             | Moyenne                  | Les liens de confirmation, d’invitation et OAuth portent un jeton dans l’URL ; Caddy journalise l’URI complète. Les logs restent internes, mais un accès aux logs rejoue le lien.                                                                                                                      | Préférer un POST après page de confirmation pour les jetons à usage unique ; sinon, filtrer la query dans le format `log` Caddy et limiter la rétention.               |
| E-mails et IP dans les logs applicatifs                           | Basse                    | Plusieurs `log.Printf` métier citent l’e-mail d’un abonné ou d’un acteur (imports, alertes). Utile au support, mais c’est de la PII dans les logs.                                                                                                                                                     | Passer ces traces à `slog` avec `logging.RedactString`, ou pseudonymiser ; documenter la durée de rétention.                                                           |

### 8.1 Secrets historiques — action requise avant de déclarer la passe close

Un scan `gitleaks detect --source . --log-opts="--all"` sur l’histoire complète
a trouvé 153 occurrences. Le triage par catégorie donne :

| Fichier historique                                                                    | Nature                                                                                                                             | Décision                                                                                                                            |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `plans/model-io-sess_bc88e366-05a4-4994-a10e-4d4305f5abba.jsonl` (commit `19b160078`) | Jeton `Authorization: Bearer …` d’un fournisseur de modèle, capturé dans un journal de requête ; claims `sub`, pas d’`exp` visible | **À révoquer chez le fournisseur**, puis purger du dépôt. Le fichier est aujourd’hui ignoré (`plans/`), mais reste dans l’histoire. |
| `.roo/mcp.json` (commit `8d88576b`)                                                   | Clé `API_KEY` 64 hexadécimaux d’un serveur MCP (21st.dev)                                                                          | **À révoquer chez le fournisseur**, puis purger du dépôt. Le fichier est aujourd’hui ignoré (`.roo/`), mais reste dans l’histoire.  |
| `DEPLOYMENT.md` (ancien)                                                              | `SUPABASE_SERVICE_ROLE_KEY` factice (`eyJ…` tronqué, pas un JWT décodable)                                                         | Faux positif ; aucune rotation nécessaire.                                                                                          |
| `.env.docker.example`                                                                 | Valeurs `…votre…` / `sb_secret_...me` de gabarit ; clé anon Supabase publique par conception                                       | Faux positifs ; ne pas mettre de valeur réelle dans un `.example`.                                                                  |
| `docs/API_COMPLETE.md`, e2e, tests                                                    | Exemples `Bearer <JWT>` et secrets de test                                                                                         | Faux positifs ; ne pas les remplacer par des valeurs réelles.                                                                       |

Ordre de remédiation (la rotation d’abord, la réécriture ensuite) :

1. Révoquer les deux jetons chez leurs fournisseurs respectifs ; vérifier
   qu’aucune alerte d’usage anormal n’existe sur la fenêtre d’exposition.
2. Réécrire l’histoire avec `git filter-repo --invert-paths` sur les deux
   chemins, ou BFG ; sauvegarder le dépôt avant, puis force-push et demander à
   chaque clone de repartir d’un nouveau clone.
3. Relancer `gitleaks detect --source . --log-opts="--all" --redact` : les
   deux entrées doivent disparaître ; les faux positifs de gabarit peuvent
   rester explicitement documentés.
4. Ne pas considérer le risque comme clos tant que la rotation n’est pas
   confirmée par le fournisseur, même si l’historique est réécrit.

Le garde `pnpm guard:secrets` couvre les fichiers **actuellement suivis** et
les motifs à haute confiance (dont les clés API hexadécimales). Il ne remplace
pas le scan d’histoire : lancer `gitleaks` avant chaque release.

## 9. Hypothèses d’infrastructure

- L’API Go n’est joignable qu’à travers Caddy/TLS ; PostgreSQL et Redis ne sont
  pas exposés à Internet.
- `DATABASE_URL` utilise un rôle applicatif dédié, pas le superutilisateur.
- `SUPABASE_JWT_SECRET`, `SUPABASE_SECRET_KEY`, `STRIPE_SECRET_KEY`,
  `STRIPE_WEBHOOK_SECRET`, `SMTP_*` et `REDIS_URL` sont fournis par
  l’environnement, jamais par le dépôt.
- Les URLs publiques passent par `resolveMediaCdnBase()` ; changer de CDN est un
  changement de variable, pas de code.
- Le reverse proxy ajoute HSTS et TLS ; l’application ajoute les en-têtes de
  sécurité applicatifs.

Si une hypothèse est fausse, le risque correspondant remonte : à vérifier lors
de chaque revue d’exploitation.

## 10. Runbook incident

### 10.1 Secret exposé

1. Révoquer le secret chez le fournisseur (Stripe, Supabase, SMTP, GitHub).
2. Faire tourner la variable d’environnement sur le VPS et redéployer.
3. Vérifier les journaux d’accès sur la fenêtre d’exposition.
4. Retirer le secret de l’histoire Git (`git filter-repo` ou BFG), puis forcer
   la rotation même si le dépôt est privé.
5. Ajouter un test/garde si le motif peut être détecté.

### 10.2 Vulnérabilité critique publiée

1. `pnpm audit --prod --audit-level high` et `govulncheck ./...`.
2. Identifier le chemin runtime ; un avis limité à l’outillage n’a pas le même
   impact qu’un avis sur un serveur HTTP.
3. Mettre à jour ou override, rebuild, `pnpm verify`, tests Go ciblés.
4. Mettre à jour `scripts/audit-baseline.json` uniquement après triage écrit.
5. Déployer et surveiller les erreurs 5xx et les latences.

### 10.3 Suspicion d’IDOR / accès indu

1. Chercher les refus `authz` et les 403 anormaux dans les logs.
2. Identifier l’acteur, la ressource et la capacité.
3. Suspendre la session/clé API si nécessaire.
4. Ajouter un test de non-régression avant de corriger.

## 11. Maintenance et gardes

| Garde           | Commande                    | Ce qu’il bloque                                    |
| --------------- | --------------------------- | -------------------------------------------------- |
| Dépendances     | `pnpm audit:guard`          | Nouvelle vulnérabilité high/critical de production |
| Secrets         | `pnpm guard:secrets`        | Clé privée/jeton fournisseur dans un fichier suivi |
| HTML brut       | `pnpm guard:dangerous-html` | `dangerouslySetInnerHTML` sans assainisseur        |
| Liens d’article | `pnpm guard:article-links`  | Anciennes formes d’URL et hôtes codés en dur       |
| Origine média   | `pnpm guard:media-origin`   | Concaténation d’hôte/CDN dans un composant         |
| Flags           | `pnpm guard:flags-parity`   | Divergence TS/Go des feature flags                 |
| SQL généré      | `pnpm guard:sqlc`           | Requête SQL sans code généré à jour                |
| Secrets CI      | étape `Guard secrets`       | Régression dans la CI                              |

Fréquence recommandée : `pnpm audit:guard` et `guard:secrets` à chaque PR ;
`govulncheck` et `gitleaks` sur l’histoire complète à chaque release ; revue
manuelle des risques résiduels à chaque trimestre.

## 12. Carte du dépôt pour un auditeur

| Zone            | Fichiers de départ                                                         |
| --------------- | -------------------------------------------------------------------------- |
| Auth / JWT      | `apps/api/internal/middleware/auth.go`, `auth_extra_test.go`               |
| Autorisation    | `apps/api/internal/middleware/authzguard.go`, `permissions/`               |
| Clés API        | `apps/api/internal/middleware/apikey.go`, `modules/media/media_apikeys.go` |
| HTML / XSS      | `packages/ui/src/security/article-html.ts`, `inline-svg.ts`                |
| SSRF            | `apps/api/internal/netguard/ssrf.go`                                       |
| Webhooks        | `apps/api/internal/modules/webhooks/service.go`                            |
| Stripe          | `apps/api/internal/modules/billing/`                                       |
| EPUB            | `apps/api/internal/modules/ebooks/epub.go`                                 |
| En-têtes / CORS | `apps/api/internal/middleware/middleware.go`                               |
| Next / CSP      | `apps/*/next.config.ts`, `apps/*/src/middleware.ts`                        |
| Multi-tenant    | `apps/tenants/src/`, `apps/api/internal/modules/creator/`                  |
| CI              | `.github/workflows/ci.yml`, `.github/workflows/build-images.yml`           |
| Dépendances     | `pnpm-workspace.yaml`, `scripts/audit-guard.mjs`                           |
| Secrets         | `scripts/guard-secrets.mjs`, `.env.example`                                |

## 13. Checklist pour toute nouvelle route ou surface

- [ ] La route est derrière `CombinedAuth` ou `OptionalAuth` selon le besoin.
- [ ] Si elle touche une ressource, `RequireAction` **et** le service
      revérifient l’appartenance.
- [ ] Aucun identifiant de ressource n’est pris du client sans contrôle
      d’appartenance.
- [ ] Les entrées sont bornées (taille, longueur, type) et les erreurs ne
      fuient pas d’information.
- [ ] Le HTML produit est passé par `sanitizeArticleHtml` ; aucun
      `dangerouslySetInnerHTML` brut.
- [ ] Une URL sortante passe par `netguard.ValidateExternalURL` et
      `SafeHTTPClient`.
- [ ] Les fichiers uploadés sont bornés avant et pendant la lecture.
- [ ] Un rate-limit est branché sur les routes coûteuses ou abusables.
- [ ] Les événements sensibles sont journalisés sans secret.
- [ ] Un test de non-régression couvre le refus, pas seulement le succès.
- [ ] `pnpm guard:secrets`, `pnpm audit:guard` et les tests ciblés passent.

## 14. Limites de cette passe

- Le mobile et Stage n’ont pas été audités en profondeur (pause explicite).
- La configuration réelle du VPS, de Caddy (runtime/certificats), de Supabase
  et des fournisseurs n’est pas dans le dépôt ; les hypothèses du § 9 doivent
  être vérifiées. Le `Caddyfile` est, lui, versionné et validé syntaxiquement.
- La CSP reste en report-only ; elle n’est pas une barrière active.
- Le rate-limit Redis reste fail-open pour la disponibilité.
- Aucun test de pénétration externe, aucune revue de code par un tiers, aucun
  fuzzing continu n’a été réalisé dans cette passe.
- Un audit ne prouve pas l’absence de faille. La sécurité est un processus :
  ce registre doit rester vivant, et chaque nouveau risque doit y entrer avec
  une décision écrite.
