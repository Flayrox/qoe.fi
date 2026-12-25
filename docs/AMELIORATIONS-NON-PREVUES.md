# Améliorations non prévues — web, API et exploitation

_Date : 2026-12-25 · branche : `dev` · ce document liste des axes hors du plan initial, classés par impact. Pour chacun : le coût approximatif et ce que ça évite. Les coûts sont des ordres de grandeur, pas des estimations chiffrées._

## 1. Rendre les alertes réellement actives

**Constat.** Les règles Prometheus existent dans `infra/monitoring/alerts.yml`, mais rien ne les charge : le dépôt n'a pas de Prometheus, et `docs/CTO-PLAN-LANCEMENT.md:130` le confirme (« aucune alerte ne part réellement »). Seule la supervision up/down (Uptime-Kuma) tourne. De plus, la règle `QoeRateLimitRedisFailOpen` (`alerts.yml:73`) cherche `result="fail_open"`, alors que le code émet désormais `degraded` (`middleware/ratelimit.go:254`) : même branchée, elle ne se déclencherait pas. Les 5xx et la latence p99 sont dans les métriques, mais rien n'alerte sur la file asynq, la base ou le disque.

**Ce que ça coûte.** Moyen : déployer Prometheus (ou un service géré), corriger le libellé de la règle, ajouter 3–5 règles (file d'attente, échecs de tâches, espace disque, échec de sauvegarde), brancher un canal de réception (e-mail ou chat).

**Ce que ça évite.** Découvrir une panne par un utilisateur : API en erreur, e-mails et publications programmées bloqués, disque plein, sauvegarde échouée sans que personne ne le sache.

## 2. Sauvegarde hors site et restauration testée sur une copie de production

**Constat.** La restauration locale est prouvée sur 1 000 lignes (`docs/RESTORE-ROLLBACK.md`), et `scripts/deploy-prod.sh` crée un dump avant déploiement. Mais la copie hors site (S3/Backblaze) et le test de restauration sur une copie de la base de production restent « à décider » (`docs/RESTORE-ROLLBACK.md`, section Limites). Un dump sur le même VPS disparaît avec le VPS.

**Ce que ça coûte.** Moyen : un stockage objet, un script de copie chiffrée quotidienne, une procédure de test mensuel chronométrée sur une copie.

**Ce que ça évite.** Perdre les comptes, articles et abonnés sur un incident disque, un rançongiciel ou une erreur de manipulation, et découvrir trop tard que la sauvegarde ne restaure pas.

## 3. Surveiller la file d'attente et les tâches planifiées

**Constat.** Le worker asynq a des délais et des essais bornés par tâche (`apps/api/internal/queue/client.go:54-402`) et un arrêt propre (`cmd/worker/main.go:189`). En revanche, aucune vue ne montre les tâches en échec définitif, les retards ou les boucles bloquées. Plusieurs boucles tournent en tâches de fond dans le worker : publication des articles programmés (`cmd/worker/main.go:138`), provisionnement Umami (`:143`), cycle de vie légal (`:201`), revue des accès (`:221`), rétention des sessions (`:148`). Leurs erreurs partent dans les logs, sans alerte. Deux instances du worker exécuteraient ces boucles en double.

**Ce que ça coûte.** Moyen : exposer les métriques asynq, une alerte sur les tâches mortes et l'âge de la file, une contrainte « une seule instance » ou un verrou PostgreSQL sur les boucles.

**Ce que ça évite.** Des confirmations d'abonnement, newsletters, webhooks ou publications programmées qui ne partent jamais, sans trace visible ailleurs que dans un log.

## 4. Alléger les listes d'articles de l'API créateur

**Constat.** Les requêtes de liste lisent le contenu complet pour fabriquer un extrait de 180 caractères : `COALESCE(a.content,'')` dans `creator/api_content.go:343`, `:621`, et `creator/api_creator_parity.go:552` (programmation). Un article peut faire 500 000 caractères (`api_articles_crud.go:141`). Charger 100 articles de 500 Ko pour un extrait coûte 50 Mo de transfert base et de mémoire par requête.

**Ce que ça coûte.** Petit à moyen : stocker une colonne `excerpt` mise à jour à l'écriture, ou calculer `left(content, 2000)` côté SQL, ou couper le HTML avec une fonction dédiée. Aucun changement de contrat JSON.

**Ce que ça évite.** Des listes lentes et une consommation mémoire qui grandit avec la taille des brouillons, surtout pour les créateurs qui écrivent des articles longs.

## 5. Mettre en cache les statistiques et les agrégats créateur

**Constat.** `GET /v1/creator/stats` relit `Article`, `Subscriber` et `ReadingSession` à chaque appel, dont deux jointures séparées (compteurs puis top 10) sans cache (`creator/api_creator_parity.go:678-820`). `v1/creator/agenda` charge jusqu'à 300 articles et toutes les entrées de la publication (`:125-290`), puis trie en mémoire. Le cache Redis existe déjà dans `internal/cache`, mais n'est pas utilisé par ces routes.

**Ce que ça coûte.** Moyen : cache court (60 à 300 s) par publication et par période, invalidation à l'écriture d'un article, d'un abonné ou d'une entrée d'agenda.

**Ce que ça évite.** Des tableaux de bord lents quand la table `ReadingSession` grossit, et des pics de charge base quand le studio et la page d'accueil sont ouverts en même temps.

## 6. Paginer l'agenda et les entrées, borner les listes non paginées

**Constat.** L'agenda renvoie au plus 300 articles et toutes les entrées sans pagination (`creator/api_creator_parity.go:147`, puis coupe à 400 éléments `:258-260`). La liste des catégories du créateur renvoie tout (`creator/api_content.go:219-256`). Aucun curseur n'indique qu'une partie des données est tronquée.

**Ce que ça coûte.** Petit : paramètres `limit`/`offset` sur l'agenda et les entrées, champ `hasMore` et `total`, ou un curseur chapeauté sur une date.

**Ce que ça évite.** Qu'un créateur avec un vieux catalogue ne voie plus ses éléments anciens sans comprendre pourquoi, et que des clients API reçoivent des réponses qui grossissent sans limite.

## 7. Invalider le cache HTTP des catégories à l'écriture

**Constat.** `GET /v1/creator/categories` répond avec `Cache-Control: public, max-age=300, s-maxage=600, stale-while-revalidate=3600` (`creator/categories.go:73`), mais créer, renommer ou supprimer une catégorie ne purge aucun cache CDN ou partagé. Un client externe ou un navigateur peut donc voir l'ancienne liste jusqu'à 10 minutes.

**Ce que ça coûte.** Petit : réduire le `s-maxage`, ou envoyer une purge au CDN dans les handlers de mutation si le CDN est utilisé.

**Ce que ça évite.** Des catégories disparues ou renommées qui restent visibles sur un front tiers après une modification.

## 8. Compléter les index pour les listes de médias et les stats

**Constat.** La revue des index montre que les principaux sont présents : `Article(publisherId, published, createdAt)`, `Article(status, scheduledAt)`, `ReadingSession(articleId, createdAt)`, `ReadingSession(createdAt)`, `NewsletterIssue(publisherId)`, `AgendaEntry(publisherId, dueAt)`, `Highlight(articleId, isPublic)` (`apps/api/sql/schema/schema.sql:1408-2065`, `00118_agenda.sql`, `00122_newsletter_schedule.sql`). `MediaAsset` n'a qu'un index sur `ownerId` (`schema.sql:1716`), alors que la médiathèque trie par `createdAt DESC, id DESC` et filtre `targetType` (`database/media_assets.sql.go:251-260`).

**Ce que ça coûte.** Petit : une migration avec `CREATE INDEX CONCURRENTLY` sur `MediaAsset("ownerId", "createdAt" DESC, id DESC)` et, si besoin, `("ownerId", "targetType")`.

**Ce que ça évite.** Un tri complet des médias d'un créateur à chaque ouverture de la médiathèque quand sa bibliothèque dépasse quelques milliers d'images.

## 9. Réduire la taille des réponses de contenu

**Constat.** Chaque détail d'article renvoie `contentHtml` et `contentMarkdown` (jusqu'à 500 Ko de HTML pour le second, plus le Markdown calculé à chaque requête par conversion HTML → Markdown, `creator/api_content.go:515` et `creator/markdown.go:19-29`). L'export d'annotations renvoie l'article complet, le document canonique et toutes ses annotations (`creator/api_annotations.go:71-110`). C'est le contrat public, donc à ne changer qu'avec un paramètre `fields` ou un en-tête de compression.

