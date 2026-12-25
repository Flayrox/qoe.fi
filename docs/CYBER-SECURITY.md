# Sécurité de qoe.fi — registre vivant

> **Statut** : document de travail permanent, mis à jour à chaque durcissement.
> **Dernière passe** : 2026-12-06 (mobile, Stage/back-office, `iss` JWT,
> rate-limit Redis, rédaction des journaux).
> **Vérification finale** : 2026-12-06, exécutée sur le commit `e218e5c69`
> après sa création ; les contrôles attendus sont verts, sans skip ni garde
> désactivé, avec deux exceptions assumées décrites au § 6 (`pnpm audit --prod`
> à 1 high d’outillage, `caddy validate` sans certificat local).
> **Code vérifié** : `d6756a587` pour les correctifs de sécurité. Les commits
> suivants n’ajoutent que de la documentation et l’outillage d’archivage des
> runs (`scripts/verify-trace.mjs`, `pnpm verify`, `pnpm verify:go`), vérifié
> par les runs archivés du 2026-12-06 dans `.audit/verify/` ; aucune surface
> applicative ne change.
> **Périmètre** : tout le dépôt, **y compris** `apps/mobile/**` et
> `apps/studio/src/features/stage/**`, audités et corrigés dans cette passe.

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
5. **Régression bloquée** : les gardes CI (`pnpm audit:guard`, `pnpm guard:secrets`,
   `pnpm guard:dangerous-html`, tests Go/TS) empêchent de réintroduire les défauts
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

- **Nouveau** : `exp` est obligatoire en HS256 et JWKS ; un jeton sans
  expiration est refusé.
- **Nouveau** : `iss` est obligatoire et doit correspondre à l’émetteur dérivé
  de `SUPABASE_AUTH_URL` (`…/auth/v1`, ou sa base nue pour les GoTrue qui
  l’émettent ainsi). Un jeton d’un autre projet, même correctement signé, est
  refusé. Si `SUPABASE_AUTH_URL` est absente ou invalide, **aucun** jeton n’est
  accepté (fail-closed), jamais validé à l’aveugle.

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

### 4.12 Application mobile (`apps/mobile`)

- **Jetons** : `expo-secure-store` (Keychain iOS / Keystore Android), découpage
  borné (`1 800` caractères, `128` morceaux), générations atomiques,
  accessibilité `THIS_DEVICE_ONLY` (pas de migration par sauvegarde) et
  migration depuis l’ancien AsyncStorage suivie de son effacement. Si le coffre
  natif est indisponible, repli **mémoire uniquement** : jamais de jeton en
  clair sur disque. Sur web, `sessionStorage` (pas `localStorage`) ; en SSR,
  mémoire.
- **Transport** : `EXPO_PUBLIC_API_URL` et `EXPO_PUBLIC_SUPABASE_URL` sont
  validés (URL absolue, pas d’identifiants/query/fragment) et **HTTPS
  obligatoire en build de production**. La réécriture Android `localhost` →
  `10.0.2.2` ne touche que l’hôte exact.
- **Surface native** : ATS strict (pas d’`NSAllowsArbitraryLoads`, seul le
  réseau local de développement est autorisé), `allowBackup=false`, permissions
  caméra/micro/superposition retirées du manifeste, picker d’images sans
  capture. Aucune WebView n’est embarquée.
- **Liens et sessions** : pas de gestion de deep link portant un jeton,
  `detectSessionInUrl=false`, pas de préremplissage d’identifiants de
  démonstration dans l’écran de connexion, erreurs d’auth journalisées par nom
  sans jeton ni email.
- **Limites** : appareil rooté/jailbreaké ou débogueur attaché, compte Expo/OTA
  compromis, pas de certificate pinning, pas de détection d’intégrité native.
  Le coffre protège les jetons au repos, pas contre un OS compromis.

### 4.13 Stage et back-office (`apps/studio/src/features/stage`)

- Les URL de navigation du Stage passent par `safe-url.ts` : seuls `http(s)`,
  `mailto` et chemins internes sont acceptés ; `javascript:`, `data:`, `blob:`,
  les identifiants dans l’URL et les schémas inconnus sont rejetés.
- Les images et avatars passent par `safeImageSrc` : `data:`/`javascript:`/
  `file:` refusés, credentials refusés, `blob:` local rendu sans optimisation.
- Les liens sociaux/support de `NavbarBlock` et les boutons de `NodeRenderer`
  sont normalisés par la même fonction ; une URL invalide devient `#` et ne
  peut pas exécuter de script.
- Les actions serveur du Stage exigent une session Supabase ; le
  `publisherId` est revérifié côté API Go (appartenance), et le layout reçu est
  parsé par `parseSiteLayouts` avant remplacement de l’état.
- **Limites** : le contenu du layout reste du JSON éditeur (rendu par les
  composants assainis) ; la CSP Next reste en `Report-Only` ; aucun test e2e
  navigateur du Stage n’a été exécuté dans cette passe.

### 4.14 Journaux, rate-limit et SSO

- **Caddy** : le snippet `log_qoe` remplace la query complète par
  `?REDACTED` et supprime `Authorization`, `Cookie`, `Referer`,
  `X-Forwarded-For` et `X-Real-IP` de chaque ligne d’accès ; tous les blocs de
  site l’importent.
