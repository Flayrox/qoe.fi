# Décisions produit ouvertes

> Statut : **ouvertes**. Ce document est la source de vérité pour les arbitrages
> qui ne peuvent pas être tranchés par le code seul. Tant qu'une entrée n'est
> pas marquée « tranchée » avec sa date et son commit, elle reste ouverte.
>
> Règle : une correction qui change un contrat public (route, statut, forme de
> réponse) ne se fait pas dans un lot technique. Elle passe par une décision
> produit écrite ici, puis par une version d'API ou une migration de clients.

## Comment clore une entrée

1. Choisir une option ci-dessous (ou en proposer une).
2. Écrire la date, la décision et le numéro de version/route retenu.
3. Ajouter le test de contrat qui prouve le nouveau comportement.
4. Mettre à jour la spec OpenAPI et les clients générés dans le même lot.
5. Passer l'entrée en « tranchée » et retirer le TODO associé.

## R212 — Suppression d'une catégorie parente

**Constat.** La FK `Category_parentId` est `ON DELETE SET NULL`. Supprimer une
catégorie mère **re-racine silencieusement** ses sous-catégories : elles
deviennent de premier niveau, sans erreur ni destination explicite.

**Impact contrat.** `DELETE /v1/categories/{id}` réussit alors qu'il détruit une
partie de l'arborescence. Un client ne peut ni prévoir ni annuler l'effet ; les
écrans d'édition et les exports voient une hiérarchie différente après coup.

**Options.**

1. Refuser avec `409` tant qu'une sous-catégorie existe, et exiger un
   `parentId` de destination pour la déplacer. Recommandé : explicite, réversible.
2. `CASCADE` : supprimer le sous-arbre. Simple mais destructif ; à réserver à une
   action « supprimer définitivement » distincte.
3. Conserver le re-racinement et le documenter dans le contrat. Le moins
   coûteux, mais le plus surprenant.

**Décision requise.** Option 1 ou 3 ; impact sur le SDK et l'UI d'édition.

## R213 — Lecture des catégories hors périmètre

**Constat.** `GET /v1/categories?publisherId=` sert la table des matières de
n'importe quelle publication à tout créateur authentifié : aucun
`authorizeCategories` n'est appliqué.

**Impact contrat.** Si les catégories sont publiques, l'endpoint devrait être
documenté comme tel (et éventuellement accessible sans session, avec rate
limit). Si elles sont privées, c'est une fuite inter-publications.

**Options.**

1. Documenter « lecture publique » et le prouver par un test non authentifié.
   Recommandé si les catégories font partie du site public.
2. Restreindre aux publications dont l'appelant est membre, avec `403` sinon.
3. Scinder : `GET /public/.../categories` sans auth et `GET /v1/categories`
   réservé aux membres.

**Décision requise.** Statut public/privé de la table des matières ; impact sur
`apps/tenants`, `apps/core` et le cache CDN.

## R214 — Curseur illisible

**Constat.** `parseLimitCursor`/`parseCursor` ramènent `cursor=abc` (ou négatif)
à `0` sans le dire. Le client qui pagine reçoit `200` avec la première page et
peut boucler en croyant avoir tout lu.

**Impact contrat.** Pagination silencieusement fausse ; le SDK ne peut pas
distinguer « début » de « paramètre invalide ». Un `400` est un changement
cassant pour les clients qui envoient déjà des valeurs non numériques.

**Options.**

1. `400` sur curseur non entier/négatif, tout en gardant l'absence de curseur
   comme première page. Recommandé ; à coordonner avec le SDK et les apps.
2. Garder `0` mais renvoyer un en-tête/métadonnée `ignoredCursor=true`.
3. Introduire un curseur opaque signé (meilleur contrat long terme, migration
   plus lourde).

**Décision requise.** Option et version de déploiement ; le lot `posts` a déjà
corrigé un cas voisin (`TestPosts_InvalidCursorRejected`), pas le helper global.

## R215 — Repli silencieux des slugs d'auteur

**Constat.** `effectiveSlug`/`withEffectiveSlugs` retombent sur le slug
principal quand la requête échoue. L'affichage reste correct, mais une variante
personnelle peut être perdue pendant une panne, sans trace visible côté client.

