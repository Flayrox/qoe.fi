# Parité web → mobile

> État au **2026-12-25**. Périmètre web comparé : `apps/core` (application lecteur),
> `apps/hi` (vitrine publique, pages légales et statut), `apps/studio` (rédaction côté
> auteur). `apps/admin` est hors périmètre. Mobile = `apps/mobile` (Expo / React Native),
> avec la couche UI partagée `@qoe/ui/native`.
>
> Légende : ✅ présent · 🟡 présent mais incomplet · ⏳ à faire · 🔁 volontairement différent
> (la raison est donnée).

## Ce qui a été ajouté dans cette passe

- Studio dans l'app : tableau de bord, agenda/programmation, liste des articles et
  brouillons, éditeur d'articles Markdown (titre, chapô, corps, couverture, catégorie,
  programmation/publication), commentaires et modération, abonnés et newsletters, revenus et
  versements, médias, réglages de la publication. Le tiroir ouvre désormais `/studio` dans
  l'app (plus de renvoi externe).
- Annotations : « annotation » correspond bien à un **surlignage (`Highlight`) avec note et
  visibilité publique/privée**, pas à une table séparée. Le mobile lit les annotations
  publiques d'un article, permet d'en créer (privée ou publique), de voter, de répondre et
  de supprimer ses réponses ; l'auteur comme tout compte connecté peut répondre aux
  annotations publiques d'un article.
- Likes sur les commentaires d'articles, abonnement payant depuis le paywall d'un article et
  depuis le profil d'une publication (Stripe Checkout dans le navigateur).
- Connexion : lien magique (magic link), OAuth Google/Apple et mention des CGU +
  politique de confidentialité à l'inscription.
- Composer : image jointe et sondage (2 à 6 options). Explorer : tendances et hashtags
  dérivés des pensées tendance, pagination « charger plus » des pensées.
- EPUB : liste des livres personnels, lecteur chapitré, export hors-ligne partageable,
  suppression. Bibliothèque : entrée « Mes livres ».
- Notifications push natives : jeton Expo (`POST/DELETE /v1/me/push-tokens`), table
  `PushToken`, permission/canal Android côté app, envoi Expo Push best-effort après chaque
  notification in-app en respectant les préférences push.
- Suite e2e web Expo branchée en CI (job `e2e-mobile-web`).

## 1. Connexion et inscription

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Connexion e-mail + mot de passe | Oui | Oui | ✅ | |
| Inscription nom + e-mail + mot de passe | Oui | Oui | ✅ | Confirmation e-mail gérée |
| Plusieurs comptes sur l'appareil | Oui (web) | Oui | ✅ | Bascule/ajout/retrait de comptes |
| Mot de passe oublié | Oui | Oui | 🟡 | E-mail Supabase envoyé ; le lien de réinitialisation s'ouvre sur le web, pas de reprise in-app du nouveau mot de passe |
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
| Filtres avancés | Oui | Non | ⏳ | Pas de filtres avancés dans l'explorateur mobile |
| Pagination des résultats de recherche | Oui | Partiel | 🟡 | Pensées : « Charger plus » via `nextCursor` ; comptes limités à 30, articles sans pagination dédiée |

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
| Gestion des catégories | Oui (Studio) | Non | 🟡 | Sélection des catégories existantes (`GET /v1/categories`) ; pas de création/édition de catégorie dans l'app |

## 5 bis. Vues Studio dans l'app

Toutes les vues sont derrière l'espace auteur (rôle créateur/admin, publication personnelle
du compte connecté) et réutilisent les endpoints JWT du Studio web.

