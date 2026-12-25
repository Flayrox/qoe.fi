# Parité web → mobile

> État au **2026-12-25**. Périmètre web comparé : `apps/core` (application lecteur),
> `apps/hi` (vitrine publique, pages légales et statut), `apps/studio` (rédaction côté
> auteur). `apps/admin` est hors périmètre. Mobile = `apps/mobile` (Expo / React Native),
> avec la couche UI partagée `@qoe/ui/native`.
>
> Légende : ✅ présent · 🟡 présent mais incomplet · ⏳ à faire · 🔁 volontairement différent
> (la raison est donnée).

## Ce qui a été ajouté dans cette passe

- Commentaires d'articles côté mobile (liste paginée, réponses, réponse inline, suppression,
  signalement d'un commentaire).
- Feuille de signalement motivé (5 motifs + détails, 500 caractères max) utilisée pour les
  pensées, les articles, les comptes et les commentaires.
- Actions réelles sur un profil : masquer, bloquer, signaler ; état « Demandé » et demandes
  d'abonnement (accepter / refuser) pour les comptes privés.
- Explorer enrichi : étagères de découverte (`/v1/discover`) sans requête, puis recherche à
  onglets Articles / Pensées / Comptes.
- Profil : onglets Pensées / Articles (articles publiés chargés via `/v1/users/{username}/articles`).
- Brouillons de pensées persistants (AsyncStorage), listables, restaurables et supprimables.
- Mot de passe oublié à la connexion (envoi de l'e-mail Supabase).
- Pages légales (sommaire `GET /v1/legal`, ouverture du document public dans le navigateur
  intégré) et état du service (sonde `/healthz` + page publique + support).
- Mesure d'audience Umami branchée sur mobile (détail plus bas).

## 1. Connexion et inscription

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Connexion e-mail + mot de passe | Oui | Oui | ✅ | |
| Inscription nom + e-mail + mot de passe | Oui | Oui | ✅ | Confirmation e-mail gérée |
| Plusieurs comptes sur l'appareil | Oui (web) | Oui | ✅ | Bascule/ajout/retrait de comptes |
| Mot de passe oublié | Oui | Oui | 🟡 | E-mail Supabase envoyé ; le lien de réinitialisation s'ouvre sur le web, pas de reprise in-app du nouveau mot de passe |
| OAuth Google / Apple | Oui | Non | ⏳ | |
| Lien magique (magic link) | Oui | Non | ⏳ | |
| Consentement légal (CGU) à l'inscription | Oui | Non | ⏳ | La mention n'est pas encore affichée dans le formulaire mobile |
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
| Découverte éditoriale (étagères) | Oui | Oui | ✅ | Ajouté : `/v1/discover` (articles + créateurs) |
| Recherche d'articles | Oui | Oui | ✅ | |
| Recherche de pensées | Oui | Oui | ✅ | Ajouté : onglet Pensées |
| Recherche de comptes | Oui | Oui | ✅ | Ajouté : onglet Comptes |
| Recherche à onglets | Oui | Oui | ✅ | Ajouté : Articles / Pensées / Comptes |
| Hashtags tendance / filtres avancés | Oui | Non | ⏳ | Pas de tendances ni de filtres |
| Pagination des résultats de recherche | Oui | Non | 🟡 | Limite 30 pour pensées et comptes, articles via Meilisearch sans « voir plus » |

## 4. Lecture d'un article

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Lecteur d'article complet | Oui | Oui | ✅ | Lecteur natif avec sélection, surlignage, annotation, citation |
| Signets d'articles | Oui | Oui | ✅ | |
| Paywall (contenu tronqué côté serveur) | Oui | Oui | ✅ | Panneau d'abonnement affiché |
| Articles similaires | Oui | Oui | ✅ | |
| Commentaires d'articles (niveau 1, paginés) | Oui | Oui | ✅ | Ajouté |
| Réponses aux commentaires | Oui | Oui | ✅ | Chargées à l'ouverture, réponse inline |
| Suppression de son commentaire | Oui | Oui | ✅ | Tombstone |
| Signaler un commentaire | Oui | Oui | ✅ | Ajouté |
| J'aime sur les commentaires | Oui | Non | ⏳ | Bouton de like absent des commentaires mobiles |
| Session de lecture (durée, profondeur, statut) | Oui | Oui | ✅ | Envoyée à Umami et à Go (`/v1/tracking/reading-session`) |
| Lecture audio / autres modes | Selon article | Non | ⏳ | Hors périmètre de cette passe |

## 5. Écrire (pensées et articles)

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Écrire une pensée | Oui | Oui | ✅ | Compteur, limite serveur, erreurs |
| Répondre à une pensée | Oui | Oui | ✅ | |
| Citer une pensée | Oui | Oui | ✅ | |
| Restriction des réponses | Oui | Oui | ✅ | |
| Brouillons de pensées | Oui | Oui | ✅ | Ajouté : persistants sur l'appareil, liste, restauration, suppression |
| Brouillons synchronisés entre appareils | Oui | Non | 🔁 | Les brouillons mobiles restent locaux (hors ligne, sans donnée serveur) |
| Ajouter des images / sondages à une pensée | Oui | Non | ⏳ | |
| Rédiger et publier un article | Oui (Studio) | Non | 🔁 | La rédaction longue reste sur le Studio créateur (web) ; le tiroir mobile pointe vers le Studio. Aucun éditeur d'article dans l'app |
| Brouillons et gestion des articles | Oui (Studio) | Non | 🔁 | Même raison : côté auteur sur le Studio |

## 6. Réponses et commentaires (synthèse)

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Fils de pensées (ancêtres, réponses, « voir plus ») | Oui | Oui | ✅ | |
| Composer une réponse dans un fil | Oui | Oui | ✅ | |
| Commentaires d'articles et réponses | Oui | Oui | ✅ | Ajouté en cette passe |
| Like et signalement de commentaire | Oui / Oui | Non / Oui | 🟡 | Signalement ajouté, like encore absent |

## 7. Notifications

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Centre d'activité (notifications) | Oui | Oui | ✅ | Fusionné avec les messages sur natif |
| Tout marquer comme lu | Oui | Oui | ✅ | |
| Filtres par type de notification | Oui | Non | 🟡 | API accepte `filter`, l'écran mobile ne l'expose pas encore |
| Notifications push natives | Oui (web/email) | Non | ⏳ | Les préférences push sont enregistrées, mais aucun jeton push n'est enregistré ni envoyé (pas de `expo-notifications`) |

## 8. Messages

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Liste des conversations | Oui | Oui | ✅ | |
| Fil de discussion, envoi, accusé de lecture | Oui | Oui | ✅ | |
| Mise à jour temps réel | Oui | Non | 🔁 | Mobile : rafraîchissement par polling toutes les 4 s (économie batterie, pas de Realtime Supabase) |
| Pièces jointes / médias | Oui (selon messagerie) | Non | ⏳ | Messages texte uniquement |

## 9. Profil et abonnement aux publications

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Profil public (bannière, avatar, bio, stats) | Oui | Oui | ✅ | |
| Suivre / ne plus suivre une publication | Oui | Oui | ✅ | |
| Compte privé : demande d'abonnement | Oui | Oui | ✅ | Ajouté : bouton « Demandé », acceptation/refus dans Confidentialité |
| Onglets Pensées / Articles du profil | Oui | Oui | ✅ | Ajouté : Articles via `/v1/users/{username}/articles` |
| Listes abonnés / abonnements | Oui | Oui | ✅ | Écran dédié |
| Modifier le profil (nom, bio, avatar, bannière, localisation) | Oui | Oui | ✅ | Upload via `/api/upload` modéré |
| Masquer / bloquer / signaler un compte | Oui | Oui | ✅ | Ajouté : appels API réels + feuille de signalement |
| S'abonner à une offre payante / soutenir une publication | Oui | Non | ⏳ | Paiements et abonnements payants non branchés sur mobile |
| Liste dédiée des publications suivies | Oui | Partiel | 🟡 | Accessible via l'onglet « Suivi » du fil, pas d'annuaire dédié |
| Créer / gérer une publication média | Oui (Studio) | Non | 🔁 | Gestion côté Studio web |

## 10. Bibliothèque

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Signets d'articles | Oui | Oui | ✅ | Onglet « Sauvegardés » |
| Surlignages | Oui | Oui | ✅ | Onglet « Surlignages », actions par surlignage |
| Historique de lecture | Oui | Oui | ✅ | Écran dédié, 14 derniers jours dédupliqués |
| Export / liseuse EPUB | Oui | Non | ⏳ | Voir section 15 |

## 11. Brouillons

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Brouillons de pensées | Oui | Oui | ✅ | Ajouté : persistants, listés dans le composer, suppression |
| Reprise après fermeture de l'app | Oui | Oui | ✅ | Stockés dans AsyncStorage (`qoe.compose.drafts`) |
| Brouillons multi-appareils | Oui | Non | 🔁 | Locaux à l'appareil, aucun envoi serveur |
| Brouillons d'articles | Oui (Studio) | Non | 🔁 | Rédaction d'articles sur le Studio |

## 12. Réglages et préférences de notification

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Préférences e-mail / push par type d'événement | Oui | Oui | ✅ | Toggles enregistrés côté Go (l'envoi push natif reste à faire) |
| Consentement mesure d'audience | Oui | Oui | ✅ | Ajouté dans Confidentialité : refus local immédiat + `PATCH /v1/settings/consent` |
| Profil et interactions (visibilité, mentions, likes, contenus sensibles) | Oui | Oui | ✅ | |
| Mots masqués | Oui | Oui | ✅ | |
| Utilisateurs bloqués / masqués | Oui | Oui | ✅ | |
| Demandes d'abonnement en attente | Oui | Oui | ✅ | Ajouté dans Confidentialité |
| Apparence (thème, taille du texte) | Oui | Oui | ✅ | |
| Langue (FR / EN) | Oui | Oui | ✅ | |
| Compte, mot de passe, 2FA, sessions | Oui | Oui | ✅ | |
| Export des données, suppression du compte | Oui | Oui | ✅ | |