**Impact contrat.** URL canonique/SEO potentiellement différente selon l'état de
la base ; un `500` serait plus honnête mais casse le rendu pendant une panne
partielle. Le front doit être prêt à recevoir l'erreur.

**Options.**

1. Propager l'erreur (`500`) et laisser le front afficher son état dégradé.
   Recommandé à terme ; nécessite un fallback UI explicite.
2. Garder le repli mais exposer `degraded=true` + métrique/alerte.
3. Mettre en cache le dernier slug résolu et servir ce cache en panne.

**Décision requise.** Niveau de disponibilité accepté pendant une panne
`ArticleSlug`, et contrat de l'état dégradé.

## Chemins ambigus Redocly

Redocly signale **8 avertissements `no-ambiguous-paths`** : 3 dans
`docs/openapi/app-api.yaml`, 5 dans `docs/openapi/creators-api.yaml`. Ils ne
sont pas des erreurs de syntaxe : deux routes peuvent se résoudre différemment
selon le routeur, la passerelle ou le générateur de client, car un segment
littéral (`comments`, `by-id`) occupe la place d'un paramètre `{id}`.

| Spec     | Paire de chemins                                                     | Risque                                                                   |
| -------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| app      | `/v1/articles/{id}/similar` ↔ `/v1/articles/comments/{commentId}`    | `comments` peut être lu comme un `{id}` par un client/gateway.           |
| app      | `/v1/articles/comments/{commentId}` ↔ `/v1/articles/{id}/highlights` | Même collision littéral/paramètre sur le 2e segment.                     |
| app      | `/v1/highlights/{id}/upvote` ↔ `/v1/highlights/comments/{commentId}` | `comments` face à `{id}` ; routage dépendant de l'ordre des règles.      |
| creators | `/v1/articles/{id}/publish` ↔ `/v1/articles/by-id/{id}`              | `by-id` face à `{id}` ; un client peut envoyer l'id au mauvais endpoint. |
| creators | `/v1/articles/by-id/{id}` ↔ `/v1/articles/{id}/review`               | Même collision ; les deux routes sont authentifiées créateur.            |
| creators | `/v1/articles/by-id/{id}` ↔ `/v1/articles/{id}/similar`              | Même collision ; la lecture publique et l'action créateur se croisent.   |
| creators | `/v1/articles/by-id/{id}` ↔ `/v1/articles/{id}/comments`             | Même collision sur le 2e segment.                                        |
| creators | `/v1/articles/{id}/publish` ↔ `/v1/articles/comments/{commentId}`    | `comments` face à `{id}` ; deux ressources distinctes.                   |

**Impact contrat.** Les routeurs Go (chi) privilégient le segment statique, mais
ce n'est pas garanti par la spec ni par tous les consommateurs (générateurs,
API gateways, caches, SDK mobile). Un changement de route est **cassant** pour
les clients actuels : il exige une nouvelle version ou une période de double
route.

**Options.**

1. Déplacer les commentaires sous une ressource dédiée :
   `/v1/comments/{commentId}` (et `/v1/comments/{commentId}/...`). Recommandé
   pour supprimer la collision à la racine ; cassant, à faire en `/v2` ou avec
   alias temporaire.
2. Namespacer les routes créateur sous `/v1/creator/articles/{id}/...` et garder
   `/v1/articles/by-id/{id}` comme seule route de lecture par identifiant.
   Recommandé si le produit accepte une version créateur dédiée.
3. Conserver les routes et documenter la priorité du routeur, avec des tests de
   contrat pour chaque paire. Les avertissements Redocly resteront : à accepter
   explicitement, pas à masquer.
4. Introduire des identifiants préfixés (`art_`, `cmt_`) pour rendre les
   collisions impossibles à l'exécution. Migration de données plus lourde.

**Décision requise.** Version d'API cible, politique d'alias, date de retrait
des anciennes routes. Aucun renommage ne doit être fait sans cette décision.

## Traçabilité

- Specs : `docs/openapi/app-api.yaml`, `docs/openapi/creators-api.yaml`.
- Gardes OpenAPI : `apps/api/cmd/server/api_surface_test.go` (`TestOpenAPI_PathTemplates`).
- Audit : `docs/AUDIT-CHECKLIST.md` (R212–R215, avertissements Redocly).
- Roadmap : `docs/PRODUCT-ROADMAP.md`.
