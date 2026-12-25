# Parité web → mobile

> État au **2026-12-25**. Périmètre web comparé : `apps/core` (application lecteur),
> `apps/hi` (vitrine publique, pages légales et statut), `apps/studio` (rédaction côté
> auteur). `apps/admin` est hors périmètre. Mobile = `apps/mobile` (Expo / React Native),
> avec la couche UI partagée `@qoe/ui/native`.
>
> Légende : ✅ présent · 🟡 présent mais incomplet · ⏳ à faire · 🔁 volontairement différent
> (la raison est donnée).

## Refonte v2 & Vague 5 — Parité complète (2026-12-25, Lot M4-B)

- **Couche UI & plateformes** : refonte intégrale sur `@qoe/ui/native` v2 (Liquid Glass 5 paliers
  via `expo-glass-effect`, Android M3 Expressive avec `predictiveBackGestureEnabled`, Newsreader 5
  graisses, 100 % `lucide-react-native`, adaptateurs clavier/menus/date picker `.tsx`/`.web.tsx`),
  suppression des 6 fichiers legacy (`themed-text`, `themed-view`, `use-theme`, `thought/avatar`,
  `AdaptiveGlassView`, `progressive-blur-vignette`), retrait de `@expo/vector-icons`,
  `expo-symbols` et `react-native-liquid-glassmorphism`, 5 nouveaux gardes CI stricts dans
  `ui-layer.wiring.test.ts`.
- **Parité lecteur (Vague 5A)** : `/billing` (portefeuille, newsletters suivies, Qoe Plus),
  `/support` (tickets, aide et recours), `/onboarding` (`fullScreenModal`), `/whats-new`,
  `/auth/reset-password` (reprise in-app de réinitialisation mot de passe, deep link public),
  onglet `Notes` dans `/ebooks` (`listAllEbookNotes`).
- **Parité créateur (Vagues 3C, 5B & 5C)** : Hub Créateur 4 pôles RBAC unifié sans indigo,
  scission `/studio/newsletters`, Médiathèque `/studio/assets` (redirect `/studio/media`),
  `/studio/analytics` & `/studio/analytics/[id]` (lecture, sources, rétention `deep/skim/bounce`),
  deep links publics `/join/media` & `/join/collaborate`, `/studio/developer` (clés API, webhooks,
  apps OAuth), `/studio/books` (compilation EPUB), `/studio/translate` (6 langues + brouillon).
  Les 4 routes `/studio/analytics`, `/studio/developer`, `/studio/books` et `/studio/translate`
  sont activées dans `AVAILABLE_MOBILE_ROUTES` (plus aucun badge `Bientôt`).
- **Vérifications finales** : `typecheck`/`lint`/`vitest` mobile (**43/43 · 372/372**,
  `ui-layer.wiring.test.ts` **12/12**), 5 packages partagés verts (`@qoe/config` 18/176,
  `@qoe/formatters` 4/36, `@qoe/theme` 3/22, `@qoe/sdk` 38/270, `@qoe/ui` 130/831),
  `expo export --platform web --platform ios` (**64 routes statiques**), `pnpm e2e:mobile-web`
  (**9/9** en 35,6 s), `arch-audit.mjs --json` (`surfaceManifestIssues: 0`, `consumerIssues: 0`).

## Ce qui a été ajouté dans cette passe (2026-12-25, second volet)

- API Go — domaine personnalisé d'un profil personnel : `PATCH /v1/settings/publisher` accepte
  désormais `customDomain` (validation format/domaines réservés/IP/hôtes internes, unicité entre
  publications, retrait par chaîne vide ou `null`). Le domaine s'applique à tous les types de
  publication (profil personnel et média) ; le studio web garde son badge « Upcoming » sur le
  profil personnel, l'app mobile le rend éditable. Tests unitaires ajoutés.
- SDK — contrat média complet : détail média (`getMedia`), journal d'audit paginé/filtrable,
  invitations et rôles (envoyer, lister les invitations reçues, accepter, changer rôle,
  permissions, retirer), liens d'invitation (créer, lister, révoquer, aperçu, rejoindre), clés API
  (lister, créer avec secret unique, renommer, faire tourner, révoquer), réglages média étendus
  au thème avancé, `customDomain` dans les réglages de publication ; tests de contrat d'URL.
- Studio mobile — gestion d'un média (`/studio/media-admin`, raccourci « Équipe, clés & audit ») :
  onglets Équipe (rôles, retrait, permissions fines, propriétaire protégé), Invitations (envoi par
  `@username`, renvoi, révocation, liens d'invitation avec rôle/durée/utilisations, invitations
  reçues à accepter), Clés API (création avec portées READ/WRITE/ANALYTICS, secret affiché une
  seule fois et copiable, renommage, rotation, révocation), Activité (journal paginé avec
  catégories et recherche débouncée).