- **Go** : `logging.RedactString` masque Bearer/JWT/`qoe_live_`/`sb_secret_`,
  les paramètres de query sensibles (`sso_token`, `email`, OTP…), les
  identifiants d’URL et **tout** email (aucune initiale/domaine conservé).
  `InitDefault` branche aussi le `log` stdlib sur ce writer, pas seulement
  `slog`.
- **Rate-limit** : Redis reste le limiteur distribué ; en cas d’échec, un GCRA
  local borné (`100 000` clés, élagage) applique le quota au lieu de laisser
  passer. La décision est comptée `degraded` et le log est bridé à une ligne
  par 30 s.
- **SSO web** : HS256 uniquement, `iss=qoe-sso`, `aud=qoe-apps`, `exp`
  obligatoire, secret ≥ 32 caractères, erreurs de vérification jamais
  journalisées avec le jeton. Un `state` aléatoire est lié à un cookie
  `HttpOnly`/`SameSite=Lax` et vérifié en temps constant au callback : un lien
  porteur du jeton d’un attaquant ne fixe plus la session de la victime
  (login CSRF). Les redirections porteuses de `sso_token` sont
  `Cache-Control: no-store` et `Referrer-Policy: no-referrer`.

## 5. Correctifs de la passe 2026-12-06

| ID     | Sévérité | Correctif                                                                                                                       | Fichiers                                                                                   | Preuve                                                                                                                                             |
| ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-01 | Critique | Autorisation ressource fail-closed même en observation                                                                          | `apps/api/internal/middleware/authzguard.go`                                               | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-02 | Critique | Chaîne Next/Sentry/Tiptap/sharp corrigée, 0 critique restant                                                                    | 11 `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`                                 | `pnpm audit --prod --audit-level high`                                                                                                             |
| SEC-03 | Élevée   | `style` HTML réduit à une allowlist CSS ; `rel=noopener` forcé                                                                  | `packages/ui/src/security/article-html.ts` + tests                                         | `vitest run src/security/__tests__/security.test.ts` (36 tests)                                                                                    |
| SEC-04 | Élevée   | `read` EPUB borne la taille réellement décompressée                                                                             | `apps/api/internal/modules/ebooks/epub.go`                                                 | `go test -p 1 ./internal/modules/ebooks`                                                                                                           |
| SEC-05 | Élevée   | Audience `authenticated`, rôle utilisateur et `exp` obligatoire pour les JWT                                                    | `apps/api/internal/middleware/auth.go` + tests                                             | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-06 | Moyenne  | Garde `guard:secrets` + étape CI + `verify`                                                                                     | `scripts/guard-secrets.mjs`, `package.json`, `.github/workflows/ci.yml`                    | `pnpm guard:secrets`                                                                                                                               |
| SEC-07 | Moyenne  | Cliquet d’audit mis à jour après triage                                                                                         | `scripts/audit-baseline.json`                                                              | `pnpm audit:guard`                                                                                                                                 |
| SEC-08 | Moyenne  | Upload média : préflight avant écriture + suppression de l’objet si le registre refuse                                          | `apps/api/internal/modules/creator/api_media.go`                                           | tests créateur + `go vet`                                                                                                                          |
| SEC-09 | Basse    | Image runtime API sortie d’Alpine 3.20 (EOL) vers 3.22                                                                          | `apps/api/Dockerfile`                                                                      | build image (CI)                                                                                                                                   |
| SEC-10 | Basse    | Une seule instance `prosemirror-view` 1.44.1 ; Tiptap aligné 3.35.1                                                             | `pnpm-workspace.yaml`, `apps/studio/package.json`                                          | `pnpm typecheck`                                                                                                                                   |
| SEC-11 | Moyenne  | Configuration de scopes API illisible/vide : fail-closed au lieu de tout rouvrir                                                | `apps/api/internal/middleware/apikey.go` + `apikey_scopes_test.go`                         | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-12 | Élevée   | HTML d’article assaini avant écriture dans l’EPUB (script/iframe/on*)                                                           | `apps/api/internal/modules/books/epub.go` + test                                           | `go test -p 1 ./internal/modules/books`                                                                                                            |
| SEC-13 | Basse    | CDN média : `nosniff`, CSP sandbox et CORP cross-origin                                                                         | `docker/caddy/Caddyfile`                                                                   | `caddy validate` (syntaxe ; certificat absent en local)                                                                                            |
| SEC-14 | Moyenne  | Domaines personnalisés : refus des hôtes plateforme/IP, HTTPS obligatoire, TLS on-demand après accord de l’API                  | `media/service.go`, `publishers/service.go`, `docker/caddy/Caddyfile`                      | `go test -p 1 ./internal/modules/media ./internal/modules/publishers` ; `caddy adapt` (syntaxe ; `validate` local bloqué par le certificat absent) |
| SEC-15 | Basse    | Exports CSV : neutralisation des formules tableur                                                                               | `apps/api/internal/csvsafe` + exports/audit                                                | `go test -p 1 ./internal/csvsafe ./internal/modules/admin`                                                                                         |
| SEC-16 | Basse    | Erreurs de config Redis/Postgres sans URL ni mot de passe dans les logs                                                         | `internal/cache`, `internal/queue`, `internal/dbpool`, `cmd/migrate`                       | `go test -p 1 ./internal/dbpool ./internal/cache ./internal/queue`                                                                                 |
| SEC-17 | Basse    | Sentry : PII, `Authorization`, cookies et jetons en query scrubés avant envoi                                                   | `packages/observability/src/sentry.ts` + test                                              | `pnpm --filter @qoe/observability test && … typecheck`                                                                                             |
| SEC-18 | Basse    | Page de connexion `auth.qoe.fi` non frameable, `nosniff`, HSTS                                                                  | `docker/caddy/Caddyfile`                                                                   | `caddy adapt` (syntaxe)                                                                                                                            |
| SEC-19 | Élevée   | Jetons mobile hors AsyncStorage : SecureStore chunké + migration + repli mémoire                                                | `apps/mobile/src/lib/secure-storage.ts`, `supabase.ts`, `accounts-manager.ts`              | `vitest` mobile 206/206 ; tests `secure-storage` et `native-security`                                                                              |
| SEC-20 | Élevée   | Transport mobile : HTTPS obligatoire en production, ATS strict, backup et permissions durcis                                    | `apps/mobile/src/lib/env.ts`, `api.ts`, `app.json` (prebuild natif)                        | `vitest` mobile ; `expo config` (voir § 6)                                                                                                         |
| SEC-21 | Moyenne  | Mobile : plus d’identifiants de démo préremplis, logs d’auth sans jeton ni email                                                | `login-screen.tsx`, `auth-provider.tsx`, `accounts-manager.ts`                             | `vitest` mobile ; revue de code                                                                                                                    |
| SEC-22 | Moyenne  | Stage : navigation/images assainies (`javascript:`, `data:`, credentials) et liens sociaux normalisés                           | `apps/studio/src/features/stage/safe-url.ts`, `TopBar.tsx`, `LeftPanelFull.tsx`, `@qoe/ui` | `vitest` Stage 7/7, UI 24/24 ; test `navigation`                                                                                                   |
| SEC-23 | Élevée   | `iss` JWT obligatoire côté Go, émetteur dérivé de `SUPABASE_AUTH_URL` (base ou `/auth/v1`)                                      | `apps/api/internal/middleware/auth.go`, `auth_extra_test.go`                               | `go test -p 1 ./internal/middleware`                                                                                                               |
| SEC-24 | Élevée   | Rate-limit Redis indisponible : repli GCRA local borné, métrique `degraded`, plus de fail-open silencieux                       | `apps/api/internal/middleware/ratelimit.go`, `ratelimit_failopen_test.go`                  | `go test -p 1 ./internal/middleware ./internal/secguard`                                                                                           |
| SEC-25 | Moyenne  | Caddy : query et en-têtes d’authentification retirés des logs d’accès ; politique unique `log_qoe`                              | `docker/caddy/Caddyfile`                                                                   | `caddy adapt` exit 0                                                                                                                               |
| SEC-26 | Moyenne  | Logs Go applicatifs : rédaction stdlib/slog des emails, JWT, clés et query sensibles                                            | `apps/api/internal/logging/slog.go`, `slog_test.go`                                        | `go test -p 1 ./internal/logging`                                                                                                                  |
| SEC-27 | Élevée   | SSO web : `alg`, `iss`, `aud` et `exp` imposés, secret ≥ 32 caractères, pas de jeton dans les erreurs ; `state` anti-login-CSRF | `packages/supabase/src/sso.ts`, `hardening.test.ts`, `apps/tenants/src/proxy.ts`           | `vitest @qoe/supabase` 73/73 ; typecheck tenants                                                                                                   |
| SEC-28 | Basse    | Redirections SSO : `no-store` et `no-referrer` pour les URLs contenant `sso_token`                                              | `packages/supabase/src/sso.ts`, `auth/sso/sync`, `auth/sso/callback`                       | `vitest @qoe/supabase` 73/73 ; typecheck core/tenants                                                                                              |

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
pnpm guard:secrets                          # attendu : 0 secret dans les fichiers suivis

