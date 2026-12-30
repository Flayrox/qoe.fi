# Répertoire de la surface API

> **Fichier généré.** Le routeur Go fait foi ; ce répertoire le classe route par route.
> Régénérer après tout ajout ou retrait de route :
> `cd apps/api && go test ./cmd/server -run TestAPISurfaceInventory -update-api-surface`.
> Le test échoue si le fichier diverge du routeur.

Deux contrats OpenAPI décrivent une partie de cette surface : `app-api.yaml` (API App, consommée par nos apps) et `creators-api.yaml` (API Créateurs, contrat public destiné aux tiers). Ce répertoire est exhaustif : il contient toutes les opérations servies, y compris celles qu'aucun contrat ne couvre encore.

## Comment lire les classes

| Classe | Public visé | Accès |
| --- | --- | --- |
| **API publique ouverte** | Tout venant : lecture de contenu, recherche, profils, pages légales, OAuth, newsletters, suivi anonyme. | Anonyme par défaut ; JWT optionnel et Bearer OAuth sur les endpoints qui l'exigent. |
| **API publique — API Créateurs** | Médias et créateurs tiers : publication, catégories, analytics, webhooks, clés API (contrat publié et surface par clé). | Clé API `qoe_live_*` ; JWT accepté sur le contrat publié. |
| **API interne — première partie** | Apps qoe.fi (web, mobile, Studio, Tenants) via le SDK et les Server Actions. | JWT Supabase (clé API acceptée par `CombinedAuth`, hors contrat). |
| **Exploitation — console d'administration** | Staff qoe.fi : capacités `adminauthz`, revue et actes lourds. | JWT superadmin + capacité, step-up sur les actes sensibles. |
| **Outillage interne — devtools** | Développement local et exploitation : seeds, simulations, diagnostics. | JWT superadmin, ou `x-qoe-internal-secret` quand `DEVTOOLS_DEV_ONLY` est actif. |
| **Infrastructure — sondes, événements, webhooks entrants** | Orchestrateur, métriques, workers internes et fournisseurs (Stripe, Supabase). | Variable : anonyme (sondes), secret interne, ou signature du fournisseur. |

Une route du contrat créateurs reste classée « publique » quand elle est aussi ouverte aux visiteurs anonymes : la colonne **Contrat** dit si elle est publiée dans une spec, la classe dit à qui elle s'adresse.

## Chiffres

| Classe | Opérations | Chemins | Documentées | Hors contrat |
| --- | ---: | ---: | ---: | ---: |
| API publique ouverte | 80 | 73 | 27 | 53 |
| API publique — API Créateurs | 58 | 47 | 58 | 0 |
| API interne — première partie | 255 | 217 | 109 | 146 |
| Exploitation — console d'administration | 178 | 148 | 0 | 178 |
| Outillage interne — devtools | 13 | 13 | 0 | 13 |
| Infrastructure — sondes, événements, webhooks entrants | 12 | 12 | 6 | 6 |
| **Total** | **596** | — | **200** | **396** |

## API publique ouverte (80 opérations)