- Studio mobile — réglages du site : thème avancé (couleur d'accent avec aperçu/couleurs
  prédéfinies, police, mise en page, mode de thème, image d'en-tête) et domaine personnalisé
  éditable pour un média comme pour un profil personnel (CNAME `cname.qoe.fi`), enregistrés via
  `PATCH /v1/settings/publisher`.
- Audit mobile — lecture d'article : bouton Partager (feuille système + lien public sûr :
  `canonicalUrl`, domaine personnalisé, sous-domaine, repli `qoe.fi/p/{slug}`) et copier le lien,
  cache hors ligne local par compte (7 jours, 30 articles max, éviction) avec bandeau daté et
  bouton Réessayer, tirer-pour-rafraîchir, retour haptique, labels d'accessibilité.
- Audit mobile — écriture d'article : brouillon local automatique (AsyncStorage, debounce
  500 ms, flush au changement d'écran/arrière-plan/démontage), restauration au retour avec
  bandeau « Brouillon local restauré » et bouton Ignorer, conservation du brouillon en cas
  d'échec réseau, nettoyage après succès serveur (brouillon, programmation, publication,
  abandon, suppression).
- Audit mobile — premier lancement et connexion : validation email/nom/mot de passe (8 caractères
  minimum à l'inscription), erreurs Supabase traduites (réseau, identifiants, email non confirmé,
  compte existant, débit, lien expiré, fournisseur indisponible), garde anti-double soumission et
  `try/catch/finally`, session initiale sécurisée (plus de splash bloqué), mot de passe oublié
  avec état d'envoi, afficher/masquer le mot de passe, haptique, labels d'accessibilité et écrans
  défilants avec clavier ; mêmes améliorations dans l'ajout de compte.
- Audit mobile — coupures réseau : `@react-native-community/netinfo` branché sur
  `onlineManager` de TanStack Query (pause des requêtes hors ligne, reprise automatique au retour
  du réseau) et bandeau global « Hors ligne » ; les files locales existantes (surlignages,
  brouillons) continuent de se synchroniser au retour au premier plan.
- Conservé de la passe précédente (premier volet) :
- API Go — newsletters : programmation d'envoi (migration 00122 : `NewsletterIssue.scheduledAt`),
  `POST /v1/newsletters/{id}/schedule` et `DELETE /v1/newsletters/{id}/schedule`, tâche asynq
  différée `newsletter.send_scheduled` qui relit la base avant d'envoyer (annulation ou envoi
  immédiat = no-op). Le studio web ne propose pas cette programmation ; l'API Go l'ajoute.
- API Go — recherche articles : filtres `categoryId` et `language` (code 2-3 lettres), tri
  `sort` (`relevance` par défaut, `recent`, `oldest`), et route publique
  `GET /search/articles/categories` (catégories ayant des articles publiés, avec compteur).
- Studio mobile — newsletters : édition d'un brouillon ou d'un envoi en échec (sujet, aperçu,
  contenu HTML) et programmation/annulation de l'envoi (date locale `AAAA-MM-JJ HH:MM`).
- Studio mobile — réglages de la publication : navigation (liens personnalisés avec ordre,
  pages Accueil/Pensées/À propos, catégories visibles), réseaux sociaux (plateformes + URL),
  sous-domaine avec vérification de disponibilité, domaine personnalisé éditable pour un
  média (`PATCH /v1/media/{id}/settings`) et en lecture seule pour un profil personnel (rendu
  éditable dans le second volet, avec le thème avancé).
- Studio mobile — création d'une publication média (`/studio/media-create` : nom, slug, bio,
  logo optionnel) puis bascule automatique sur le workspace créé. Les réglages navigation,
  réseaux et domaine suivent ; l'équipe, les invitations, les clés API et l'audit média ont
  été repris dans le second volet (`/studio/media-admin`).
- Recherche mobile — articles : filtres par catégorie et par langue (`fr`, `en`, `es`, `de`,
  `it`, `pt`), tri Pertinence / Récents / Anciens, bouton de réinitialisation.
- Conservé de la passe précédente : `DELETE /v1/media-assets/{id}`, masquage/restauration des
  commentaires d'articles, pièces jointes d'images dans les messages (migration 00121),
  recherche des comptes paginée/certifiés et des pensées par période/tag, `publisherId` dans
  les workspaces média, filtres du centre d'activité, recours de modération, import EPUB et
  progression synchronisée, build natif EAS (push en attente du `projectId`).
- Suite e2e web Expo toujours branchée en CI (job `e2e-mobile-web`).