# Go
cd apps/api
go vet ./...
go run golang.org/x/vuln/cmd/govulncheck@v1.10.0 ./...   # 0 vulnérabilité connue
go test -p 1 -count=1 ./...                 # PostgreSQL local démarré (pnpm db:local:start)
go test -p 1 -count=1 ./internal/middleware ./internal/modules/ebooks

# Front
pnpm typecheck
pnpm --filter @qoe/ui exec vitest run src/security/__tests__/security.test.ts
pnpm verify                                 # archive .audit/verify/<UTC>-<sha>/
pnpm verify:go                              # Go : vet + govulncheck + go test, tracés
pnpm verify:all                             # les deux suites, une seule trace consolidée
pnpm verify:ci                              # porte CI : plan complet tracé (gardes, audits, Turbo, Go)
pnpm verify:ci:doc                          # régénère la liste des contrôles dans ce document
pnpm verify:report                          # récapitulatif du dernier run archivé
pnpm format:check
```

Résultats du run final, exécuté sur `e218e5c69` **après** sa création
(2026-12-06, heure de Paris) — ce commit ne touche que la documentation, le
code exécutable est donc identique à `d6756a587`.

**Provenance des heures.** Les bornes exactes viennent du journal d’exécution
de la session ; ce journal n’est pas versionné et l’outillage n’a produit aucun
rapport de run (`turbo` sans `--summarize`, donc pas de `.turbo/runs/` ;
les outils de sécurité n’écrivent pas de fichier). Les traces
indépendantes encore présentes sur la machine sont citées pour chaque ligne ;
une valeur sans trace est marquée comme telle. La colonne « Résultat » (codes
de sortie et sorties de commandes) vient de ce journal : aucune sortie n’est
archivée, et les traces citées prouvent l’activité, les volumes et les heures,
pas le succès des commandes.

| Commande                      | Résultat                    | Bornes (journal)    | Trace indépendante                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm verify`                 | exit 0                      | 05:14:48 → 05:14:58 | **Aucune trace horaire** : aucune écriture dans `.turbo/cache` à 05:14, et `ui:audit` n’écrit `ui-budget.json` qu’avec `--update`. **75 tâches** exécutées (25 `lint`, 25 `test`, 25 `typecheck`), conformément au résumé Turbo archivé d’un run identique ; le `--dry=json` en annonce 97 parce qu’il ajoute les 19 `build` déduites et trois tâches `@qoe/tsconfig` sans script. Le décompte du journal est donc exact, même s’il n’était pas archivé pour ce run-là. |
| `go vet ./...`                | exit 0                      | 05:14:58 → 05:14:59 | **Oui, pour le départ** : deux fichiers du cache de build Go sont écrits à **05:14:58**. La borne de fin vient du journal.                                                                                                                                                                                                                                                                                                                                              |
| `govulncheck ./...`           | `No vulnerabilities found.` | 05:14:59 → 05:15:01 | **Aucune** : l’outil n’écrit pas de rapport dans ce mode. Bornes non tracées.                                                                                                                                                                                                                                                                                                                                                                                           |
| `go test -p 1 -count=1 ./...` | exit 0                      | 05:15:01 → 05:19:35 | **Oui** : `.dev/postgres-test.log` porte la première requête à **05:15:04.935** et la dernière à **05:19:26.446** ; le cache Go écrit 33 fichiers pendant la minute 05:15 (dont 2 à 05:15:02), puis 9/17/14/17 jusqu’à 05:19, le dernier à **05:19:25**. La fenêtre du journal est corroborée à quelques secondes près.                                                                                                                                                 |
| `pnpm guard:secrets`          | exit 0                      | 05:19:35 → 05:19:37 | **Aucune trace horaire** ; le nombre est en revanche vérifiable : le script lit `git ls-files -z`, et `git ls-files \| wc -l` donne **3 485** fichiers sur ce commit.                                                                                                                                                                                                                                                                                                   |