| Méthode | Chemin | Accès | Contrat |
| --- | --- | --- | --- |
| `GET` | `/.well-known/jwks.json` | anonyme (JWT optionnel) | app |
| `GET` | `/.well-known/openid-configuration` | anonyme (JWT optionnel) | app |
| `GET` | `/search/articles` | anonyme (JWT optionnel) | app |
| `GET` | `/search/articles/categories` | anonyme (JWT optionnel) | app |
| `GET` | `/search/semantic` | anonyme (JWT optionnel) | app |
| `GET` | `/search/thoughts` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/articles/short/{code}` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/articles/{slug}` | anonyme (JWT optionnel) | app + créateurs |
| `GET` | `/v1/articles/{id}/comments` | anonyme (JWT optionnel) | app + créateurs |
| `GET` | `/v1/articles/{id}/document` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/articles/{id}/highlights` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/articles/{id}/similar` | anonyme (JWT optionnel) | app + créateurs |
| `GET` | `/v1/auth/registration-status` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/billing/tiers` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/discover` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/email/click/{token}` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/features/unsubscribe` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/feed/articles` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/feed/personalized` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/feed/trending` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/flags` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/announcement` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/config` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/feed` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/onboarding` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/promos` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/semantic-trends` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/suggested-creators` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/home/trends` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/legal` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/legal/{slug}` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/legal/{slug}/versions` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/newsletters/confirm` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/newsletters/keep` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/newsletters/unsubscribe` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/oauth/userinfo` | Bearer OAuth (`openid`) | app |
| `GET` | `/v1/placements` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/posts/{id}` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/posts/{id}/can-reply` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/posts/{id}/likes` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/posts/{id}/quotes` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/posts/{id}/replies` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/posts/{id}/reposts` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/posts/{id}/thread` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/publications/{slugOrId}/profile` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/publishers/by-domain/{domain}` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/publishers/by-domain/{domain}/article/{slug}` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/publishers/by-domain/{domain}/recommendations` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/publishers/{slugOrId}/profile` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/security/challenge` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/seo/sitemap-articles` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/seo/sitemap-thoughts` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/settings/subdomain/check` | anonyme (JWT optionnel) | app + créateurs |
| `GET` | `/v1/support/articles` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/users/search` | anonyme (JWT optionnel) | — |
| `GET` | `/v1/users/{username}` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/users/{username}/articles` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/users/{username}/followers` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/users/{username}/following` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/users/{username}/posts` | anonyme (JWT optionnel) | app |
| `GET` | `/v1/users/{username}/replies` | anonyme (JWT optionnel) | — |
| `OPTIONS` | `/v1/publications/{slugOrId}/subscribe` | anonyme (JWT optionnel) | — |
| `OPTIONS` | `/v1/publishers/{slugOrId}/subscribe` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/features/unsubscribe` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/feed/hydrate` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/home/subscribe` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/legal/cookie-consent` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/newsletters/confirm` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/newsletters/keep` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/newsletters/unsubscribe` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/oauth/introspect` | authentification client OAuth | app |
| `POST` | `/v1/oauth/revoke` | authentification client OAuth | app |
| `POST` | `/v1/oauth/token` | client OAuth (PKCE) | app |
| `POST` | `/v1/oauth/userinfo` | Bearer OAuth (`openid`) | app |
| `POST` | `/v1/placements/{id}/dismiss` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/publications/{slugOrId}/subscribe` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/publishers/{slugOrId}/subscribe` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/support/public/tickets` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/tracking/feed-impression` | anonyme (JWT optionnel) | — |
| `POST` | `/v1/tracking/reading-session` | anonyme (JWT optionnel) | — |

## API publique — API Créateurs (58 opérations)

| Méthode | Chemin | Accès | Contrat |
| --- | --- | --- | --- |
| `DELETE` | `/v1/articles/comments/{commentId}` | JWT ou clé API | app + créateurs |
| `DELETE` | `/v1/articles/{id}` | JWT ou clé API | créateurs |
| `DELETE` | `/v1/categories/{id}` | JWT ou clé API | créateurs |
| `DELETE` | `/v1/creator/agenda/entries/{id}` | clé API `qoe_live_*` | créateurs |
| `DELETE` | `/v1/creator/articles/{id}` | clé API `qoe_live_*` | créateurs |
| `DELETE` | `/v1/creator/subscribers/{idOrEmail}` | clé API `qoe_live_*` | créateurs |
| `DELETE` | `/v1/webhooks/{id}` | JWT ou clé API | créateurs |
| `GET` | `/v1/analytics/audience` | JWT ou clé API | app + créateurs |
| `GET` | `/v1/analytics/financial` | JWT ou clé API | app + créateurs |
| `GET` | `/v1/analytics/stats` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/analytics/top-content` | JWT ou clé API | app + créateurs |
| `GET` | `/v1/articles` | JWT ou clé API | créateurs |
| `GET` | `/v1/articles/by-id/{id}` | JWT ou clé API | créateurs |
| `GET` | `/v1/articles/capabilities` | JWT ou clé API | créateurs |
| `GET` | `/v1/categories` | JWT ou clé API | créateurs |
| `GET` | `/v1/creator/agenda` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/articles` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/articles/{slug}` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/articles/{slug}/annotations` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/categories` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/highlights` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/highlights/{id}/comments` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/me` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/media` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/newsletters` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/newsletters/stats` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/publisher` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/revenue` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/schedule` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/search` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/stats` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/subscribers` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/creator/subscribers/stats` | clé API `qoe_live_*` | créateurs |
| `GET` | `/v1/features/signals/state` | JWT ou clé API | app + créateurs |
| `GET` | `/v1/features/signals/summary` | JWT ou clé API | app + créateurs |
| `GET` | `/v1/webhooks` | JWT ou clé API | créateurs |
| `GET` | `/v1/webhooks/{id}/deliveries` | JWT ou clé API | créateurs |
| `PATCH` | `/v1/articles/bulk` | JWT ou clé API | créateurs |
| `PATCH` | `/v1/articles/{id}` | JWT ou clé API | créateurs |
| `PATCH` | `/v1/categories/{id}` | JWT ou clé API | créateurs |
| `PATCH` | `/v1/creator/agenda/entries/{id}` | clé API `qoe_live_*` | créateurs |
| `PATCH` | `/v1/creator/articles/{id}` | clé API `qoe_live_*` | créateurs |
| `PATCH` | `/v1/creator/articles/{id}/slug` | clé API `qoe_live_*` | créateurs |
| `POST` | `/v1/articles` | JWT ou clé API | créateurs |
| `POST` | `/v1/articles/{id}/comments` | JWT ou clé API | app + créateurs |
| `POST` | `/v1/articles/{id}/publish` | JWT ou clé API | créateurs |
| `POST` | `/v1/articles/{id}/review` | JWT ou clé API | créateurs |
| `POST` | `/v1/articles/{id}/unpublish` | JWT ou clé API | créateurs |
| `POST` | `/v1/categories` | JWT ou clé API | créateurs |
| `POST` | `/v1/creator/agenda/entries` | clé API `qoe_live_*` | créateurs |
| `POST` | `/v1/creator/articles` | clé API `qoe_live_*` | créateurs |
| `POST` | `/v1/creator/media` | clé API `qoe_live_*` | créateurs |
| `POST` | `/v1/creator/subscribers` | clé API `qoe_live_*` | créateurs |
| `POST` | `/v1/features/signals` | JWT ou clé API | app + créateurs |
| `POST` | `/v1/settings/api-keys` | JWT ou clé API | app + créateurs |
| `POST` | `/v1/webhooks` | JWT ou clé API | créateurs |
| `POST` | `/v1/webhooks/{id}/test` | JWT ou clé API | créateurs |
| `POST` | `/v1/webhooks/{id}/toggle` | JWT ou clé API | créateurs |