## 1. Connexion et inscription

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Connexion e-mail + mot de passe | Oui | Oui | ✅ | |
| Inscription nom + e-mail + mot de passe | Oui | Oui | ✅ | Confirmation e-mail gérée |
| Plusieurs comptes sur l'appareil | Oui (web) | Oui | ✅ | Bascule/ajout/retrait de comptes |
| Mot de passe oublié | Oui | Oui | ✅ | E-mail Supabase + écran in-app `/auth/reset-password` (deep link public autorisé sans session dans `_layout.tsx`) |
| OAuth Google / Apple | Oui | Oui | ✅ | `signInWithOAuth` + `openAuthSessionAsync` en natif, redirection en web ; providers à activer côté Supabase |
| Lien magique (magic link) | Oui | Oui | ✅ | `signInWithOtp`, retour sur l'app par deep link |
| Consentement légal (CGU) à l'inscription | Oui | Oui | ✅ | Mention + liens vers les documents légaux dans la connexion et l'ajout de compte |
| 2FA TOTP, sessions, appareils | Oui | Oui | ✅ | Réglages › Sécurité |

## 2. Fil

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Onglets « Pour vous » / « Suivi » | Oui | Oui | ✅ | Préférence serveur de fil par défaut respectée |
| Mélange pensées + articles | Oui | Oui | ✅ | |
| Actualisation, pagination infinie, live pill | Oui | Oui | ✅ | |

## 3. Exploration et recherche

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Découverte éditoriale (étagères) | Oui | Oui | ✅ | `/v1/discover` (articles + créateurs) |
| Recherche d'articles | Oui | Oui | ✅ | |
| Recherche de pensées | Oui | Oui | ✅ | |
| Recherche de comptes | Oui | Oui | ✅ | |
| Recherche à onglets | Oui | Oui | ✅ | Articles / Pensées / Comptes |
| Tendances | Oui | Oui | ✅ | `GET /v1/feed/trending` ; les hashtags sont dérivés des pensées tendance (aucun endpoint dédié côté API) |
| Filtres avancés | Oui | Oui | ✅ | Articles : catégorie (`GET /search/articles/categories`), langue (`fr`/`en`/`es`/`de`/`it`/`pt`) et tri Pertinence / Récents / Anciens ; pensées : période (24 h / 7 j / 30 j) et « Tag uniquement » (`tag`, `sinceDays`) ; comptes : « Certifiés uniquement » (`verified`). Pas de filtre de période pour les comptes |
| Pagination des résultats de recherche | Oui | Oui | ✅ | Articles : `nextCursor` + « Charger plus » ; pensées : `nextCursor` ; comptes : `limit`/`offset` (max 50 par page) |