Le commit `e218e5c69` est daté par Git au **2026-12-06 05:14:38 +0100** et ne
modifie que `docs/CYBER-SECURITY.md` ; son parent `d6756a587` (04:30:47) est le
dernier commit de code. Les traces Go ci-dessus (05:14:58 au plus tôt) sont
postérieures à la création du commit : les étapes Go du run ont donc bien été
exécutées sur l’arbre documentaire, avec le code inchangé.

Autres contrôles de la passe (mêmes versions, mêmes résultats). Sauf mention
contraire, ces valeurs viennent du journal de session et ne sont pas archivées ;
le cliquet `scripts/audit-baseline.json` ne porte qu’une entrée high (zod), ce
qui recoupe le « 1 high » ci-dessous.

- `pnpm install` : exit 0 (dépendances inchangées hors `expo-secure-store`).
- `pnpm audit --prod --audit-level high` : **21 vulnérabilités, 0 critique,
  1 high** (zod, outillage Expo/eslint — voir § 8), 18 moderate, 2 low ;
  code de sortie 1 attendu, `pnpm audit:guard` reste vert.
- `go test -p 1 -count=1 ./internal/middleware ./internal/logging ./internal/secguard ./cmd/server` : exit 0.
- `vitest` ciblés, exécutés **avant** la création d’`e218e5c69`, sur le même
  code : mobile 206/206 (22 fichiers), `@qoe/supabase` 73/73 (6 fichiers), UI
  747/747 (118 fichiers), studio 686/686 (103 fichiers, dont Stage 56/56) ;
  typechecks mobile, UI, supabase, core, tenants et studio : 0. Les heures de
  ces passages (05:04–05:06) viennent du journal de session et ne sont pas
  archivées ; les compteurs non plus.
- `expo config --type public` : exit 0 ; ATS strict et mises à jour HTTPS
  présents dans la configuration résolue.
- `pnpm audit:guard` : exit 0 ; 1 avis high/critical trié (zod outillage).
- `pnpm format:check` : exit 0.
- `caddy fmt` + `caddy adapt` : exit 0 ; `caddy validate` local échoue
  uniquement sur le certificat `/etc/letsencrypt/...` absent du poste, pas sur
  la syntaxe. Les avertissements `header_up X-Forwarded-*` sont préexistants.

Aucun test désactivé ou skippé pour cette passe.

`pnpm verify` (exit 0) inclut lint, typecheck, tests, scripts, audit UI,
catalogue et les gardes de sécurité. Le tableau ci-dessus décrit le run final exécuté
sur `e218e5c69` le 2026-12-06 ; les autres contrôles listés ensuite ont été
exécutés sur le même code, certains avant la création du commit, sans heure
archivée. Les correctifs de sécurité vérifiés restent ceux de `d6756a587` ; les
commits suivants n’ajoutent que de l’outillage de preuve et de la
documentation, sans toucher aux surfaces applicatives. `pnpm verify` et
`pnpm verify:go` ont été rejoués sur cet outillage (archives
`.audit/verify/`). Les commandes doivent être recollées après tout changement
de code.