## API interne — première partie (255 opérations)

| Méthode | Chemin | Accès | Contrat |
| --- | --- | --- | --- |
| `DELETE` | `/v1/agenda/entries/{id}` | JWT ou clé API | — |
| `DELETE` | `/v1/articles/comments/{commentId}/hide` | JWT ou clé API | — |
| `DELETE` | `/v1/collaborations/{articleId}/contributors/{contributorId}` | JWT ou clé API | — |
| `DELETE` | `/v1/creator/recommendations/{recommendedId}` | JWT ou clé API | — |
| `DELETE` | `/v1/highlights/comments/{commentId}` | JWT ou clé API | app |
| `DELETE` | `/v1/highlights/{id}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/account-deletion-request` | JWT ou clé API | app |
| `DELETE` | `/v1/me/ebooks/{id}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/ebooks/{id}/notes/{noteId}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/followers/{userId}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/listen-later/{articleId}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/mfa/totp/{factorId}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/push-tokens` | JWT ou clé API | app |
| `DELETE` | `/v1/me/sessions/{id}` | JWT ou clé API | app |
| `DELETE` | `/v1/me/subscriptions/{id}` | JWT ou clé API | app |
| `DELETE` | `/v1/media-assets/{id}` | JWT ou clé API | — |
| `DELETE` | `/v1/media/{id}/api-keys/{keyId}` | JWT ou clé API | — |
| `DELETE` | `/v1/media/{id}/members/{userId}` | JWT ou clé API | — |
| `DELETE` | `/v1/newsletters/{id}` | JWT ou clé API | — |
| `DELETE` | `/v1/newsletters/{id}/schedule` | JWT ou clé API | — |
| `DELETE` | `/v1/oauth/clients/{id}` | JWT ou clé API | app |
| `DELETE` | `/v1/posts/{id}` | JWT ou clé API | app |
| `DELETE` | `/v1/settings/api-keys/{id}` | JWT ou clé API | app |
| `GET` | `/v1/agenda` | JWT ou clé API | — |
| `GET` | `/v1/agenda/preferences` | JWT ou clé API | — |
| `GET` | `/v1/ai/usage` | JWT ou clé API | — |
| `GET` | `/v1/analytics/audience/insights` | JWT ou clé API | — |
| `GET` | `/v1/analytics/audience/subscribers` | JWT ou clé API | — |
| `GET` | `/v1/analytics/creator` | JWT ou clé API | — |
| `GET` | `/v1/analytics/dashboard` | JWT ou clé API | — |
| `GET` | `/v1/analytics/product-metrics` | JWT ou clé API | — |
| `GET` | `/v1/analytics/provenance` | JWT ou clé API | — |
| `GET` | `/v1/analytics/reading-sessions` | JWT ou clé API | — |
| `GET` | `/v1/analytics/umami/hours` | JWT ou clé API | — |
| `GET` | `/v1/analytics/umami/returning` | JWT ou clé API | — |
| `GET` | `/v1/appeals` | JWT ou clé API | — |
| `GET` | `/v1/appeals/{id}` | JWT ou clé API | — |
| `GET` | `/v1/articles/health` | JWT ou clé API | — |
| `GET` | `/v1/articles/{id}/events` | JWT ou clé API | — |
| `GET` | `/v1/articles/{id}/offline-pack` | JWT ou clé API | — |
| `GET` | `/v1/articles/{id}/review-feedback` | JWT ou clé API | — |
| `GET` | `/v1/articles/{id}/snapshots` | JWT ou clé API | — |
| `GET` | `/v1/billing/connect/status` | JWT ou clé API | — |
| `GET` | `/v1/billing/creator/earnings` | JWT ou clé API | — |
| `GET` | `/v1/bookmarks` | JWT ou clé API | app |
| `GET` | `/v1/collaborations/` | JWT ou clé API | — |
| `GET` | `/v1/collaborations/links/article/{articleId}` | JWT ou clé API | — |
| `GET` | `/v1/collaborations/links/{token}` | JWT ou clé API | — |
| `GET` | `/v1/conversations/` | JWT ou clé API | — |
| `GET` | `/v1/conversations/unread-count` | JWT ou clé API | — |
| `GET` | `/v1/conversations/{id}/` | JWT ou clé API | — |
| `GET` | `/v1/conversations/{id}/messages` | JWT ou clé API | — |
| `GET` | `/v1/creator/export` | JWT ou clé API | — |
| `GET` | `/v1/creator/recommendations` | JWT ou clé API | — |
| `GET` | `/v1/features/catalog` | JWT ou clé API | — |
| `GET` | `/v1/feed/` | JWT ou clé API | app |
| `GET` | `/v1/feed/eligibility` | JWT ou clé API | — |
| `GET` | `/v1/highlights/{id}/comments` | JWT ou clé API | app |
| `GET` | `/v1/import/subscribers` | JWT ou clé API | — |
| `GET` | `/v1/import/subscribers/{id}` | JWT ou clé API | — |
| `GET` | `/v1/me` | JWT ou clé API | app |
| `GET` | `/v1/me/account-deletion-request` | JWT ou clé API | app |
| `GET` | `/v1/me/billing` | JWT ou clé API | app |
| `GET` | `/v1/me/blocked-users` | JWT ou clé API | app |
| `GET` | `/v1/me/data-export` | JWT ou clé API | app |
| `GET` | `/v1/me/ebook-notes` | JWT ou clé API | app |
| `GET` | `/v1/me/ebooks` | JWT ou clé API | app |
| `GET` | `/v1/me/ebooks/{id}` | JWT ou clé API | app |
| `GET` | `/v1/me/ebooks/{id}/cover` | JWT ou clé API | app |
| `GET` | `/v1/me/ebooks/{id}/notes` | JWT ou clé API | app |
| `GET` | `/v1/me/ebooks/{id}/offline-pack` | JWT ou clé API | app |
| `GET` | `/v1/me/entitlements` | JWT ou clé API | app |
| `GET` | `/v1/me/follow-requests` | JWT ou clé API | app |
| `GET` | `/v1/me/highlights` | JWT ou clé API | app |
| `GET` | `/v1/me/highlights/count` | JWT ou clé API | app |
| `GET` | `/v1/me/identity` | JWT ou clé API | app |
| `GET` | `/v1/me/legal-acceptances` | JWT ou clé API | app |
| `GET` | `/v1/me/legal-pending` | JWT ou clé API | app |
| `GET` | `/v1/me/listen-later` | JWT ou clé API | app |
| `GET` | `/v1/me/media/{mediaId}` | JWT ou clé API | app |
| `GET` | `/v1/me/mfa` | JWT ou clé API | app |
| `GET` | `/v1/me/muted-users` | JWT ou clé API | app |
| `GET` | `/v1/me/muted-words` | JWT ou clé API | app |
| `GET` | `/v1/me/publisher` | JWT ou clé API | app |
| `GET` | `/v1/me/reading-history` | JWT ou clé API | app |
| `GET` | `/v1/me/reading-languages` | JWT ou clé API | app |
| `GET` | `/v1/me/security-events` | JWT ou clé API | app |
| `GET` | `/v1/me/sessions` | JWT ou clé API | app |
| `GET` | `/v1/me/subscriptions` | JWT ou clé API | app |
| `GET` | `/v1/me/subscriptions/status` | JWT ou clé API | app |
| `GET` | `/v1/media/` | JWT ou clé API | — |
| `GET` | `/v1/media-assets` | JWT ou clé API | — |
| `GET` | `/v1/media/by-publication/{publisherId}` | JWT ou clé API | — |
| `GET` | `/v1/media/invites/link/{token}` | JWT ou clé API | — |
| `GET` | `/v1/media/invites/pending` | JWT ou clé API | — |
| `GET` | `/v1/media/workspaces` | JWT ou clé API | — |
| `GET` | `/v1/media/{id}` | JWT ou clé API | — |
| `GET` | `/v1/media/{id}/api-keys` | JWT ou clé API | — |
| `GET` | `/v1/media/{id}/audit` | JWT ou clé API | — |
| `GET` | `/v1/media/{id}/links` | JWT ou clé API | — |
| `GET` | `/v1/newsletters` | JWT ou clé API | — |
| `GET` | `/v1/newsletters/articles` | JWT ou clé API | — |
| `GET` | `/v1/newsletters/sender` | JWT ou clé API | — |
| `GET` | `/v1/newsletters/stats` | JWT ou clé API | — |
| `GET` | `/v1/notifications/` | JWT ou clé API | app |
| `GET` | `/v1/notifications/preferences` | JWT ou clé API | app |
| `GET` | `/v1/notifications/unread-count` | JWT ou clé API | app |
| `GET` | `/v1/oauth/authorize` | JWT ou clé API | app |
| `GET` | `/v1/oauth/clients` | JWT ou clé API | app |
| `GET` | `/v1/posts/drafts` | JWT ou clé API | — |
| `GET` | `/v1/settings/api-keys` | JWT ou clé API | — |
| `GET` | `/v1/settings/consent` | JWT ou clé API | — |
| `GET` | `/v1/settings/email` | JWT ou clé API | — |
| `GET` | `/v1/settings/preferences` | JWT ou clé API | — |
| `GET` | `/v1/settings/publisher` | JWT ou clé API | — |
| `GET` | `/v1/settings/site-layout` | JWT ou clé API | — |
| `GET` | `/v1/settings/site-layout/versions` | JWT ou clé API | — |
| `GET` | `/v1/support/tickets` | JWT ou clé API | — |
| `GET` | `/v1/support/tickets/{id}` | JWT ou clé API | — |
| `GET` | `/v1/users/me` | JWT ou clé API | app |
| `GET` | `/v1/workspaces/active` | JWT ou clé API | — |
| `PATCH` | `/v1/agenda/entries/{id}` | JWT ou clé API | — |
| `PATCH` | `/v1/agenda/preferences` | JWT ou clé API | — |
| `PATCH` | `/v1/articles/{id}/download` | JWT ou clé API | — |
| `PATCH` | `/v1/highlights/{id}` | JWT ou clé API | — |
| `PATCH` | `/v1/me/ebooks/{id}/notes/{noteId}` | JWT ou clé API | app |
| `PATCH` | `/v1/me/ebooks/{id}/progress` | JWT ou clé API | app |
| `PATCH` | `/v1/me/profile` | JWT ou clé API | app |
| `PATCH` | `/v1/me/subscriptions/{id}` | JWT ou clé API | app |
| `PATCH` | `/v1/media/by-publication/{publisherId}/settings` | JWT ou clé API | — |
| `PATCH` | `/v1/media/{id}/api-keys/{keyId}` | JWT ou clé API | — |
| `PATCH` | `/v1/media/{id}/members/{userId}` | JWT ou clé API | — |
| `PATCH` | `/v1/media/{id}/members/{userId}/permissions` | JWT ou clé API | — |
| `PATCH` | `/v1/media/{id}/settings` | JWT ou clé API | — |
| `PATCH` | `/v1/newsletters/{id}` | JWT ou clé API | — |
| `PATCH` | `/v1/notifications/preferences` | JWT ou clé API | app |
| `PATCH` | `/v1/settings/consent` | JWT ou clé API | — |
| `PATCH` | `/v1/settings/email` | JWT ou clé API | — |
| `PATCH` | `/v1/settings/preferences` | JWT ou clé API | — |
| `PATCH` | `/v1/settings/profile` | JWT ou clé API | app |
| `PATCH` | `/v1/settings/publisher` | JWT ou clé API | — |
| `PATCH` | `/v1/settings/publisher/download-default` | JWT ou clé API | — |
| `PATCH` | `/v1/settings/site-layout` | JWT ou clé API | — |
| `POST` | `/v1/agenda/entries` | JWT ou clé API | — |
| `POST` | `/v1/ai/editor` | JWT ou clé API | — |
| `POST` | `/v1/ai/explain` | JWT ou clé API | — |
| `POST` | `/v1/ai/summarize` | JWT ou clé API | — |
| `POST` | `/v1/ai/translate` | JWT ou clé API | — |
| `POST` | `/v1/appeals` | JWT ou clé API | — |
| `POST` | `/v1/appeals/{id}/messages` | JWT ou clé API | — |
| `POST` | `/v1/articles/comments/{commentId}/hide` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/discard-draft` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/fork-personal` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/highlights` | JWT ou clé API | app |
| `POST` | `/v1/articles/{id}/schedule` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/send-email` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/snapshots/{snapshotId}/restore` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/submit-revision` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/test-email` | JWT ou clé API | — |
| `POST` | `/v1/articles/{id}/transfer` | JWT ou clé API | — |
| `POST` | `/v1/billing/checkout` | JWT ou clé API | — |
| `POST` | `/v1/billing/connect` | JWT ou clé API | — |
| `POST` | `/v1/billing/portal` | JWT ou clé API | — |
| `POST` | `/v1/billing/tiers` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/invite` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/invite-by-username` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/links` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/links/{token}/join` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/links/{linkId}/revoke` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/{requestId}/respond` | JWT ou clé API | — |
| `POST` | `/v1/collaborations/{articleId}/withdraw` | JWT ou clé API | — |
| `POST` | `/v1/conversations/` | JWT ou clé API | — |
| `POST` | `/v1/conversations/{id}/messages` | JWT ou clé API | — |
| `POST` | `/v1/conversations/{id}/read` | JWT ou clé API | — |
| `POST` | `/v1/creator/books/compile` | JWT ou clé API | — |
| `POST` | `/v1/creator/recommendations` | JWT ou clé API | — |
| `POST` | `/v1/features/interests/unsubscribe` | JWT ou clé API | — |
| `POST` | `/v1/feed/show-less` | JWT ou clé API | — |
| `POST` | `/v1/feed/show-more` | JWT ou clé API | — |
| `POST` | `/v1/highlights/{id}/comments` | JWT ou clé API | app |
| `POST` | `/v1/highlights/{id}/upvote` | JWT ou clé API | app |
| `POST` | `/v1/import/publishers/{publisherId}/subscribers` | JWT ou clé API | — |
| `POST` | `/v1/legal/accept-batch` | JWT ou clé API | — |
| `POST` | `/v1/legal/decline-batch` | JWT ou clé API | — |
| `POST` | `/v1/legal/{slug}/accept` | JWT ou clé API | — |
| `POST` | `/v1/me/account-deletion-request` | JWT ou clé API | app |
| `POST` | `/v1/me/blocked-users/{id}/toggle` | JWT ou clé API | app |
| `POST` | `/v1/me/ebooks` | JWT ou clé API | app |
| `POST` | `/v1/me/ebooks/{id}/notes` | JWT ou clé API | app |
| `POST` | `/v1/me/email-change` | JWT ou clé API | app |
| `POST` | `/v1/me/email-migrate-subscriptions` | JWT ou clé API | app |
| `POST` | `/v1/me/follow-requests/{id}/accept` | JWT ou clé API | app |
| `POST` | `/v1/me/follow-requests/{id}/reject` | JWT ou clé API | app |
| `POST` | `/v1/me/listen-later` | JWT ou clé API | app |
| `POST` | `/v1/me/mfa/totp/enroll` | JWT ou clé API | app |
| `POST` | `/v1/me/mfa/totp/verify` | JWT ou clé API | app |
| `POST` | `/v1/me/muted-users/{id}/toggle` | JWT ou clé API | app |
| `POST` | `/v1/me/muted-words` | JWT ou clé API | app |
| `POST` | `/v1/me/onboarding-complete` | JWT ou clé API | app |
| `POST` | `/v1/me/password-change` | JWT ou clé API | app |
| `POST` | `/v1/me/push-tokens` | JWT ou clé API | app |
| `POST` | `/v1/me/security-login-check` | JWT ou clé API | app |
| `POST` | `/v1/me/sessions/revoke-all` | JWT ou clé API | app |
| `POST` | `/v1/me/sessions/revoke-others` | JWT ou clé API | app |
| `POST` | `/v1/me/subscriptions` | JWT ou clé API | app |
| `POST` | `/v1/me/sync` | JWT ou clé API | app |
| `POST` | `/v1/me/wallet/unlock` | JWT ou clé API | app |
| `POST` | `/v1/media/` | JWT ou clé API | — |
| `POST` | `/v1/media-assets` | JWT ou clé API | — |
| `POST` | `/v1/media-assets/preflight` | JWT ou clé API | — |
| `POST` | `/v1/media/invites/link/{token}/join` | JWT ou clé API | — |
| `POST` | `/v1/media/{id}/api-keys` | JWT ou clé API | — |
| `POST` | `/v1/media/{id}/api-keys/{keyId}/rotate` | JWT ou clé API | — |
| `POST` | `/v1/media/{id}/invites` | JWT ou clé API | — |
| `POST` | `/v1/media/{id}/join` | JWT ou clé API | — |
| `POST` | `/v1/media/{id}/links` | JWT ou clé API | — |
| `POST` | `/v1/media/{id}/links/{linkId}/revoke` | JWT ou clé API | — |
| `POST` | `/v1/newsletters` | JWT ou clé API | — |
| `POST` | `/v1/newsletters/digest` | JWT ou clé API | — |
| `POST` | `/v1/newsletters/{id}/schedule` | JWT ou clé API | — |
| `POST` | `/v1/newsletters/{id}/send` | JWT ou clé API | — |
| `POST` | `/v1/notifications/read` | JWT ou clé API | app |
| `POST` | `/v1/oauth/authorize` | JWT ou clé API | app |
| `POST` | `/v1/oauth/clients` | JWT ou clé API | app |
| `POST` | `/v1/oauth/clients/{id}/rotate-secret` | JWT ou clé API | app |
| `POST` | `/v1/posts` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/bookmark` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/hide` | JWT ou clé API | — |
| `POST` | `/v1/posts/{id}/like` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/pin` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/poll/unvote` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/poll/vote` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/reply` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/repost` | JWT ou clé API | app |
| `POST` | `/v1/posts/{id}/schedule` | JWT ou clé API | — |
| `POST` | `/v1/reports` | JWT ou clé API | app |
| `POST` | `/v1/settings/api-application` | JWT ou clé API | app |
| `POST` | `/v1/settings/api-keys/{id}/rotate` | JWT ou clé API | — |
| `POST` | `/v1/settings/email/preview` | JWT ou clé API | — |
| `POST` | `/v1/settings/email/test` | JWT ou clé API | — |
| `POST` | `/v1/settings/onboarding` | JWT ou clé API | app |
| `POST` | `/v1/settings/site-layout/publish` | JWT ou clé API | — |
| `POST` | `/v1/settings/site-layout/restore` | JWT ou clé API | — |
| `POST` | `/v1/settings/subdomain` | JWT ou clé API | app |
| `POST` | `/v1/support/tickets` | JWT ou clé API | — |
| `POST` | `/v1/support/tickets/{id}/messages` | JWT ou clé API | — |
| `POST` | `/v1/thoughts` | JWT ou clé API | app |
| `POST` | `/v1/thoughts/{id}/bookmark` | JWT ou clé API | app |
| `POST` | `/v1/thoughts/{id}/like` | JWT ou clé API | app |
| `POST` | `/v1/thoughts/{id}/repost` | JWT ou clé API | app |
| `POST` | `/v1/users/{id}/block` | JWT ou clé API | app |
| `POST` | `/v1/users/{id}/follow` | JWT ou clé API | app |
| `POST` | `/v1/users/{id}/mute` | JWT ou clé API | app |
| `PUT` | `/v1/settings/navigation` | JWT ou clé API | app |
| `PUT` | `/v1/settings/social` | JWT ou clé API | app |