## 13. Signalement

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Signaler une pensée | Oui | Oui | ✅ | Feuille motivée ajoutée (avant : `reason: other` sans détail) |
| Signaler un article | Oui | Oui | ✅ | Ajouté depuis le lecteur |
| Signaler un compte | Oui | Oui | ✅ | Ajouté depuis le menu du profil |
| Signaler un commentaire | Oui | Oui | ✅ | Ajouté dans les commentaires d'article |
| Motifs + détails (500 car. max) | Oui | Oui | ✅ | 5 motifs : spam, harcèlement, haine, désinformation, autre |
| Recours / appel après modération | Oui | Non | ⏳ | Lien support dans Réglages ; pas de suivi d'appel in-app |

## 14. Pages légales et statut

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Sommaire des documents légaux | Oui (`hi`) | Oui | ✅ | Ajouté : `GET /v1/legal?locale=xx` |
| Lecture d'un document légal | Oui (`hi`) | Oui | 🔁 | Ouvert dans le navigateur intégré vers la page publique `hi` : source unique, version à jour et traduite, pas de duplication du rendu markdown |
| État du service en direct | Oui (`hi /statut`) | Oui | ✅ | Sonde `/healthz` depuis l'appareil + rafraîchissement auto |
| Page publique de statut | Oui | Oui | ✅ | Ouverte dans le navigateur intégré |
| Support & recours | Oui | Oui | ✅ | Lien depuis les Réglages et l'écran légal |

