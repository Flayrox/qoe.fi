# Parité API créateur / studio web

Inventaire factuel des fonctionnalités créateur du studio web (`apps/studio`)
et de ce que l'API créateur expose aujourd'hui (clé API `qoe_live_*`,
backend Go `apps/api`), au 2026-12-25.

Conventions de l'API créateur :

- **Versionnement** : tout vit sous `/v1`, contrat publié dans
  `docs/openapi/creators-api.yaml` (source de vérité) et répertoire exhaustif
  dans `docs/openapi/API-SURFACE.md`.
- **Authentification** : clé API `qoe_live_*` en `Authorization: Bearer`.
  Une clé est liée à une publication ; elle ne voit que ses articles, sa
  médiathèque, ses abonnés, ses revenus et ses newsletters.
- **Portées (scopes)** : `READ` (contenu, agenda, médias, newsletters),
  `WRITE` (articles, entrées d'agenda, abonnés, médias), `ANALYTICS`
  (statistiques, revenus, clics). Une route hors portée répond `403`.
- **Erreurs** : `400` validation, `401` clé absente/invalide, `403` scope ou
  publication refusée, `404` ressource hors périmètre, `409` conflit métier,
  `429` quota, `503` service indisponible ; corps JSON `{ "error": "…" }`.
- **Pagination** : `limit` (1–100, défaut 20) + `cursor` (offset de la page
  suivante) ; `hasMore` et `nextCursor` dans le corps, `X-Total-Count` sur les
  listes d'articles.
- **Idempotence** : `Idempotency-Key` honorée sur les `POST`/`PATCH` par clé.
- **Limites de débit** : quota global par clé (`APIKeyRateLimit` par minute) ;
  limites dédiées supplémentaires pour l'upload média (30/min) et l'ajout
  d'abonnés (30/min).

## Tableau de parité

| Domaine | Fonctionnalités du studio web | API créateur | Statut | Détail / raison |
| --- | --- | --- | --- | --- |
| Articles et brouillons | Créer un brouillon, le relire, le modifier, le publier ou le dépublier, le supprimer, changer son slug, catégorie, tags, SEO, couverture | `GET/POST /v1/creator/articles`, `GET /v1/creator/articles/{slug}`, `PATCH/DELETE /v1/creator/articles/{id}`, `PATCH /v1/creator/articles/{id}/slug`, `GET /v1/creator/search`, `GET /v1/creator/categories`, `GET /v1/creator/articles/{slug}/annotations` | **Présent** | Brouillons : `status=draft` dans la liste, création sans `published` → `DRAFT`, `publish: false` repasse en brouillon. Le détail rend HTML, Markdown, tags et `hasUnpublishedChanges`. |
| Programmation | Programmer une publication à une date future (`scheduledAt`), la modifier, l'annuler | `POST /v1/creator/articles` avec `scheduledAt`, `PATCH /v1/creator/articles/{id}` (`scheduledAt` ou `""`), `GET /v1/creator/articles?status=scheduled`, **ajouté** : `GET /v1/creator/schedule` | **Présent + ajouté** | `GET /v1/creator/schedule` liste les articles `SCHEDULED` triés par date croissante, avec bornes `from`/`to` (RFC3339) et pagination. |
| Agenda éditorial | Calendrier mois/semaine : articles, pensées, idées, échéances, préférences d'agenda | **Ajouté** : `GET /v1/creator/agenda`, `POST /v1/creator/agenda/entries`, `PATCH/DELETE /v1/creator/agenda/entries/{id}` | **Ajouté** | Lecture (scope `READ`) : articles liés au créateur (brouillon, programmé, publié), idées/échéances et préférences. Écriture (scope `WRITE`) : idées et échéances. Les pensées (`Post`) restent hors API créateur : l'API créateur couvre la publication, pas le réseau social. L'écriture des préférences d'agenda reste hors API : réglage d'interface personnel propre au studio. |
| Médias | Uploader une couverture ou une image de corps, retrouver ses actifs | `POST /v1/creator/media`, **ajouté** : `GET /v1/creator/media` | **Présent + ajouté** | Upload : multipart ou corps brut, 10 Mo, MIME sniffé, dédoublonnage SHA-256, réécriture CDN. La liste paginée ajoutée expose la médiathèque du porteur (`q`, `targetType`). La suppression destructive d'un actif reste hors API : elle peut casser des articles publiés et demande une confirmation studio. |
| Revenus et versements | Voir gains nets, soldes Stripe, prochains versements, remboursements, litiges, gel éventuel, état Connect, commission et formules | **Ajouté** : `GET /v1/creator/revenue` | **Ajouté (lecture)** | Même source de vérité que l'écran Monétisation (`billing.Service.CreatorEarnings`) : `earnings`, `tiers`, `commissionPercent`, `connect`. Scope `ANALYTICS`. |
| Monétisation — écriture | Créer une formule, connecter Stripe Connect, ouvrir le portail de facturation | — | **Volontairement hors API** | Le onboarding Connect et le portail exigent une redirection navigateur et une vérification d'identité humaine ; une clé de publication ne doit pas pouvoir les déclencher. La création de formule reste réservée à la session studio authentifiée. |
| Abonnés | Lister, filtrer/paginer, compter (total/actifs/premium), inscrire (double opt-in), désabonner | `GET /v1/creator/subscribers`, `GET /v1/creator/subscribers/stats`, `POST /v1/creator/subscribers`, `DELETE /v1/creator/subscribers/{idOrEmail}` | **Présent** | L'inscription par clé reste en attente de confirmation (double opt-in), jamais active silencieusement. |
| Newsletters | Lister les numéros et leurs compteurs d'envoi, consulter les clics suivis | **Ajouté** : `GET /v1/creator/newsletters`, `GET /v1/creator/newsletters/stats` | **Ajouté (lecture)** | Liste paginée par publication ; clics agrégés par lien et par message (newsletters et parutions d'articles, sans pixel). Scope `ANALYTICS` pour les clics. |
| Newsletters — écriture | Créer/modifier/supprimer un brouillon, générer un digest, envoyer une campagne | — | **Volontairement hors API** | L'envoi de masse et l'import d'abonnés touchent au consentement et à l'anti-spam ; ils passent par un garde d'autorisation (action sensible, step-up) réservé à la session studio, pas à une clé API. |
| Statistiques | Vues, pages les plus lues, provenance, produits (abonnés, likes, commentaires, surlignages), top articles, audience | `GET /v1/analytics/stats` (Umami, proxy historique), **ajouté** : `GET /v1/creator/stats?period=…` | **Présent + ajouté** | `GET /v1/creator/stats` (scope `ANALYTICS`) agrège comptes d'articles par statut, abonnés, vues réelles (`ReadingSession`), temps de lecture moyen et top 10 articles sur `24h`/`7d`/`30d`/`90d`/`all`. Les métriques avancées du studio (démographie, heatmap horaire, provenance fine, signaux d'intérêt) restent servies par `/v1/analytics/*` côté app interne (`CombinedAuth`) ; elles ne sont pas garanties au contrat clé API. |
| Profil public | Identité, textes, couleurs, thème, SEO, navigation et réseaux sociaux de la publication | `GET /v1/creator/me`, `GET /v1/creator/publisher`, `GET /v1/creator/categories` | **Présent (lecture)** | Lecture complète du branding pour un front headless. L'écriture du profil et du design reste hors API : données de marque, validation et prévisualisation studio ; une clé de publication ne modifie pas le site. |
| Préférences | Agenda (fuseau, début de semaine, vue par défaut), compte (e-mail, langue, sécurité, notifications) | `GET /v1/creator/agenda` expose les préférences d'agenda ; **ajouté** avec l'agenda | **Présent (lecture) / hors API** | Les préférences de compte (e-mail, langue, sécurité, notifications) sont des réglages humains rattachés au compte, pas à la publication : elles restent hors API créateur et passent par la session authentifiée. |
| Collaboration, clés, abonnements, communauté | Inviter des membres, gérer les rôles, créer/révoquer des clés, gérer les notifications, modérer la communauté, répondre aux commentaires | Routes studio JWT (`/v1/media/*`, `/v1/settings/api-keys`, `/v1/notifications`, etc.) | **Volontairement hors API créateur** | Administration de l'espace de travail et interactions humaines : elles exigent RBAC publication et session utilisateur, pas une clé de publication. Les webhooks sortants gardent leur contrat dédié (`/v1/webhooks`). |
| Outils éditoriaux avancés | Import, traduction, livres/EPUB, Stage (design canvas) | — | **Volontairement hors API** | Outillage interne du studio (IA, conversion, éditeur visuel en pause) sans cas d'usage externe stable ; pas de garantie de contrat public. |

