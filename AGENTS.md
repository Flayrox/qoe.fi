# qoe.fi — repères pour les agents

## Mémoire du chantier

Ce repo tient sa mémoire dans des plans vivants versionnés. **Lis-les avant de coder, mets-les à jour après.**

| Fichier                         | Contenu                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| `apps/admin/ADMIN-PLAN.md`      | Plan vivant de la console admin                                                               |
| `apps/studio/EDITOR-PLAN.md`    | Plan vivant de l’éditeur studio                                                               |
| `apps/studio/ANALYTICS-PLAN.md` | Plan vivant des analytics (multi-auteurs/médias)                                              |
| `docs/AUDIT-CHECKLIST.md`       | Checklist d'audit : un lot par package, une ligne par fichier/fonction                        |
| `docs/CYBER-SECURITY.md`        | Registre vivant sécurité : modèle de menace, surfaces, risques résiduels, runbook             |
| `docs/CONTENT-GRAPH-PLAN.md`    | Plan vivant du graphe de contenu (post unifié, arêtes) et de la recommandation — lots L41→L43 |

## Rythme imposé — un commit par lot d'audit

- **Un lot = un commit.** Chaque lot de `docs/AUDIT-CHECKLIST.md` se termine par un commit dédié (`audit(<lot>): …`) qui contient le code, les tests et la mise à jour de la checklist. Rien d'un lot clos ne reste en travail non commité.
- **Un changement = un commit.** Tout changement cohérent et vert est commité immédiatement, même transverse, même petit, même s'il ne clôt pas un lot (`fix(...)`, `chore(...)`, `docs(...)`). Un lot peut donc produire plusieurs commits ; on ne laisse jamais une correction vérifiée en travail non commité.
- **Aller au plus profond à chaque passage.** Pour chaque fichier et chaque fonction exportée : lire les appelants réels, les colonnes SQL et les validations Go en doublon, pas seulement le code du package. Si une primitive native, une API plus récente ou un garde CI remplace proprement l'existant, on remplace dans le même lot.
- **Aucun bug laissé ouvert.** Un défaut constaté se corrige dans le lot, même s'il déborde du périmètre initial (test rouge d'abord, correctif, preuve). Une correction qui exige une décision produit passe `bloqué` avec la question écrite — jamais « plus tard » implicite.
- **Preuve avant verdict.** Une ligne `durci` sans commande verte (test, typecheck, lint) recollée dans la checklist n'a pas sa place : on écrit la commande et son résultat.
- **Vérification proportionnée.** Pour un lot contenu (composant, util, conversion de chaînes), les tests ciblés + typecheck + gardes suffisent. On ne démarre un serveur de dev ou un navigateur que si le risque est visuel ou de parcours réel (layout, hydratation, OAuth, temps réel) : pas de serveur pour « aller voir » un changement qui n'a rien de deep.

## Portabilité d'infra — self-hosted d'abord, CDN interchangeable

Le scale ne doit jamais demander de toucher au code : il change une variable
d'environnement. Règle appliquée à chaque lot (axe 8 de la checklist).

- **Supabase = self-hosted par défaut.** On ne code jamais un domaine
  propriétaire (`xxx.supabase.co`, `cdn.qoe.fi`) dans la logique : le client
  Supabase reçoit `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL`, qui pointent
  aussi bien vers le cloud que vers notre instance auto-hébergée.
- **Une seule source pour l'origine des médias.** Toute URL publique d'image
  passe par une fonction de résolution (`resolveMediaCdnBase()`), pilotée par
  une variable d'environnement, avec un défaut déterministe. Aucune
  concaténation d'hôte à la main, aucun `https://cdn…` littéral dans un
  composant.
- **Prêt pour Bunny / Cloudflare / R2 / imgproxy.** Le rewrite d'URL est un
  remplacement d'origine (Supabase → CDN), pas une reconstruction de chemin :
  changer de CDN = changer la variable. Les URLs déjà servies par un ancien CDN
  restent reconnues (idempotence + hôtes historiques), sinon les images en base
  cassent au basculement.
- **Rien d'absolu quand un chemin suffit.** Préférer stocker la clé/le chemin
  storage et l'origine configurable ; une URL absolue en base est une dette de
  migration (à documenter si inévitable).
- **Une preuve par règle.** Chaque résolution d'origine a un test unitaire qui
  prouve : défaut sans variable, surcharge par variable, idempotence, et refus
  d'un hôte étranger.

## Architecture en une page