## 4. Lecture d'un article

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Lecteur d'article complet | Oui | Oui | ✅ | Lecteur natif avec sélection, surlignage, annotation, citation |
| Signets d'articles | Oui | Oui | ✅ | |
| Paywall (contenu tronqué côté serveur) | Oui | Oui | ✅ | Panneau d'abonnement actif : formules de la publication ou Qoe Plus via Stripe Checkout |
| Articles similaires | Oui | Oui | ✅ | |
| Commentaires d'articles (niveau 1, paginés) | Oui | Oui | ✅ | |
| Réponses aux commentaires | Oui | Oui | ✅ | Chargées à l'ouverture, réponse inline |
| Suppression de son commentaire | Oui | Oui | ✅ | Tombstone |
| Signaler un commentaire | Oui | Oui | ✅ | |
| J'aime sur les commentaires | Oui | Oui | ✅ | `POST /v1/posts/{id}/like` ; état « aimé » local à la session (le serveur ne renvoie que `likeCount`) |
| Annotations : lire les annotations publiques | Oui | Oui | ✅ | Section « Annotations » du lecteur ; inclut aussi ses propres surlignages |
| Annotations : créer / annoter un passage | Oui | Oui | ✅ | Privée (file hors-ligne existante) ou publique si l'article autorise `allowPublicAnnotations` |
| Annotations : voter, répondre, supprimer ses réponses | Oui | Oui | ✅ | Réponses autorisées à tout compte connecté pouvant voir le surlignage public (aucune restriction « auteur uniquement » dans l'API) |
| Annotations : modifier la note / basculer public-privé | Oui | Oui | ✅ | Sur ses propres surlignages |
| Session de lecture (durée, profondeur, statut) | Oui | Oui | ✅ | Envoyée à Umami et à Go (`/v1/tracking/reading-session`) |
| Partager / copier le lien d'un article | Oui | Oui | ✅ | Feuille de partage système (ou `navigator.share` sur le web, repli copie), lien public sûr (domaine personnalisé, sous-domaine, `canonicalUrl`, repli `qoe.fi/p/{slug}`), haptique + toast |
| Lecture hors ligne (dernier article consulté) | Oui (PWA) | Oui | ✅ | Cache AsyncStorage isolé par compte : 7 jours, 30 articles max, uniquement la réponse servie par l'API (paywall tronqué respecté), bandeau « Version hors ligne » daté + Réessayer |
| Actualiser l'article par geste | Oui | Oui | ✅ | Tirer-pour-rafraîchir (`RefreshControl`) |
| Lecture audio / autres modes | Selon article | Non | ⏳ | Hors périmètre |

## 5. Écrire (pensées et articles)

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Écrire une pensée | Oui | Oui | ✅ | Compteur, limite serveur, erreurs |
| Répondre à une pensée | Oui | Oui | ✅ | |
| Citer une pensée | Oui | Oui | ✅ | |
| Restriction des réponses | Oui | Oui | ✅ | |
| Brouillons de pensées | Oui | Oui | ✅ | Persistants sur l'appareil, liste, restauration, suppression |
| Brouillons synchronisés entre appareils | Oui | Non | 🔁 | Les brouillons mobiles restent locaux (hors ligne, sans donnée serveur) |
| Ajouter des images / sondages à une pensée | Oui | Oui | ✅ | Image via `/api/upload` (dossier `thoughts`) et sondage 2-6 options (`POST /v1/posts`) |
| Rédiger un article (titre, chapô, corps Markdown, couverture, catégorie) | Oui (Studio) | Oui | ✅ | `/studio/articles/new` et `/studio/articles/[id]` ; Markdown converti côté serveur (`contentFormat: markdown`), chapô = `seoDescription`, MÊME validation/API que le Studio |
| Modifier un brouillon ou un article publié | Oui (Studio) | Oui | ✅ | Brouillon serveur (`draftContent`), republication, dépublication, abandon du brouillon |
| Programmer un article / date de parution | Oui (Studio) | Oui | ✅ | `POST /v1/articles/{id}/schedule` ; date et heure locales converties en ISO |
| Publier immédiatement / dépublier | Oui (Studio) | Oui | ✅ | Mêmes endpoints et validation que le Studio ; les droits sont appliqués côté serveur |
| Liste des articles et brouillons | Oui (Studio) | Oui | ✅ | Filtres Tous / Brouillons / Programmés / Publiés, suppression |
| Gestion des catégories | Oui (Studio) | Oui | ✅ | `/studio/categories` : liste, création, modification, suppression (catégorie par défaut protégée par l'API) ; sélection dans l'éditeur d'article |
| Brouillons d'articles jamais perdus (local) | Oui (autosave) | Oui | ✅ | Sauvegarde locale automatique du formulaire (debounce 500 ms + flush focus/arrière-plan/démontage), restauration au retour avec bandeau et bouton Ignorer, conservation en cas d'échec réseau, nettoyage après succès serveur |

## 5 bis. Vues Studio dans l'app

Toutes les vues sont derrière l'espace auteur (rôle créateur/admin, publication personnelle
du compte connecté) et réutilisent les endpoints JWT du Studio web.

| Vue | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Tableau de bord | Oui | Oui | ✅ | `/studio` : Hub Créateur 4 pôles RBAC sans indigo (`Performance`, `Éditorial`, `Audience`, `Publication`), 4 KPIs, dernier article, « À traiter », menu rapide `+` |
| Analytics détaillés | Oui | Oui | ✅ | `/studio/analytics` & `/studio/analytics/[id]` : courbes/barres `deep/skim/bounce`, provenance, RBAC `media:view_analytics` |
| Agenda et programmation | Oui | Oui | ✅ | `/studio/agenda` : articles programmés + idées/échéances (sheet `+` avec `NativeDateTimePicker`) |
| Liste des articles et brouillons | Oui | Oui | ✅ | `/studio/articles` et éditeur plein écran Markdown + `NativeDateTimePicker` |
| Commentaires et modération | Oui | Oui | ✅ | `/studio/comments` : lecture par article, suppression et masquage/restauration (`hideArticleComment`, tombstones modérées) |
| Abonnés et newsletters | Oui | Oui | ✅ | Scission `/studio/audience` (abonnés, filtres) & `/studio/newsletters` (numéros, digest, programmation `POST/DELETE /v1/newsletters/{id}/schedule`, stats clics) |
| Revenus et versements | Oui | Oui | ✅ | `/studio/revenue` : gains, versements, remboursements, litiges, gel, Stripe Connect (onboarding navigateur), formules, portail de facturation |
| Médias | Oui | Oui | ✅ | `/studio/assets` (redirect `/studio/media`) : liste paginée, recherche, envoi d'image, ouverture, suppression (`DELETE /v1/media-assets/{id}`) |
| Développeur (API, webhooks, OAuth) | Oui | Oui | ✅ | `/studio/developer` : clés API perso, webhooks et apps OAuth (scopes exacts Go) ; en média, redirection vers `/studio/media-admin?tab=api-keys` |
| Recueils / Livres EPUB | Oui | Oui | ✅ | `/studio/books` : compilation EPUB et partage natif/web |
| Traduction assistée | Oui | Oui | ✅ | `/studio/translate` : 6 langues et création de brouillon traduit |
| Invitations (deep links) | Oui | Oui | ✅ | `/join/media` et `/join/collaborate` (accessibles sans session avec redirection connexion `/`) |
| Réglages de la publication | Oui | Oui | ✅ | `/studio/settings` : profil, SEO, support, couleur, indexation ; thème avancé (couleur d'accent, police, mise en page, mode de thème, image d'en-tête) ; navigation (liens, pages Accueil/Pensées/À propos, catégories visibles), réseaux sociaux, sous-domaine avec vérification, domaine personnalisé éditable (CNAME `cname.qoe.fi`) pour un média ET pour un profil personnel via `PATCH /v1/settings/publisher` (nouveauté API Go + mobile ; le web garde son badge « Upcoming » côté profil personnel) |
| Équipe, invitations, clés API et audit média | Oui | Oui | ✅ | `/studio/media-admin` : équipe (rôles owner/editor/writer/viewer, permissions fines, retrait, propriétaire protégé), invitations par `@username` (envoi, renvoi, révocation, liens partageables rôle/durée/utilisations), invitations reçues (accepter), clés API (portées READ/WRITE/ANALYTICS, création, secret affiché une fois, renommage, rotation, révocation), journal d'activité paginé (filtres catégories + recherche débouncée) |
| Espace média (bascule de workspace) | Oui | Oui | ✅ | Sélecteur d'espace dans `/studio` (`GET /v1/media/workspaces`, `publisherId` du média), sélection persistée sur l'appareil, création d'une publication média (`/studio/media-create`) et gestion d'équipe/clés/audit via `/studio/media-admin`. Les invitations reçues sont acceptables depuis l'app |

## 6. Réponses et commentaires (synthèse)

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Fils de pensées (ancêtres, réponses, « voir plus ») | Oui | Oui | ✅ | |
| Composer une réponse dans un fil | Oui | Oui | ✅ | |
| Commentaires d'articles et réponses | Oui | Oui | ✅ | |
| Like et signalement de commentaire | Oui / Oui | Oui / Oui | ✅ | Like ajouté (état local optimiste), signalement existant |
| Annotations publiques (surlignages + réponses) | Oui | Oui | ✅ | Voir section 4 ; l'auteur peut répondre depuis le lecteur de son article |

## 7. Notifications

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Centre d'activité (notifications) | Oui | Oui | ✅ | Fusionné avec les messages sur natif |
| Tout marquer comme lu | Oui | Oui | ✅ | |
| Filtres par type de notification | Oui | Oui | ✅ | Filtres Toutes / Mentions / Réponses / J'aime / Collaborations branchés sur `GET /v1/notifications?filter=` |
| Notifications push natives | Oui (web/email) | Oui (natif) | ✅ | Jetons Expo (`/v1/me/push-tokens`), permission + canal Android, envoi Expo Push par lots de 100 après chaque notification in-app, filtré par les préférences `push*` ; prêt pour un build EAS (voir section 18). Testé en Go (payloads, préférences, lots) ; non testable dans Expo Go |

## 8. Messages

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Liste des conversations | Oui | Oui | ✅ | |
| Fil de discussion, envoi, accusé de lecture | Oui | Oui | ✅ | |
| Mise à jour temps réel | Oui | Oui | 🔁 | Le web n'utilise pas de Realtime Supabase : même rafraîchissement par polling (4 s / 6 s). Parité de comportement, pas de websocket |
| Pièces jointes / médias | Oui (selon messagerie) | Oui (images) | ✅ | `POST /v1/conversations/{id}/messages` accepte `attachmentUrl` (URL http(s) validée, migration 00121) ; upload via `/api/upload` dossier `messages`, envoi et affichage d'images dans la conversation. Fichiers non-images non pris en charge |

## 9. Profil et abonnement aux publications

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Profil public (bannière, avatar, bio, stats) | Oui | Oui | ✅ | |
| Suivre / ne plus suivre une publication | Oui | Oui | ✅ | |
| Compte privé : demande d'abonnement | Oui | Oui | ✅ | Bouton « Demandé », acceptation/refus dans Confidentialité |
| Onglets Pensées / Articles du profil | Oui | Oui | ✅ | Articles via `/v1/users/{username}/articles` |
| Listes abonnés / abonnements | Oui | Oui | ✅ | Écran dédié |
| Modifier le profil (nom, bio, avatar, bannière, localisation) | Oui | Oui | ✅ | Upload via `/api/upload` modéré |
| Masquer / bloquer / signaler un compte | Oui | Oui | ✅ | Appels API réels + feuille de signalement |
| S'abonner à une offre payante / soutenir une publication | Oui | Oui | ✅ | Formules de la publication sur son profil (mensuel/annuel) et sur le paywall des articles, Qoe Plus en repli ; paiement dans le navigateur (Stripe Checkout), jamais d'achat in-app ; création de formules dans `/studio/revenue` |
| Liste dédiée des publications suivies | Oui | Partiel | 🟡 | Accessible via l'onglet « Suivi » du fil, pas d'annuaire dédié |
| Créer une publication média | Oui (Studio) | Oui | ✅ | `/studio/media-create` (`POST /v1/media`) : nom, slug, bio, logo optionnel, puis bascule sur le workspace média ; réglages, thème, domaine, équipe, invitations, clés API et audit dans l'app (`/studio/settings`, `/studio/media-admin`) |

## 10. Bibliothèque

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Signets d'articles | Oui | Oui | ✅ | Onglet « Sauvegardés » |
| Surlignages | Oui | Oui | ✅ | Onglet « Surlignages », actions par surlignage |
| Historique de lecture | Oui | Oui | ✅ | Écran dédié, 14 derniers jours dédupliqués |
| Livres EPUB : liste et lecture chapitrée | Oui | Oui | ✅ | `/ebooks` et `/ebooks/[id]`, moteur de rendu HTML du lecteur d'article |
| Import EPUB | Oui | Oui | ✅ | `expo-document-picker` (`application/epub+zip`, 20 Mo max) + upload multipart `POST /v1/me/ebooks` |
| Progression de lecture synchronisée | Oui | Oui | ✅ | `PATCH /v1/me/ebooks/{id}/progress` à chaque changement de chapitre (sans appel redondant) |
| Export / liseuse EPUB & Notes | Oui | Oui | ✅ | Pack hors-ligne (`offline-pack`) exporté en fichier JSON partagé, onglet `Notes` (`listAllEbookNotes`), suppression |

## 11. Brouillons

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Brouillons de pensées | Oui | Oui | ✅ | Persistants, listés dans le composer, suppression |
| Reprise après fermeture de l'app | Oui | Oui | ✅ | Stockés dans AsyncStorage (`qoe.compose.drafts`) |
| Brouillons multi-appareils (pensées) | Oui | Non | 🔁 | Locaux à l'appareil, aucun envoi serveur |
| Brouillons d'articles | Oui (Studio) | Oui | ✅ | Brouillons serveur (`draftContent`), éditables et programmables depuis `/studio/articles` ; sauvegarde locale automatique et restauration en cas d'échec réseau ou de fermeture de l'éditeur |

## 12. Réglages et préférences de notification

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Préférences e-mail / push par type d'événement | Oui | Oui | ✅ | Toggles enregistrés côté Go et respectés par l'envoi push natif |
| Consentement mesure d'audience | Oui | Oui | ✅ | Refus local immédiat + `PATCH /v1/settings/consent` |
| Profil et interactions (visibilité, mentions, likes, contenus sensibles) | Oui | Oui | ✅ | |
| Mots masqués | Oui | Oui | ✅ | |
| Utilisateurs bloqués / masqués | Oui | Oui | ✅ | |
| Demandes d'abonnement en attente | Oui | Oui | ✅ | Dans Confidentialité |
| Apparence (thème, taille du texte) | Oui | Oui | ✅ | |
| Langue (FR / EN) | Oui | Oui | ✅ | |
| Compte, mot de passe, 2FA, sessions | Oui | Oui | ✅ | |
| Export des données, suppression du compte | Oui | Oui | ✅ | |
| Réglages de la publication | Oui (Studio) | Oui | ✅ | `/studio/settings` (profil, SEO, support, couleur, indexation, thème avancé, navigation, réseaux sociaux, sous-domaine et domaine personnalisé média/profil personnel) ; `/studio/media-admin` pour l'équipe, les invitations, les clés API et l'audit |

## 13. Signalement

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Signaler une pensée | Oui | Oui | ✅ | Feuille motivée (5 motifs + détails) |
| Signaler un article | Oui | Oui | ✅ | Depuis le lecteur |
| Signaler un compte | Oui | Oui | ✅ | Depuis le menu du profil |
| Signaler un commentaire | Oui | Oui | ✅ | Dans les commentaires d'article |
| Motifs + détails (500 car. max) | Oui | Oui | ✅ | Spam, harcèlement, haine, désinformation, autre |
| Recours / appel après modération | Oui | Oui | ✅ | `/settings/appeals` : liste et détail des dossiers, messages, ouverture d'un recours pour son compte, décision et note du staff (routes `/v1/appeals` existantes) ; un recours n'est possible que si une décision de modération existe |

## 14. Pages légales et statut

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Sommaire des documents légaux | Oui (`hi`) | Oui | ✅ | `GET /v1/legal?locale=xx` |
| Lecture d'un document légal | Oui (`hi`) | Oui | 🔁 | Ouvert dans le navigateur intégré vers la page publique `hi` : source unique, version à jour et traduite, pas de duplication du rendu markdown |
| État du service en direct | Oui (`hi /statut`) | Oui | ✅ | Sonde `/healthz` depuis l'appareil + rafraîchissement auto |
| Page publique de statut | Oui | Oui | ✅ | Ouverte dans le navigateur intégré |
| Support & recours | Oui | Oui | ✅ | `/support` (tickets natifs, aide) + `/settings/appeals` |
| Portefeuille, facturation & Qoe Plus | Oui | Oui | ✅ | `/billing` (3 onglets : portefeuille, newsletters suivies, Qoe Plus) |
| Onboarding & Nouveautés | Oui | Oui | ✅ | `/onboarding` (`fullScreenModal`) et `/whats-new` |

## 15. Export EPUB

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Export / génération EPUB (ebooks) | Oui | Oui | ✅ | Liste, import (`expo-document-picker` + upload multipart), lecture chapitrée, progression synchronisée (`PATCH /v1/me/ebooks/{id}/progress`), pack hors-ligne partagé et suppression branchés sur `/v1/me/ebooks` |

## 16. Mesure d'audience (Umami)

| Sujet | Détail mobile |
|---|---|
| Destination | Même collecte que le web : proxy first-party `https://qoe.fi/_q/api/send` (Caddy → Umami `/api/send`), payload JSON Umami v2 identique. Surchargeable par `EXPO_PUBLIC_UMAMI_ENDPOINT`. |
| Activation | `EXPO_PUBLIC_UMAMI_WEBSITE_ID` requis (website ID du site global `qoe.fi`, pas un ID par créateur). Sans lui, aucun octet ne part. |
| Identifiant | `mob-…` aléatoire créé une fois, stocké dans AsyncStorage (`qoe.analytics.device`), envoyé comme identifiant distinct Umami. Jamais lié au compte, à l'e-mail ou à un ID utilisateur. |
| Vues de page | Chemin normalisé et anonymisé : `/mobile/...`, segments dynamiques remplacés (`/mobile/article/[slug]`, `/mobile/user/[username]`, `/mobile/thought/[id]`, `/mobile/conversation/[id]`, `/mobile/post/[id]/[kind]`, `/mobile/legal/[slug]`). Sans requête ni fragment. Sans session, la vue est `/mobile/login`. |
| Événements d'action | `login_completed`, `signup_started`, `signup_completed`, `logout`, `post_created` (`length`, `kind`), `article_viewed`, `article_reading_session` (`status`, `scrollDepth`, `dwellSeconds`, `readingTimeMinutes`), `article_skimmed`, `article_completed`. |
| Données exclues | Aucun e-mail, nom, contenu, texte, identifiant utilisateur ou IP dans les propriétés d'événement ; clés sensibles filtrées et chaînes bornées à 120 caractères. |
| Refus de suivi | Vérifié avant chaque envoi : refus local (Réglages › Confidentialité, `qoe.analytics.opt_out`), décision serveur (`GET /v1/settings/consent`, `analytics=false`), `localStorage['umami.disabled']` et `navigator.doNotTrack` sur le web Expo. |
| Session de lecture créateur | En plus d'Umami, la session de lecture part vers l'API Go (`POST /v1/tracking/reading-session`), comme le beacon web. |
| Voir les statistiques | Dans le même tableau de bord Umami que le site `qoe.fi` : filtrer les URLs qui commencent par `/mobile` ou les événements ci-dessus. Aucun tableau de bord mobile séparé. |

## 17. Tests de bout en bout (web Expo)

Suite Playwright dédiée : `apps/mobile/playwright.config.ts` et `apps/mobile/e2e/`.

```bash
pnpm e2e:mobile-web
# soit : pnpm exec playwright test -c apps/mobile/playwright.config.ts
```

- **9 tests, 9 verts** (rejoués le 2026-12-25 post-refonte v2 en 35,6 s) sur le stack local (session GoTrue réelle + base de test) :
  - connexion/inscription : bascule connexion ↔ inscription, mot de passe oublié sans e-mail,
    identifiants invalides refusés, connexion réelle d'un compte de test jusqu'au fil ;
  - Explorer : chargement de la découverte puis recherche à onglets (Pensées, Comptes) ;
  - Profil : onglets Pensées / Articles et chargement des articles ;
  - Composer : un brouillon survit au rechargement de la page ;
  - Réglages : documents légaux chargés depuis l'API et état du service opérationnel ;
  - Confidentialité : refus de mesure d'audience enregistré (`PATCH /v1/settings/consent`
    + `qoe.analytics.opt_out` local).