## Ce qui a été ajouté au contrat

Opérations ajoutées dans `docs/openapi/creators-api.yaml` (toutes servies par
clé API, scope indiqué) :

| Méthode | Chemin | Scope | Usage |
| --- | --- | --- | --- |
| `GET` | `/v1/creator/agenda` | `READ` | Agenda : articles liés, idées, échéances, préférences |
| `POST` | `/v1/creator/agenda/entries` | `WRITE` | Créer une idée ou une échéance |
| `PATCH` | `/v1/creator/agenda/entries/{id}` | `WRITE` | Modifier une idée ou une échéance |
| `DELETE` | `/v1/creator/agenda/entries/{id}` | `WRITE` | Supprimer une idée ou une échéance |
| `GET` | `/v1/creator/schedule` | `READ` | Articles programmés (bornes `from`/`to`) |
| `GET` | `/v1/creator/stats` | `ANALYTICS` | Comptes, abonnés, vues, top articles |
| `GET` | `/v1/creator/revenue` | `ANALYTICS` | Gains, versements, litiges, Connect, formules |
| `GET` | `/v1/creator/media` | `READ` | Médiathèque paginée du porteur |
| `GET` | `/v1/creator/newsletters` | `READ` | Numéros de newsletter et compteurs |
| `GET` | `/v1/creator/newsletters/stats` | `ANALYTICS` | Clics suivis des e-mails |