- **Backend** : `apps/api` (Go, chi + pgx + sqlc + asynq + pgvector, migrations goose dans `apps/api/sql/migrations`). C'est la **source de vérité** métier.
- **Front** : `apps/core` (lecteur), `apps/studio` (créateur), `apps/admin` (ops), `apps/tenants` (publications multi-tenant), `apps/hi` (vitrine), `apps/mobile` (Expo).
- **Partagé** : `packages/sdk` (server actions → proxy vers Go), `packages/ui` (design system), `packages/supabase` (auth), `packages/auth`, `packages/flags`, `packages/observability`.
- **Temps réel** : `apps/collab-server` (Yjs, édition collaborative uniquement).

## Environnement de dev

- **Aucun Docker en local.** L’infra (Postgres, Redis, etc.) tourne sur le VPS Hetzner et la base de dev principale y est hébergée. Ne pas lancer `docker compose` sur le poste.
- **API Go de dev = binaire launchd** (`~/.qoefi/bin/qoe-server`, port 15407). `pnpm dev:api` le
  reconstruit puis recharge `com.qoefi.api-server`/`com.qoefi.api-worker` ; `pnpm dev` et
  `scripts/dev-up.sh` l'appellent en `--if-stale` (build seulement si une source Go est plus récente).
  Sans ce rebuild, un correctif Go commité n'est **pas** servi : mesuré le 2026-12-08, l'allowlist
  CORS corrigée restait inopérante dans le navigateur. `node scripts/dev-api.mjs --check` dit si le
  binaire en service est périmé.
- **PostgreSQL de test local (sans Docker)** : `pnpm db:local:start` provisionne un cluster éphémère pgvector sur `127.0.0.1:55432`, avec `stop`/`status`/`reset`. Les tests Go l'utilisent par défaut ; s'il est absent, ils échouent avec `pnpm db:local:start`, jamais en skip. Détails : `docs/DEVELOPMENT.md`.
- `pnpm dev:vps` démarre la stack locale (Next.js + API Go via launchd + Caddy) branchée sur cette base distante (`DATABASE_URL` → `116.203.158.47:15409`).
- Domaines locaux : `qoe.test` (core), `studio.qoe.test`, `admin.qoe.test`, API sur `api.qoe.test:15407`. `/etc/hosts` ne porte que les `*.qoe.test` **listés** et macOS n'y connaît pas de joker : un `jean.qoe.test` non déclaré ne résout pas, alors que Caddy (`http://*.qoe.test`) et l'app tenants le servent parfaitement.
- **Sous-domaine de tenant arbitraire sur `qoe.test`** : `scripts/dev-proxy.sh` démarre Caddy (**non bloquant** : port 80 pris ou binaire absent = simple avertissement) puis le résolveur via `scripts/dev-dns-up.sh`, **idempotent** — un résolveur déjà actif est détecté par une vraie requête DNS (jamais par un port ouvert), et une panne est affichée avec la queue du log, pas avalée. `pnpm dev:dns` le lance seul, `node scripts/dev-dns.mjs --check` dit s'il répond. Zéro dépendance : `A → 127.0.0.1` pour `qoe.test` et `*.qoe.test`, NODATA en AAAA, NXDOMAIN hors zone.
  macOS ne le consulte qu'après **une seule commande sudo** :
  `printf 'nameserver 127.0.0.1\nport 15353\n' | sudo tee /etc/resolver/test`
  (53 exige des privilèges, 5353 est le mDNS de macOS). `pnpm e2e:preflight` diagnostique les **deux moitiés** (résolveur qui répond + `/etc/resolver/test` présent) et rappelle cette commande en avertissement non bloquant ; sans elles, seul `lvh.me` (DNS public à joker) porte les sous-domaines arbitraires. Ce geste `sudo` reste à la charge de l'utilisateur : rien dans le dépôt n'écrit dans `/etc`.
- **Caddy + DNS : un seul chemin** (`scripts/dev-proxy.sh`), appelé par `pnpm dev` (non bloquant : `|| true`),
  `scripts/dev-vps.sh` et `scripts/dev-up.sh`. `scripts/lib/dev-proxy.test.mjs` échoue si un point d'entrée
  cesse d'y passer ou réimplémente Caddy — c'est ce qui garantit que la promesse `*.qoe.test` ne dépend
  plus du seul flux qui exige Docker.
- **Vérifier le flux de dev entier sans Docker ni Supabase local** : `QOE_SKIP_CLEAN=1 QOE_SKIP_APPS=1`
  (options du script, sans effet en usage normal) + deux doublures `docker`/`supabase` sur `PATH`. Les
  doublures ne simulent **rien du DNS** : le résolveur tourne pour de vrai, `dev-up.sh` est invoqué
  tel quel, et `QOE_SKIP_APPS=1` propage le code de sortie du DNS — une panne réelle du résolveur
  fait donc sortir le script en **1** avec la queue du log à l'écran. Mesuré le 2026-12-08 : départ
  sans résolveur → `dev-proxy.sh` puis `dev-dns-up.sh` appelés une seule fois (trace `bash -x`), résolveur démarré,
  `tenant-arbitraire-42.qoe.test → 127.0.0.1` juste après, second lancement « déjà actif » sans
  doublon (1 → 1 processus), panne par port occupé → `⚠` + exit 1.