- **Démarrage automatique** : la config lance l'API Go locale (port 8090, origines de dev
  autorisées) et Expo web (port 8081, `EXPO_PUBLIC_API_URL=http://localhost:8090`,
  `NODE_OPTIONS=--max-old-space-size=6144` pour Metro). `reuseExistingServer` réutilise les
  serveurs déjà lancés en local.
- **Sans stack Supabase/base**, les tests connectés sont ignorés proprement (`test.skip`) ;
  les tests de connexion sans compte restent exécutés.
- **CI** : job `e2e-mobile-web` dans `.github/workflows/ci.yml` (Postgres pgvector migré,
  Redis, Playwright Chromium, `pnpm e2e:mobile-web`). Sans GoTrue local en CI, les cas
  authentifiés sont sautés explicitement dans le log ; le démarrage API + Expo et les
  parcours non connectés sont vérifiés à chaque push/PR.
- **Trois corrections découvertes par ces tests** :
  1. les imports racine `@qoe/config` dans le mobile évaluaient `parseEnv()` côté navigateur ;
     ils passent par les sous-chemins `@qoe/config/content-limits`, `@qoe/config/roles` et
     `@qoe/schemas` (exports ajoutés) ;
  2. la route `/status` est réservée par Metro sur le web Expo : l'écran est servi sur
     `/service-status` ;
  3. l'API Go n'autorisait pas l'origine `http://localhost:8081` : le port Expo web est
     ajouté aux origines de dev (`devAppPorts`).