| Vue | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Tableau de bord | Oui | Oui | ✅ | `/studio` : publiés, abonnés, abonnés payants, volume abonnés, lectures 30 j, récents, brouillons, programmés |
| Agenda et programmation | Oui | Oui | ✅ | `/studio/agenda` : articles programmés + idées/échéances (création, suppression), préférences en lecture |
| Liste des articles et brouillons | Oui | Oui | ✅ | `/studio/articles` et éditeur |
| Commentaires et modération | Oui | Partiel | 🟡 | `/studio/comments` : lecture par article et suppression (seule action de modération exposée par l'API ; pas de masquage séparé) |
| Abonnés et newsletters | Oui | Partiel | 🟡 | `/studio/audience` : abonnés + numéros + stats de clics en lecture ; création/envoi de newsletter non branchés dans l'app |
| Revenus et versements | Oui | Oui | ✅ | `/studio/revenue` : gains, prochains versements, remboursements, litiges, gel, Stripe Connect (onboarding navigateur), formules en lecture, portail de facturation |
| Médias | Oui | Partiel | 🟡 | `/studio/media` : liste paginée, recherche, envoi d'image, ouverture ; pas de suppression (inexistante en API) |
| Réglages de la publication | Oui | Partiel | 🟡 | `/studio/settings` : profil, SEO, support, couleur, indexation (`PATCH /v1/settings/publisher`) ; navigation/réseaux sociaux/domaine personnalisé non éditables dans l'app |
| Espace média (bascule de workspace) | Oui | Non | ⏳ | L'app travaille sur la publication personnelle (`me.publisherId`) ; les routes acceptent `workspaceType: MEDIA` mais le sélecteur de média n'existe pas encore |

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
| Filtres par type de notification | Oui | Non | 🟡 | L'API accepte `filter`, l'écran mobile ne l'expose pas encore |
| Notifications push natives | Oui (web/email) | Oui (natif) | ✅ | Jetons Expo (`/v1/me/push-tokens`), permission + canal Android, envoi Expo Push par lots de 100 après chaque notification in-app, filtré par les préférences `push*` ; nécessite un build natif avec `projectId` EAS. Testé en Go (payloads, préférences, lots) ; pas testable dans Expo Go |

## 8. Messages

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Liste des conversations | Oui | Oui | ✅ | |
| Fil de discussion, envoi, accusé de lecture | Oui | Oui | ✅ | |
| Mise à jour temps réel | Oui | Oui | 🔁 | Le web n'utilise pas de Realtime Supabase : même rafraîchissement par polling (4 s / 6 s). Parité de comportement, pas de websocket |
| Pièces jointes / médias | Oui (selon messagerie) | Non | ⏳ | Impossible sans nouveau contrat : la table `Message` n'a aucune colonne pièce jointe et l'API n'expose pas d'envoi de média dans les DM. À faire avec une nouvelle route/table |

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
| S'abonner à une offre payante / soutenir une publication | Oui | Oui | ✅ | Formules de la publication sur son profil (mensuel/annuel) et sur le paywall des articles, Qoe Plus en repli ; paiement dans le navigateur (Stripe Checkout), jamais d'achat in-app |
| Liste dédiée des publications suivies | Oui | Partiel | 🟡 | Accessible via l'onglet « Suivi » du fil, pas d'annuaire dédié |
| Créer / gérer une publication média | Oui (Studio) | Non | 🔁 | Gestion côté Studio web (hors périmètre des vues studio personnelles) |

## 10. Bibliothèque

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Signets d'articles | Oui | Oui | ✅ | Onglet « Sauvegardés » |
| Surlignages | Oui | Oui | ✅ | Onglet « Surlignages », actions par surlignage |
| Historique de lecture | Oui | Oui | ✅ | Écran dédié, 14 derniers jours dédupliqués |
| Livres EPUB : liste et lecture chapitrée | Oui | Oui | ✅ | `/ebooks` et `/ebooks/[id]`, moteur de rendu HTML du lecteur d'article |
| Export / liseuse EPUB | Oui | Partiel | 🟡 | Pack hors-ligne (`offline-pack`) exporté en fichier JSON partagé, suppression ; import d'un EPUB non branché (dépendance `expo-document-picker` absente) et progression de lecture non synchronisée (`PATCH /progress` à câbler) |

## 11. Brouillons

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Brouillons de pensées | Oui | Oui | ✅ | Persistants, listés dans le composer, suppression |
| Reprise après fermeture de l'app | Oui | Oui | ✅ | Stockés dans AsyncStorage (`qoe.compose.drafts`) |
| Brouillons multi-appareils (pensées) | Oui | Non | 🔁 | Locaux à l'appareil, aucun envoi serveur |
| Brouillons d'articles | Oui (Studio) | Oui | ✅ | Brouillons serveur (`draftContent`), éditables et programmables depuis `/studio/articles` |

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
| Réglages de la publication | Oui (Studio) | Partiel | 🟡 | `/studio/settings` (profil, SEO, support, couleur, indexation) ; le reste reste sur le Studio web |

## 13. Signalement

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Signaler une pensée | Oui | Oui | ✅ | Feuille motivée (5 motifs + détails) |
| Signaler un article | Oui | Oui | ✅ | Depuis le lecteur |
| Signaler un compte | Oui | Oui | ✅ | Depuis le menu du profil |
| Signaler un commentaire | Oui | Oui | ✅ | Dans les commentaires d'article |
| Motifs + détails (500 car. max) | Oui | Oui | ✅ | Spam, harcèlement, haine, désinformation, autre |
| Recours / appel après modération | Oui | Non | ⏳ | Lien support dans Réglages ; pas de suivi d'appel in-app |

## 14. Pages légales et statut

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Sommaire des documents légaux | Oui (`hi`) | Oui | ✅ | `GET /v1/legal?locale=xx` |
| Lecture d'un document légal | Oui (`hi`) | Oui | 🔁 | Ouvert dans le navigateur intégré vers la page publique `hi` : source unique, version à jour et traduite, pas de duplication du rendu markdown |
| État du service en direct | Oui (`hi /statut`) | Oui | ✅ | Sonde `/healthz` depuis l'appareil + rafraîchissement auto |
| Page publique de statut | Oui | Oui | ✅ | Ouverte dans le navigateur intégré |
| Support & recours | Oui | Oui | ✅ | Lien depuis les Réglages et l'écran légal |

## 15. Export EPUB

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Export / génération EPUB (ebooks) | Oui | Partiel | 🟡 | Liste, lecture chapitrée, pack hors-ligne partagé et suppression branchés sur `/v1/me/ebooks` ; import d'EPUB à ajouter avec `expo-document-picker` + upload multipart, et synchronisation de progression (`PATCH /v1/me/ebooks/{id}/progress`) à câbler |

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

- **9 tests, 9 verts** sur le stack local (session GoTrue réelle + base de test) :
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

## Reste à faire, par ordre d'usage

1. **Messages — pièces jointes** : impossible sans nouveau contrat (aucune colonne pièce jointe
   dans `Message`, aucune route d'envoi de média en DM). Le temps réel est déjà au niveau du web
   (polling des deux côtés).
2. **EPUB — import et progression** : import d'un fichier EPUB à ajouter avec
   `expo-document-picker` et l'upload multipart `/v1/me/ebooks` ; synchronisation de progression
   (`PATCH /v1/me/ebooks/{id}/progress`) à brancher dans le lecteur.
3. **Studio — espace média** : l'app travaille sur la publication personnelle ; ajouter le
   sélecteur de workspace média (`workspaceType: MEDIA` déjà accepté par l'API).
4. **Studio — fonctions d'écriture restantes** : création/édition de catégories, création de
   formules payantes, création/envoi de newsletters, édition complète des réglages de
   publication (navigation, réseaux sociaux, domaine), suppression de médias (absente de
   l'API) et masquage de commentaire distinct de la suppression (absent de l'API).
5. **Centre d'activité** : exposer les filtres par type (`filter` déjà accepté par l'API).
6. **Recherche / Explorer** : pagination complète des comptes et articles, filtres avancés ;
   les hashtags tendance sont dérivés côté client faute d'endpoint dédié.
7. **Brouillons de pensées multi-appareils** : synchronisation serveur à définir si le besoin
   est confirmé.
8. **Signalement** : suivi des recours et appels de modération dans l'app.
9. **Push natives** : le code est en place mais l'envoi réel demande un build natif avec
   `projectId` EAS et des providers configurés ; non vérifiable dans Expo Go.