- Caddy de dev a un **repli 404 explicite** : un hôte non apparié (ex. `a.b.qoe.test`, `www.<tenant>.qoe.test`) renvoyait `200 OK` avec un corps vide — une sonde de santé lisait un succès et le navigateur une page blanche (mesuré le 2026-12-08).
- **Préflight e2e** : `pnpm e2e:preflight` (joué par `scripts/e2e.sh` avant les cinq builds **et** par le
  `globalSetup` de Playwright pour tout `pnpm e2e`) vérifie la machine avant le premier navigateur :
  résolution de `lvh.me` **et d'un sous-domaine arbitraire**, relais GoTrue sur
  `127.0.0.1:54321`, Redis du run (`REDIS_URL`). Échec = message exact + commande de réparation ;
  Redis avertit seulement en local (`QOE_E2E_STRICT=1` en fait un échec), et GoTrue est informatif
  en CI (jobs sans GoTrue).
- **Suite e2e complète** : `pnpm e2e:isolated` (relais Hetzner + Postgres de test local, cf. préflight) joue les
  6 vagues du dépôt, builds compris ; `QOE_E2E_SKIP_BUILD=1` réutilise les builds. Mesuré le
  2026-11-25 : **252 cas + setup verts, 0 échec / 0 skip / 0 flaky**, deux runs consécutifs ;
  suite visuelle séparée `pnpm e2e:visual` : **27/27**, mesurée le 2026-12-05 (et
  27/27 en CI Linux, comparée à ses références committées depuis cette date).
  Hors de portée local : `pnpm e2e:studio-auth` exige Docker et une pile jetable
  Postgres/Redis/GoTrue (chemin CI uniquement, spec derrière `STUDIO_AUTH_JOURNEY=1`) ; la CI
  distante n'a pas d'accès SSH au VPS Hetzner et garde donc ses propres services et skips visibles.
- **Stack Supabase de test/dev = celui du VPS Hetzner** (self-hosted, `116.203.158.47:54321`).
  Aucun `supabase start` local n'est requis : `pnpm dev:vps` (ou
  `scripts/ensure-supabase-hetzner.sh ensure`) ouvre un tunnel SSH et l'expose sur
  `127.0.0.1:54321`, l'origine que l'application et les e2e visent déjà. La règle
  `resolveSupabaseUrl` reste en place : un build local ne peut toujours pas viser la
  production, le relais garde une origine loopback.
- Les données de test vivent dans cette base partagée : vérifier leur existence avant d’insérer.
- **E-mails en local** : `pnpm mail:dev` lance un puits SMTP autonome (sans
  dépendance) sur `127.0.0.1:1025` qui écrit chaque message en `.eml` dans
  `.mail-outbox/` (gitignoré). Pointer le mailer dessus :
  `EMAIL_PROVIDER=smtp SMTP_HOST=127.0.0.1 SMTP_PORT=1025` (SMTP_USER vide →
  aucune AUTH, donc aucun TLS requis).

## Commandes utiles