**Archive des prochains runs.** `pnpm verify`, `pnpm verify:go`,
`pnpm verify:all` et `pnpm verify:ci` écrivent leurs preuves dans
`.audit/verify/<horodatage UTC>-<sha>/` (ignoré
par Git, comme tout `.audit/`) : `meta.json` (commit, branche, arbre propre ou
sale, début, fin, durée et code de sortie de chaque étape), un journal par
commande (`<contrôle>.log`) et la
copie du résumé Turborepo produit par `--summarize` (`turbo-summary.json`).
Le résumé Turbo contient les heures epoch de chaque tâche : un run futur est
datable sans le journal de session. Chaque run écrit aussi une trace
consolidée `<horodatage>-<sha>.log` dans son dossier : en-tête du run, puis
pour chaque étape la commande exacte, les horodatages UTC, le code de sortie
et la sortie complète, y compris quand l’étape échoue. Son chemin est affiché
en fin de run. `pnpm verify:all` enchaîne les suites web et Go : sa trace
unique couvre les deux suites, y compris le résumé Turbo et les sorties des
outils de sécurité.

**La porte CI locale.** `pnpm verify:ci` exécute le plan complet listé
ci-dessous : Turbo avec `--summarize`, les audits, les gardes rapides, les
tests de scripts et les vérifications Go. Contrairement à `verify`, elle
**continue après un échec** : chaque contrôle garde sa sortie et son code, la
trace se clôt par un bloc `# Contrôles` qui donne le statut de chacun, et le
run sort non nul si au moins un contrôle a échoué. Une étape externe marquée
« indisponible toléré » dans la liste est notée `indisponible` avec la raison
et ne fait pas échouer la porte ; les autres contrôles s’exécutent quand même.
Les contrôles Go qui restent hors de la porte sont couverts par `verify:go` et
`verify:all`.

La convention d’archive est `<horodatage UTC>-<sha court>/` pour le dossier,
avec un journal par étape, `meta.json`, `turbo-summary.json` et la trace
consolidée `<même nom>.log` ; `.audit/` est déclaré dans `.gitignore`, donc
aucune archive n’entre dans l’historique Git.

**Anti-dérive de la couverture.** Le plan exécuté est centralisé dans
`scripts/lib/verify-ci-coverage.mjs` (`ciPlan()`), utilisé par `verify:ci`
comme par `verify:report`. `pnpm test:scripts` confronte ce plan aux scripts
`guard:*` et `arch:*` de `package.json` ainsi qu’aux commandes de vérification
des blocs `run:` de `.github/workflows/*.yml`. L’audit est **bidirectionnel** :
tout contrôle absent doit être déclaré dans `CI_OUT_OF_SCOPE` avec une
justification, et inversement chaque contrôle du plan doit exister dans
`package.json`, pointer vers un fichier `scripts/...` présent, et chaque entrée
hors périmètre doit désigner un script racine existant et une commande CI
encore observée. Une entrée obsolète est refusée avec son nom exact. La liste
hors périmètre est donc vérifiée, pas seulement documentée : couverture TS/Go,
e2e, build, audit npm, migrations/seed, `gofmt` et installations d’outils
restent dans leurs jobs CI dédiés.

**Ajouter ou retirer un contrôle.** Pour ajouter un garde, créer le script,
l’ajouter à `ciPlan()` (ou à `FAST_GUARDS` s’il s’agit d’un garde rapide) et
vérifier que `pnpm test:scripts` le voit. Pour le retirer, le retirer du plan
et de `package.json`, ou le déplacer dans `CI_OUT_OF_SCOPE` avec une raison et
une commande CI réellement lancée. Une entrée hors périmètre sans commande CI
ou sans script racine fait échouer le test ; elle ne reste jamais « au cas
ou ». La CI garde ses jobs parallèles : lancer `verify:ci` dans un job
supplémentaire dupliquerait Turbo et les tests, donc la commande reste la
porte locale équivalente, pas un remplacement du workflow.

**Liste vérifiée des contrôles.** Les deux blocs ci-dessous et l’annexe de
`docs/AUDIT-CHECKLIST.md` sont générés depuis `ciPlan()` et `CI_OUT_OF_SCOPE`
par `pnpm verify:ci:doc` ;
`pnpm test:scripts` refuse toute divergence (contrôle absent, ligne obsolète
ou nom divergent) en citant le fichier. `pnpm verify:ci:doc --check` fait le
même contrôle sans écrire. Le bloc hors périmètre est généré pour la même
raison : une commande CI non exécutée localement doit rester déclarée avec sa
justification, sinon elle est soit oubliée, soit recopiée à la main et dérive.
Après un ajout ou un retrait, lancer la commande puis committer la doc avec le
plan ; une ligne de doc sans contrôle correspondant fait échouer les tests.

<!-- verify-ci-controls:start -->