## 18. Push natif — préparation build EAS

Le code push est prêt (jeton Expo, permission, canal Android, backend + envoi Expo Push).
Il reste des étapes de compte et de build que seul le propriétaire peut faire :

1. **Compte Expo / projet EAS** : `cd apps/mobile && npx eas-cli login` puis `npx eas-cli init`
   (crée le projet EAS et écrit `extra.eas.projectId` dans `app.json` ; sans ce `projectId`,
   l'app ignore l'enregistrement du jeton avec un avertissement). `eas.json` contient déjà les
   profils `preview` (distribution interne) et `production`.
2. **Identifiants d'app** : remplacer si besoin `ios.bundleIdentifier` (`com.anonymous.qoe-mobile`)
   et `android.package` (`com.anonymous.qoemobile`) par les identifiants définitifs avant le
   premier build.
3. **Identifiants push** : Android → credentials FCM V1 (compte de service Google) via
   `npx eas-cli credentials` ; iOS → clé APNs (EAS la crée avec le compte Apple).
4. **Build et test sur téléphone** :
   `npx eas-cli build --profile preview --platform android` (ou `--platform ios`, appareil
   enregistré via `eas device:create`). Installer le build sur un téléphone physique, ouvrir
   l'app, accepter la permission de notifications, puis déclencher une notification (like,
   réponse, mention…). Les notifications distantes ne fonctionnent pas dans Expo Go.