```bash
pnpm dev                 # .env + i18n + API + proxy (Caddy, DNS) + turbo dev
pnpm typecheck           # tsc sur tout le workspace
pnpm lint
pnpm test                # vitest
pnpm test:api            # Go + PostgreSQL réel (cluster local :55432, docker en CI)
pnpm e2e                 # Playwright
pnpm db:migrate          # goose up (apps/api)
pnpm ui:audit             # ratchet de dette UI
pnpm guard:article-links  # interdit les liens d'article obsolètes (`/article/{slug}`)
pnpm mail:dev             # puits SMTP local (`.mail-outbox/*.eml`)
pnpm ui:catalog          # régénère le catalogue du UI lab
```

## Ordre des lots — le mobile passe en dernier

- **Le mobile n'est pas prioritaire pour l'instant.** Le lot L26 (`apps/mobile/src/**` +
  `apps/mobile/modules/**`) est **mis en pause**, non clos, avec son reliquat nommé dans
  `docs/AUDIT-CHECKLIST.md`. On n'ouvre plus de fichier mobile de sa propre initiative.
- **On ne travaille sur `apps/mobile/**` que si l'utilisateur le demande explicitement**
  (un message qui nomme le mobile). Sinon : on saute, on note le défaut repéré dans la
  checklist mobile et on continue la feuille de route sur les lots web/Go.
- **État au 2026-12-05** : lots clos (L01→L25, L27→L39 ; L41→L50) ; zones en pause : **Stage** et **L26
  mobile** ; **L40** planifié (produit, `R49`). La frontière canonique est en tête de
  `docs/AUDIT-CHECKLIST.md` ; la suite est produit, pas architecture.
- Un défaut mobile **mesuré** mais non corrigé reste listé avec sa raison (`reporté en fin de
campagne`) : jamais « plus tard » implicite, jamais de correctif mobile non demandé.

## Stage — pause totale

- **Qoefi Stage (l'éditeur canvas, l'équivalent Figma du site) est en pause totale**, non clos,
  sur décision explicite. Il vit dans `apps/studio/src/features/stage/**` (+ le sous-ensemble
  vendorisé `vendor/onlook/**`) et se monte sur `/settings/design`
  (`apps/studio/src/app/(creator)/settings/design/page.tsx`), pas sur une route dédiée.
- **On n'ouvre plus un fichier Stage de sa propre initiative.** On ne le reprend que si
  l'utilisateur le demande explicitement, et après une décision produit écrite sur son modèle
  d'édition.
- Corollaire : aucun lot transverse (i18n, dialogues composés, refactors) ne « traverse »
  `features/stage/**` au passage. Un défaut Stage constaté se **note** dans
  `docs/AUDIT-CHECKLIST.md` (section « Stage — pause totale »), il ne se corrige pas.
- Le reliquat nommé (undo non groupé, snapshot à chaque publication, modèle mono-page) et ses
  questions produit sont dans `docs/AUDIT-CHECKLIST.md` ; à remesurer à la reprise.

## Traductions — le studio est fait, les autres apps non

- **État mesuré le 2026-12-04** (`QOE_I18N_ZONES=apps/<app>/src node scripts/check-i18n-hardcoded.mjs`) :
  studio, `hi`, `tenants` et `core` à **0**, `admin` **1 548** copies FR / 123 fichiers.
- **Ordre imposé** : `tenants` → `core` → `admin`. Une app se traite **entièrement** dans le
  même tour (jamais une surface mi-traduite) : critère de sortie `QOE_I18N_ZONES=apps/<app>/src` à
  **0**, catalogues régénérés, EN traduit à **100 %** (aucun `msgstr` vide).
- **Admin différé (décision du 2026-12-04).** L'équipe admin est francophone : on ne convertit pas
  les 1 548 chaînes maintenant. La structure reste prête — Lingui extrait déjà `apps/admin`, les
  catalogues sont partagés et le garde s'étendra à `apps/admin/src` le jour où l'équipe grandit.
  Il suffira alors de convertir les chaînes, de traduire l'EN et d'ajouter la zone au garde, sans
  reprise d'architecture ni de schéma.
- **Exception documentée** : les endonymes du sélecteur de langue (`Français`, `English`) ne se
  traduisent pas ; ils vivent dans une constante de `apps/hi/src/components/layout/Footer.tsx`.
- `mobile` (L26) et Stage restent hors périmètre, y compris pour l'i18n.

## Conventions

- Go est la source de vérité : ne pas réimplémenter une règle métier côté TS.
- **Next 16 : l'interception vit dans `src/proxy.ts` (export `proxy`)**, pas dans un
  `middleware.ts` racine. Ce dernier est compilé puis **ignoré** en dev quand l'app vit sous
  `src/` — canonicalisation d'hôte, rafraîchissement de session et gardes studio/admin
  tombent alors en silence (mesuré le 2026-12-08). `scripts/lib/next-proxy-convention.test.mjs`
  verrouille la convention (`pnpm test:scripts`).
- **L'espacement d'un contrôle vient du contrat** : `spacing="xs|sm|md|lg"` sur
  `Button`/`Input`/`Textarea` (padding + gouttière de la densité, sans hauteur ni
  typographie). Un écran ne recopie pas `gap-*`/`px-*` depuis `SIZE_CLASSES`.
  Pour un espacement réellement hors échelle, le cas se nomme dans la checklist ;
  `pnpm ui:audit` compte les recopies exactes (`copiedControlSpacing`, plafond 0).
- Toute route protégée passe par `CombinedAuth` + le garde de capacité admin ; ne jamais retirer un `requireCapability`.
- Les migrations sont rejouables from scratch (`goose`), jamais de delta manuel.
- Les guards CI (`guard:seed-script`, `guard:legal-consent`, `ui:audit`, `arch:audit`, coverage gates) ne se contournent pas : on corrige la cause.
- Commentaires et messages en français, style existant.
- Les lots se suivent dans l'ordre de `docs/AUDIT-CHECKLIST.md` ; **le mobile est le dernier**
  (cf. « Ordre des lots » plus haut) et ne se traite que sur demande explicite.