```text
Contrôles exécutés (21) — généré par pnpm verify:ci:doc ; ne pas éditer à la main.
  1. turbo — Turbo lint, typecheck, test (--summarize)
  2. test-scripts — script test:scripts
  3. ui-audit — script ui:audit
  4. ui-catalog — script ui:catalog --check
  5. ui-pack — script ui:pack --check
  6. guard-secrets — script guard:secrets
  7. govulncheck — binaire govulncheck ./... (indisponible toléré)
  8. typecheck-root — script typecheck:root
  9. arch-audit — script arch:audit
 10. guard-seed-script — script guard:seed-script
 11. guard-legal-consent — script guard:legal-consent
 12. guard-dangerous-html — script guard:dangerous-html
 13. guard-flags-parity — script guard:flags-parity
 14. guard-article-links — script guard:article-links
 15. guard-profile-links — script guard:profile-links
 16. guard-media-origin — script guard:media-origin
 17. guard-tsconfig — script guard:tsconfig
 18. guard-i18n — script guard:i18n
 19. guard-native-confirm — script guard:native-confirm
 20. guard-order-total — script guard:order-total
 21. guard-sqlc — script guard:sqlc
```

<!-- verify-ci-controls:end -->

<!-- verify-ci-out-of-scope:start -->

```text
Hors périmètre (16) — généré par pnpm verify:ci:doc ; ne pas éditer à la main.
  1. audit:guard — cliquet pnpm audit : dépend du registre npm et de la baseline, exécuté par le job CI dédié ; hors porte locale reproductible.
  2. test:coverage — seuils de couverture TypeScript, exécutés par les jobs CI de couverture.
  3. test:api — tests Go sur PostgreSQL partagé (Docker), exécutés par le job CI dédié.
  4. build — build de production, pas un contrôle statique ; job CI dédié.
  5. e2e — e2e navigateur Playwright, job CI dédié.
  6. e2e:install — installation des navigateurs Playwright, préparation d’environnement.
  7. e2e:studio-auth — parcours studio authentifié avec pile jetable Docker, job CI dédié.
  8. exec:playwright — exécution Playwright directe (e2e/visuel), job CI dédié.
  9. intl:compile — compilation des catalogues Lingui, préparation de build.
 10. go:vet — backend Go : couvert par `verify:go`/`verify:all` et le job CI, qui fournit les services nécessaires.
 11. go:build — build du backend Go, job CI dédié.
 12. go:test — tests Go et seuils de couverture (PostgreSQL/services) : couverts par `verify:go`/`verify:all` et le job CI.
 13. gofmt — formatage Go (`gofmt -l .`), job CI dédié ; `verify:go` ne le lance pas.
 14. go:setup — migrations/seed de la base e2e, préparation d’environnement.
 15. go:install — installation d’outils Go (sqlc, govulncheck), préparation d’environnement.
 16. go:list — calcul des paquets pour le sharding CI, préparation d’environnement.
```

<!-- verify-ci-out-of-scope:end -->

Les dossiers `.audit/` restent locaux ; pour une preuve partagée, joindre
`meta.json`, `turbo-summary.json` et la trace du run au rapport de release.

`pnpm verify:report` relit la dernière archive (ou un run précis par nom ou
préfixe, `--failed` pour le dernier échec, `--list`, `--prune`) : commit,
propreté de l’arbre, horodatage, code de sortie global, code et durée de
chaque étape, nombre de tâches Turbo, verdicts des outils de sécurité. Une archive absente, un run en échec ou une étape manquante
sont signalés sans crash. `--failed` ne retient qu’un run terminé avec un code
non nul : une archive interrompue avant `meta.json` n’a pas de verdict et ne
masque plus un échec réel ; la rétention, elle, la conserve par prudence. La
rétention s’applique à la fin de chaque run et
via `--prune` : `QOE_VERIFY_KEEP` (défaut 20, minimum 1) et
`QOE_VERIFY_KEEP_FAILED` (défaut 5) conservent les N derniers runs et les M
derniers échecs ; le run courant n’est jamais supprimé. `QOE_VERIFY_DIR`
déplace l’archive, en écriture comme en lecture.

Note d’exécution : les timeouts observés avant cette passe venaient de fichiers
du dépôt restés en mode cloud `dataless` (chaque lecture déclenchait un
téléchargement de plusieurs secondes, et `go:embed` voyait les octets changer
pendant la lecture). Les fichiers suivis et les assets de seed ont été
matérialisés localement ; les commandes ci-dessus ont ensuite été relancées
sans skip ni garde désactivé. Le seul échec transitoire de `go vet`
(`file changed between reads`) a disparu une fois les assets stables, sans
modification du code Go.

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