5. **API** : `EXPO_PUSH_ENDPOINT` par défaut = API Expo publique ; aucun secret requis côté
   serveur pour envoyer via Expo Push (les credentials FCM/APNs vivent dans EAS/Firebase/Apple).

## Reste à faire, par ordre d'usage

1. **Push natives sur téléphone** : non testables ici ; nécessitent le `projectId` EAS, les
   identifiants FCM/APNs et un build natif (voir section 18). Expo Go ne reçoit pas les push
   distantes.
2. **Recherche — filtre restant** : pas de filtre de période pour les comptes ; les hashtags
   tendance restent dérivés côté client (aucun endpoint dédié). Les filtres catégorie,
   langue et tri des articles sont branchés (API Go + app).
3. **Messages — temps réel** : le web et le mobile utilisent le même polling ; il n'existe pas
   de websocket DM côté serveur (le `collab-server` ne sert qu'à l'édition Yjs). Les pièces
   jointes sont limitées aux images (pas de fichiers arbitraires : pas de stockage/contrôle
   antiviral défini).
4. **Deep links universels HTTPS** : les deep links `qoe://` (article, citation, invitations)
   fonctionnent ; ouvrir automatiquement `https://<domaine>/<slug>` dans l'app demande les
   domaines d'association iOS/Android, le fichier `apple-app-site-association` et
   `assetlinks.json` sur les domaines publics (non testable ici).
5. **Newsletters** : édition, programmation, envoi et suppression sont branchés ; les limites
   anti-spam et l'offre Pro de l'API s'appliquent. Le studio web ne propose pas la
   programmation d'envoi (ajoutée côté API Go pour le mobile).
6. **Modération** : un recours n'est possible que si une décision de modération existe pour
   le compte (l'API répond « rien à contester » sinon) ; pas de journal d'audit de modération
   in-app.
7. **Brouillons de pensées multi-appareils** : synchronisation serveur à définir si le besoin
   est confirmé (les brouillons de pensées restent locaux ; les brouillons d'articles sont
   enregistrés côté serveur et doublés d'un brouillon local de secours).
8. **OAuth / paiements** : le code est en place ; les providers Supabase (Google/Apple) et
   Stripe (clés, Connect, webhooks) doivent être configurés côté serveur pour un test réel.
9. **Partage natif / haptique** : les feuilles de partage et retours haptiques sont branchés
   mais non vérifiables sur appareil physique ici (Expo Go / build EAS requis).