## Exploitation — console d'administration (178 opérations)

| Méthode | Chemin | Accès | Contrat |
| --- | --- | --- | --- |
| `DELETE` | `/v1/admin/api-keys/{id}/quarantine` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/config/{key}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/email-health/suppressions/{email}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/legal/versions/{versionID}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/legal/{id}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/placements/{id}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/publishers/{id}/api-quarantine` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/registrations/allowlist/{email}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/views/{resource}/{id}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/widgets/promos/{id}` | JWT superadmin (capacité) | — |
| `DELETE` | `/v1/admin/widgets/trends/{id}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/abuse/appeals` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/abuse/appeals/{id}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/abuse/decisions` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/abuse/incidents` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/abuse/metrics` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/capabilities` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/decisions` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/grants` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/mfa` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/people` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/people/{userID}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/reviews` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/reviews/{period}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/access/roles` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/announcement` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/api-access/modules` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/api-applicants` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/approvals` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/audit-log` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/campaigns` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/campaigns/{id}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/compliance/deletion-requests` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/compliance/retention` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/compliance/retention/journal` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/config` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/dashboard` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/deliveries` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/email-health` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/email-health/suppressions` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/email/issues/pending` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/email/moderation-log` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/email/policy` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/email/publishers` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/feature-flags` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/features` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/health` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/import/subscribers` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/import/subscribers/{id}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/import/subscribers/{id}/reconfirm` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/import/subscribers/{id}/send-waves` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/acceptances` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/compliance` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/consent-exports` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/consent-exports/verify` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/cookie-consents` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/notices` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/reviews` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/stats` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/legal/{id}/versions` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/me` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/oauth/clients` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/outbox/metrics` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/payments/disputes` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/payments/overview` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/placements` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/registrations/allowlist` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/reports` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/sandbox/scenarios` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/security/overview` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/slo` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/storage/usage` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/subscribers/paused` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/subscriptions/accounts` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/subscriptions/grants` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/support/articles` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/support/articles/{id}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/support/metrics` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/support/tickets` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/support/tickets/{id}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/users` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/users/{userID}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/views/{resource}` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/widgets` | JWT superadmin (capacité) | — |
| `GET` | `/v1/admin/work-queue` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/abuse/appeals/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/abuse/decisions` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/abuse/incidents/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/api-access/modules` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/api-applicants/{userID}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/api-applicants/{userID}/grants` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/campaigns/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/email/publishers/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/features/{key}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/legal/versions/{versionID}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/legal/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/oauth/clients/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/publishers/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/reports/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/support/articles/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/support/tickets/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/users/{userID}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/widgets/promos/{id}` | JWT superadmin (capacité) | — |
| `PATCH` | `/v1/admin/widgets/trends/{id}` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/abuse/incidents` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/access/grants` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/access/grants/{userID}/{roleKey}/revoke` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/access/reviews/snapshot` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/api-keys/{id}/quarantine` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/approvals/{id}/decide` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/audit/signed-export` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/campaigns` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/campaigns/{id}/approve` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/campaigns/{id}/cancel` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/campaigns/{id}/pause` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/campaigns/{id}/start` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/campaigns/{id}/submit` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/compliance/exports/verify` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/compliance/retention/purge` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/deliveries/{id}/retry` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/email/exclusions` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/email/issues/{id}/review` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/email/retry-failed` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/import/subscribers/{id}/claim` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/import/subscribers/{id}/decide` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/import/subscribers/{id}/reconfirm` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/import/subscribers/{id}/reconfirm/purge` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/import/subscribers/{id}/send-wave` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/import/subscribers/{id}/send-waves/{waveId}/cancel` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/consent-exports` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/lifecycle/run` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/reviews` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/reviews/{reviewID}/dismiss` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/seed` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/versions/{versionID}/archive` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/versions/{versionID}/publish` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/versions/{versionID}/request-publish` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/versions/{versionID}/schedule` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/legal/{id}/versions` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/outbox/batch-retry` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/outbox/retry-all` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/outbox/unlock-stuck` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/payments/disputes/{id}/resolve` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/payments/{id}/refund` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/placements` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/publishers/{id}/api-quarantine` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/registrations/allowlist` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/sandbox/impersonate` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/sandbox/seed` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/security/trust/{userId}/recompute` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/subscribers/signed-export` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/subscribers/{id}/reactivate` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/subscriptions/grants` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/subscriptions/grants/{id}/revoke` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/support/articles` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/support/tickets/{id}/assign` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/users/{userID}/dsar-export` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/users/{userID}/erase` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/users/{userID}/revoke-sessions` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/views/{resource}` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/widgets/featured` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/widgets/promos` | JWT superadmin (capacité) | — |
| `POST` | `/v1/admin/widgets/trends` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/abuse/appeals/{id}/triage` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/abuse/decisions/{id}/triage` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/access/mfa/enforcement` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/announcement` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/approvals/{id}/triage` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/config` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/email/policy` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/feature-flags/{key}` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/import/subscribers/{id}/triage` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/placements/{id}` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/reports/{id}/triage` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/reserved-identifiers/{kind}` | JWT superadmin (capacité) | — |
| `PUT` | `/v1/admin/support/tickets/{id}/triage` | JWT superadmin (capacité) | — |