| Risque                                                            | Sévérité                 | Pourquoi il reste                                                                                                                                                                                                                                                                                      | Décision / plan                                                                                                                                                                   |
| ----------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSP Next en `Report-Only`, avec `unsafe-inline`/`unsafe-eval`     | Moyenne                  | Le passage en enforce casse les styles inline et le runtime Next ; il faut une passe nonce/hash et un parcours e2e dédié                                                                                                                                                                               | Garder report-only, collecter les violations, planifier l’enforce avec nonce. Ne pas prétendre que la CSP protège aujourd’hui.                                                    |
| Repli rate-limit local par processus                              | Moyenne                  | Redis indisponible, chaque instance applique son propre GCRA borné : un attaquant réparti sur plusieurs instances peut dépasser le quota global, et une table saturée libère une clé arbitraire. Le fail-open silencieux est supprimé.                                                                 | Surveiller `qoe_ratelimit_decisions_total{result="degraded"}` et l’alerte Redis ; capacity/plan de restauration Redis ; ne pas exposer plusieurs instances sans limiteur partagé. |
| `zod` 3.25.76 (high, outillage)                                   | Basse                    | La correction est un changement majeur vers 4.6.6, exigé par `@expo/cli` et `eslint-config-next` ; aucun chemin runtime serveur                                                                                                                                                                        | Accepter dans le cliquet, monter dès que les dépendances amont le permettent. Ne pas forcer un override majeur.                                                                   |
| Pas de RLS PostgreSQL                                             | Moyenne                  | L’autorisation est dans Go ; activer RLS demanderait de repenser toutes les requêtes et les migrations                                                                                                                                                                                                 | Documenté. Un accès direct à la base avec le rôle applicatif contourne l’autorisation ; le rôle doit rester limité au réseau interne.                                             |
| Actions CI épinglées par tag (`@v7`, `@v6`)                       | Basse                    | Un tag peut être déplacé ; l’épinglage SHA est plus fort                                                                                                                                                                                                                                               | Planifier l’épinglage SHA des actions et la vérification Dependabot.                                                                                                              |
| Exemples `examples/creator-front-nextjs` en HTML brut             | Basse                    | Ce sont des exemples non déployés, hors runtime                                                                                                                                                                                                                                                        | Ne pas les déployer tels quels ; ajouter un avertissement dans leur README.                                                                                                       |
| Mobile : appareil rooté/jailbreaké, OTA, absence de pinning       | Moyenne                  | SecureStore protège au repos, mais un OS compromis ou un compte Expo/OTA compromis peut lire la session ou pousser un bundle. Pas de certificate pinning ni d’attestation d’intégrité.                                                                                                                 | Accepter le risque plateforme ; activer la signature de code OTA et la double validation des releases ; ne jamais mettre de secret durable dans le bundle.                        |
| Stage : CSP Report-Only et JSON éditeur                           | Basse                    | Le layout est du JSON éditeur rendu par des composants assainis ; la CSP Next n’est pas encore enforcing.                                                                                                                                                                                              | Garder les sanitizers ; planifier la CSP à nonce avant d’ouvrir Stage à des auteurs non fiables.                                                                                  |
| Configuration Supabase (MFA, politique de mot de passe, RLS Auth) | Moyenne                  | Hors dépôt, dépend de l’instance self-hosted                                                                                                                                                                                                                                                           | Vérifier dans la console Supabase : MFA, longueur de mot de passe, rotation des clés, restriction réseau.                                                                         |
| Secrets du VPS / Caddy / DNS                                      | Élevée si mal configurés | Hors dépôt                                                                                                                                                                                                                                                                                             | Runbook d’exploitation séparé ; jamais dans ce dépôt.                                                                                                                             |
| Deux jetons dans l’histoire Git                                   | Élevée                   | Capturés dans des journaux d’agents avant d’être ignorés ; toujours lisibles dans l’historique                                                                                                                                                                                                         | Révoquer puis réécrire l’histoire (§ 8.1). Ne pas déclarer clos avant rotation confirmée.                                                                                         |
| Upload Go `/v1/creator/media` sans ré-encodage                    | Basse                    | Ce chemin valide les magic bytes mais stocke les octets d’origine (EXIF, éventuel polyglotte) ; le chemin Next/Sharp ré-encode, lui                                                                                                                                                                    | Ajouter le ré-encodage Sharp (ou supprimer ce chemin au profit du pipeline Next) ; le CDN porte désormais `nosniff` + CSP sandbox (SEC-13).                                       |
| Domaine personnalisé sans preuve DNS                              | Basse                    | `Publisher.customDomain` est unique, les hôtes plateforme/IP sont refusés et le HTTPS est désormais obligatoire : Caddy n’émet le cert on-demand qu’après l’accord de `/internal/tls-ask`, et ACME exige que le DNS pointe vers le serveur. Reste le squatting avant que la victime ne pointe son DNS. | Ajouter une table `PublisherDomain` (jeton TXT, statut pending/verified) pour prouver la propriété avant même le premier pointage DNS.                                            |
| Step-up MFA en observation par défaut                             | Moyenne                  | Le flag `authz-enforce` vaut `false` au démarrage : une preuve MFA insuffisante est journalisée, pas refusée ; les refus de ressource, session et suspension restent bloquants                                                                                                                         | Armer `authz-enforce` après inventaire des comptes ; ne jamais réintroduire l’observation sur les refus de ressource.                                                             |
| Jeton SSO encore présent dans l’URL de redirection                | Moyenne                  | Le flux SSO place `sso_token` en query ; Caddy et les logs Go le masquent, et la réponse est `no-store`/`no-referrer`, mais l’URL peut subsister dans l’historique du navigateur ou un module complémentaire.                                                                                          | Évoluer vers un code d’échange à usage unique (POST) ; en attendant, limiter la durée de vie (60 s) et ne jamais journaliser l’URL brute.                                         |
| PII dans les logs applicatifs                                     | Basse                    | Les writers stdlib et `slog` rédigent emails, jetons et query sensibles ; les logs de fournisseurs (Sentry, reverse proxy amont) restent hors dépôt.                                                                                                                                                   | Vérifier les rétentions et les scrubbers des fournisseurs ; ne pas réintroduire de `fmt.Printf` métier avec une PII.                                                              |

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

### 8.2 Reste à faire côté utilisateur

Ces points exigent une décision, une autorisation ou un accès qui ne sont pas
dans le dépôt. Ils ne peuvent pas être clos par du code local :

