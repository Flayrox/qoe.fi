# Développement local

## PostgreSQL de test, sans Docker

Les suites Go d'intégration ont besoin d'un PostgreSQL réel avec pgvector. Le
dépôt provisionne lui-même un cluster local éphémère, sur le port **55432**,
sans Docker ni service système :

```bash
pnpm db:local:start   # initdb (si absent) + démarrage + base qoe_test + pgvector
pnpm db:local:status  # vérifie le cluster et affiche le DSN
pnpm db:local:stop    # arrêt propre, idempotent
pnpm db:local:reset   # supprime le cluster de test et le recrée
```

Prérequis : PostgreSQL 16 et pgvector.

- macOS : `brew install postgresql@16 pgvector`
- Debian/Ubuntu : `postgresql-16 postgresql-16-pgvector`

Le script `scripts/db-local.sh` est idempotent : `start` ne fait rien s'il
tourne déjà, `stop` ne fait rien s'il est déjà arrêté. Les données vivent dans
`.dev/postgres-test/` (gitignoré), le journal dans `.dev/postgres-test.log`.
Il faut le relancer après un redémarrage de la machine.

DSN par défaut, utilisé par les tests Go quand `TEST_DATABASE_URL` est absente :

```text
postgresql://qoe@127.0.0.1:55432/qoe_test?sslmode=disable
```

## Exécution des tests Go

```bash
# Suites complètes, PostgreSQL local provisionné par le script
pnpm test:db

# Ou directement, une fois le cluster démarré : aucune variable requise.
cd apps/api && go test -p 1 -count=1 ./...
```

Sur le cluster local, chaque paquet repart d'un schéma public vide (les ids
fixes des fixtures ne collisionnent pas entre deux runs). Avec
`TEST_DATABASE_URL` (CI/base partagée), ce reset reste explicite via
`QOE_TEST_DB_RESET=1`.

Il n'existe **aucune variable de skip** pour les tests DB. Si le cluster est
absent, le harnais échoue avec un message qui demande `pnpm db:local:start` ;
il ne passe jamais silencieusement. `TEST_DATABASE_URL` reste le mode CI ou
base distante, et refuse toute base dont le nom ne finit pas par `_test`.

Le test SMTP de `internal/workers` démarre lui-même `scripts/dev-smtp.mjs`
sur un port libre et un répertoire temporaire : aucune variable ni puits
préalable. `pnpm mail:dev` reste disponible pour le développement manuel.

## CI

La CI fournit `TEST_DATABASE_URL` vers son propre PostgreSQL pgvector. Le
script local n'est pas requis en CI, mais le harnais applique le même contrat :
base `*_test`, migrations goose, sessions UTC, aucun skip implicite.

## E-mails et délivrabilité

Le puits SMTP local reste `pnpm mail:dev` (port 1025) :

```bash
EMAIL_PROVIDER=smtp SMTP_HOST=127.0.0.1 SMTP_PORT=1025 pnpm dev
```

Variables de délivrabilité (`EMAIL_BULK_FROM`, `EMAIL_REPLY_TO`,
`EMAIL_BOUNCE_FROM`, `RESEND_WEBHOOK_SECRET`), enregistrements DNS SPF/DKIM/DMARC,
webhook Resend signé Svix, préchauffage et procédure de vérification : voir
[`docs/EMAIL-DELIVERABILITY.md`](EMAIL-DELIVERABILITY.md).

Exploitation du serveur Stalwart, réputation, préchauffage depuis 0 utilisateur et
checklist de lancement : [`docs/EMAIL-INFRA-PLAYBOOK.md`](EMAIL-INFRA-PLAYBOOK.md).

Simulation des 8 parcours e-mail vers vos propres boîtes de test (puits local par
defaut, Stalwart uniquement avec `EMAIL_SIM_ALLOW_REMOTE=1`) :

```bash
pnpm mail:dev
EMAIL_SIM_TO="moi@exemple.test" pnpm email:sim
```

Le rapport est écrit dans `.mail-sim/report.json` et les messages locaux dans
`.mail-outbox/*.eml`.