## Utilisation côté créateur

```bash
# 1. Vérifier la clé et ses scopes
curl -H "Authorization: Bearer qoe_live_…" https://api.qoe.fi/v1/creator/me

# 2. Créer un brouillon, puis le programmer
curl -X POST https://api.qoe.fi/v1/creator/articles \
  -H "Authorization: Bearer qoe_live_…" \
  -H "Content-Type: application/json" \
  -d '{"title":"Mon article","content":"<p>Texte</p>","contentFormat":"html"}'

curl -X PATCH https://api.qoe.fi/v1/creator/articles/ARTICLE_ID \
  -H "Authorization: Bearer qoe_live_…" \
  -H "Content-Type: application/json" \
  -d '{"scheduledAt":"2027-01-10T08:00:00Z"}'

# 3. Consulter la programmation, les stats et les revenus
curl -H "Authorization: Bearer qoe_live_…" \
  "https://api.qoe.fi/v1/creator/schedule?from=2027-01-01T00:00:00Z"
curl -H "Authorization: Bearer qoe_live_…" \
  "https://api.qoe.fi/v1/creator/stats?period=30d"
curl -H "Authorization: Bearer qoe_live_…" \
  "https://api.qoe.fi/v1/creator/revenue"
```

Une clé limitée à `READ` peut lire articles, agenda, médiathèque et
newsletters ; `WRITE` ajoute la création/modification et les entrées d'agenda ;
`ANALYTICS` ajoute statistiques, revenus et clics.