1. **Révoquer les deux secrets historiques** (Bearer Z.ai et clé MCP 21st.dev)
   chez leurs fournisseurs, puis vérifier l’absence d’usage anormal. La
   révocation précède toute réécriture d’histoire.
2. **Autoriser la réécriture d’histoire et le force-push** (`git filter-repo`
   ou BFG) après sauvegarde, puis faire repartir tous les clones d’un nouveau
   clone. Aucune de ces actions n’a été exécutée dans cette passe.
3. **Armer `authz-enforce`** après inventaire des comptes : aujourd’hui le
   step-up MFA est en observation ; les refus de ressource, session et
   suspension restent bloquants.
4. **Vérifier sur le VPS** le `Caddyfile` réellement chargé, les certificats
   Let’s Encrypt, la redaction des logs en runtime et la rétention ; le fichier
   du dépôt passe `caddy adapt`, mais le runtime n’est pas testé ici.
5. **Configurer Supabase** : MFA, politique de mot de passe, rotation des clés,
   restriction réseau de PostgreSQL/Redis, `SUPABASE_AUTH_URL` exacte (l’`iss`
   en dépend) et `SSO_JWT_SECRET` ≥ 32 caractères.
6. **Décider du push, du build et du déploiement** : cette passe reste en
   commits locaux. Aucun push, aucune image publiée, aucun déploiement.
7. **Signature OTA / stores mobiles** : clés Expo/EAS, comptes Apple/Google et
   signature de code ; sans eux, le durcissement mobile n’est pas distribuable.
8. **Test d’intrusion externe et revue tierce** : un audit interne ne remplace
   pas une revue adversariale indépendante.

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
| Mobile          | `apps/mobile/src/lib/secure-storage.ts`, `env.ts`, `api.ts`, `app.json`    |
| Stage           | `apps/studio/src/features/stage/safe-url.ts`, `@qoe/ui/src/image-utils.ts` |
| Logs / quotas   | `apps/api/internal/logging/`, `apps/api/internal/middleware/ratelimit.go`  |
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
- [ ] Mobile : aucun jeton en clair (SecureStore), URL HTTPS validée, pas de
      WebView ni de deep link porteur de jeton.
- [ ] Stage : toute URL de navigation/image passe par `safe-url` /
      `safeImageSrc` ; `javascript:` et `data:` sont refusés.
- [ ] Un test de non-régression couvre le refus, pas seulement le succès.
- [ ] `pnpm guard:secrets`, `pnpm audit:guard` et les tests ciblés passent.

## 14. Limites de cette passe

- Mobile et Stage ont été lus et corrigés, mais **aucun build iOS/Android**,
  aucun test sur appareil réel et aucun parcours e2e navigateur du Stage n’a
  été exécuté ici. Les tests sont unitaires (Vitest/Go) et les typechecks.
- La configuration réelle du VPS, de Caddy (runtime/certificats), de Supabase
  et des fournisseurs n’est pas dans le dépôt ; les hypothèses du § 9 doivent
  être vérifiées. Le `Caddyfile` est, lui, versionné et validé syntaxiquement
  (`caddy adapt`), pas déployé.
- La CSP reste en report-only ; elle n’est pas une barrière active.
- Le rate-limit Redis n’est plus fail-open : le repli local est dégradé et
  par processus, pas un limiteur distribué.
- Le mobile ne fait ni certificate pinning, ni attestation d’intégrité, ni
  détection de root/jailbreak ; ces contrôles dépendent de l’OS et des stores.
- Aucun test de pénétration externe, aucune revue de code par un tiers, aucun
  fuzzing continu n’a été réalisé dans cette passe.
- Un audit ne prouve pas l’absence de faille. La sécurité est un processus :
  ce registre doit rester vivant, et chaque nouveau risque doit y entrer avec
  une décision écrite.

## 15. Mise à jour — 2026-12-25 (domaine personnalisé, studio média mobile)

- **Domaine personnalisé d’un profil personnel** : `PATCH /v1/settings/publisher`
  accepte `customDomain` pour toutes les publications. Le service applique la même
  validation que `PATCH /v1/media/{id}/settings` : format DNS borné (253 caractères),
  minuscules/FQDN, refus des IP, de `localhost`, des domaines `qoe.fi`/`qoe.test` et
  des suffixes internes (`.local`, `.internal`, `.localhost`), contrôle d’unicité entre
  publications avant écriture et re-vérification de la collision (23505) dans la
  transaction. L’autorisation reste `authorizeSettings` (propriétaire personnel ou
  membre média avec `media:manage_settings`). Tests unitaires dédiés.
- **Studio média mobile** : équipe/invitations/liens/clés API/audit réutilisent les
  gardes N1/N2 et permissions serveur existantes ; aucun contrôle d’autorisation n’est
  recalculé côté client. Le secret d’une clé API n’est rendu qu’à la création/rotation,
  affiché une seule fois et copié via le presse-papiers, jamais journalisé.
- **Mobile hors ligne** : le cache d’articles est isolé par identifiant de compte,
  expire après 7 jours, est plafonné à 30 entrées et ne stocke que la réponse
  effectivement servie par l’API (contenu payant toujours tronqué côté serveur). Les
  brouillons locaux d’articles et de pensées restent sur l’appareil et sont effacés
  après enregistrement serveur réussi. Aucun nouvel analytics ni traceur n’a été ajouté.