## 15. Export EPUB

| Fonction | Web | Mobile | Statut | Note |
|---|---|---|---|---|
| Export / génération EPUB (ebooks) | Oui | Non | ⏳ | Non branché sur mobile ; les actions ebooks existent côté SDK web (`actions/ebooks`). À prévoir si la lecture hors-ligne devient prioritaire |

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
- **Suite séparée de `pnpm e2e`** (core web) pour ne pas alourdir la CI existante ;
  le script `e2e:mobile-web` permet de l'ajouter à un job dédié.
- **Trois corrections découvertes par ces tests** :
  1. les imports racine `@qoe/config` dans le mobile évaluaient `parseEnv()` côté navigateur ;
     ils passent par les sous-chemins `@qoe/config/content-limits`, `@qoe/config/roles` et
     `@qoe/schemas` (exports ajoutés) ;
  2. la route `/status` est réservée par Metro sur le web Expo : l'écran est servi sur
     `/service-status` ;
  3. l'API Go n'autorisait pas l'origine `http://localhost:8081` : le port Expo web est
     ajouté aux origines de dev (`devAppPorts`).

## Reste à faire, par ordre d'usage

1. **Édition d'articles et gestion des brouillons d'articles** : à garder sur le Studio web
   (choix assumé) ; le mobile doit au minimum renvoyer proprement vers le Studio.
2. **Connexion** : OAuth Google/Apple, magic link et mention CGU à l'inscription.
3. **Notifications push natives** (jetons Expo, permission, envoi) et filtres du centre d'activité.
4. **Monétisation** : abonnements payants aux publications, paiements, portefeuille.
5. **Commentaires** : likes sur les commentaires ; **composer** : images et sondages.
6. **Explorer** : tendances/hashtags et pagination complète des résultats.
7. **EPUB / ebooks** : export et lecture hors-ligne.
8. **Messages** : temps réel et pièces jointes.
9. **Brouillons** : synchronisation multi-appareils si le besoin est confirmé.
10. **Signalement** : suivi des recours et appels de modération dans l'app.