**Ce que ça coûte.** Petit à moyen : compression HTTP (Brotli/gzip) vérifiée au proxy, option `?include=contentHtml` ou `?format=markdown`, cache de la conversion Markdown.

**Ce que ça évite.** Des réponses lentes sur mobile, une bande passante inutile pour les clients qui n'affichent qu'un extrait, et un CPU serveur consommé par la conversion Markdown à chaque appel.

## 10. Soigner le partage social et indexer les pages publiques

**Constat.** Les sitemaps et robots existent côté core (`apps/core/src/app/sitemap/route.ts`, index shardé par milliers d'URL) et côté tenants (`apps/tenants/src/app/sitemap.ts` avec `allowIndexing` respecté), ainsi qu'un flux RSS par tenant (`tenant/[domain]/rss.xml/route.ts`). En revanche, aucune image Open Graph générée n'a été trouvée (`find` sur `opengraph*` vide), et je n'ai pas vérifié chaque page article pour ses balises `openGraph`/`twitter` : la page d'accueil tenant en pose (`tenant/[domain]/page.tsx:43-50`), l'article passe par une fabrique commune à contrôler. Le fil RSS global du core n'a pas été trouvé côté `apps/core`.

**Ce que ça coûte.** Petit : un contrôle des balises article (titre, description, image de couverture, URL canonique), une image Open Graph par défaut, un flux RSS pour le fil core.

**Ce que ça évite.** Des liens partagés sans visuel ni description sur les réseaux, et du trafic de recherche perdu sur les pages d'articles.

## 11. Étendre l'accessibilité au-delà de trois composants

**Constat.** Le garde axe existe (`tests/browser/a11y.spec.ts`) et vérifie WCAG 2.1 A/AA + bonnes pratiques sur trois cas seulement : `article-card`, `dialog`, `tenant-drawer` (`:16`). Aucun test axe de page complète (lecteur, studio, article tenant) n'a été trouvé ; le thème avancé et les contrastes personnalisés ne sont pas couverts par ce garde.

**Ce que ça coûte.** Petit à moyen : ajouter quelques pages complètes et des parcours clavier (menu, dialogue de connexion, éditeur), puis corriger les violations remontées.

**Ce que ça évite.** Une régression de contraste, de focus visible ou de nom accessible sur les écrans principaux, un blocage pour les utilisateurs au clavier ou avec lecteur d'écran.

## 12. Fluidifier l'arrivée d'un nouveau créateur

**Constat.** L'e-mail de bienvenue existe (`apps/api/internal/workers/welcome_email.go`) et l'inscription est en double opt-in. Le parcours « première visite → création de compte → première publication » n'a pas de test automatisé unique ; les étapes sont couvertes séparément (inscription, confirmation, studio). Le message d'erreur de connexion relaie encore celui de Supabase (`apps/core/src/app/login/actions.ts:41`), ce qui peut dérouter (« Email not confirmed ») alors qu'un message neutre et une aide claire feraient mieux.

**Ce que ça coûte.** Moyen : un test de parcours complet (e-mail simulé), un message d'erreur unifié, une page « première publication » ou une checklist dans le studio.

**Ce que ça évite.** Un nouvel arrivant qui abandonne avant sa première publication, ou qui ne comprend pas pourquoi sa connexion ou sa confirmation échoue.

## 13. Homogénéiser le traitement des clés API média sur les médias

**Constat.** Une clé API média (sans utilisateur porteur) peut lister la médiathèque de son créateur via `GET /v1/creator/media` (`agendaActorUserID` retombe sur `CreatedByUserID`, `api_creator_parity.go:877-905`), mais `POST /v1/creator/media` exige `middleware.UserID` et répond 401 (`api_media.go:70-73`). C'est sûr (aucune fuite), mais l'incohérence surprend un client qui utilise la même clé pour lire et envoyer une image.

**Ce que ça coûte.** Petit : décider si une clé média peut uploader (en l'attribuant au créateur de la clé) ou si la lecture doit aussi être refusée aux clés média, puis aligner code, OpenAPI et test.

**Ce que ça évite.** Des intégrations qui échouent à l'upload avec une clé qui lit déjà la même bibliothèque, et un comportement difficile à expliquer dans la documentation.

## 14. Centraliser les tâches de fond du worker en un seul exemplaire

**Constat.** En plus d'asynq, le worker lance plusieurs boucles en goroutines séparées (nettoyage collaboration, cycle de vie média, publication programmée, Umami, rétention des lectures, livraison e-mail, inactivité newsletter, avis légaux, cycle légal, revue des accès). Rien n'empêche deux répliques du worker de les exécuter en même temps (`cmd/worker/main.go:112-225`). Certaines sont idempotentes, d'autres non (envoi d'e-mails, provisionnement).

**Ce que ça coûte.** Moyen : un verrou consultatif PostgreSQL par boucle, ou un mode « une seule réplique exécute les boucles ».

**Ce que ça évite.** Des e-mails ou des publications en double le jour où l'on ajoute une deuxième instance du worker pour la charge.

## 15. Rendre la journalisation des e-mails indépendante de l'initialisation

**Constat.** Les logs Go masquent les e-mails grâce à `logging.InitDefault`, appelé dans `cmd/server/main.go:96` et `cmd/worker/main.go:37`. Plusieurs messages passent encore une adresse brute au `log.Printf` (`creator/api_subscribers.go:69`, `:76`, `home/widgets.go:526`, `newsletters/service.go:688`, `workers/welcome_email.go:121`). Tout binaire ou test qui oublie `InitDefault` affiche l'adresse en clair.

**Ce que ça coûte.** Petit : envelopper l'e-mail par `logging.RedactString` (ou un helper `maskEmail`) dans ces lignes, et ajouter un test qui vérifie la sortie sans `InitDefault`.

**Ce que ça évite.** Une fuite d'adresses dans les logs si un nouvel outil (script, CLI, test) réutilise le worker sans l'initialisation complète.

## Ordre conseillé de traitement

1. **Alertes actives** et **sauvegarde hors site** (risque d'exploitation le plus fort).
2. **Surveillance de la file** et **une seule boucle worker** (fiabilité des e-mails et publications).
3. **Listes d'articles allégées**, **cache des stats** et **index média** (performance mesurable).
4. **Pagination**, **invalidation du cache catégories**, **taille des réponses**.
5. **SEO/partage**, **accessibilité**, **parcours nouvel arrivant**, **clés média**, **logs**.