## Outillage interne — devtools (13 opérations)

| Méthode | Chemin | Accès | Contrat |
| --- | --- | --- | --- |
| `GET` | `/v1/devtools/data` | JWT superadmin ou secret interne (dev) | — |
| `GET` | `/v1/devtools/embedding-diagnostic` | JWT superadmin ou secret interne (dev) | — |
| `GET` | `/v1/devtools/seed-top-progress/{jobID}` | JWT superadmin ou secret interne (dev) | — |
| `GET` | `/v1/devtools/user-by-email` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/add-funds` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/create-user` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/reindex` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/reset` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/reset-onboarding` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/seed-top-complete` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/simulate-follow` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/simulate-like` | JWT superadmin ou secret interne (dev) | — |
| `POST` | `/v1/devtools/simulate-subscriber` | JWT superadmin ou secret interne (dev) | — |

## Infrastructure — sondes, événements, webhooks entrants (12 opérations)

| Méthode | Chemin | Accès | Contrat |
| --- | --- | --- | --- |
| `GET` | `/health` | anonyme | app |
| `GET` | `/healthz` | anonyme | app |
| `GET` | `/internal/tls-ask` | anonyme (ACME) | — |
| `GET` | `/livez` | anonyme | — |
| `GET` | `/metrics` | secret interne (`x-qoe-internal-secret`) | — |
| `GET` | `/readyz` | anonyme | — |
| `POST` | `/internal/events/article-published` | secret interne (`x-qoe-internal-secret`) | app |
| `POST` | `/internal/events/mail-events` | secret interne (`x-qoe-internal-secret`) | — |
| `POST` | `/internal/events/resend-webhook` | signature Svix (webhook Resend) | — |
| `POST` | `/internal/events/subscriber-created` | secret interne (`x-qoe-internal-secret`) | app |
| `POST` | `/v1/webhooks/stripe` | signature Stripe | app |
| `POST` | `/v1/webhooks/supabase` | signature Supabase | app |

## Contrat créateurs non servi

| Opération | État | Résumé |
| --- | --- | --- |
| `GET /v1/search/articles` | cible planifiée (`x-implementation: planned`) | Recherche plein-texte des articles publiés (Meilisearch) |

## Ce que ce répertoire ne prouve pas

- Il inventorie les routes **enregistrées**, pas les paramètres, les corps ni les schémas : une route peut être listée et rester mal décrite dans une spec.
- Les statuts et les corps restent ceux des handlers Go ; les tests de contrat OpenAPI ne couvrent que les chemins, méthodes, operationIds et la frontière d'authentification.
