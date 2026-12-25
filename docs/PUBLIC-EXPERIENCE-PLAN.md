# Expérience publique : bannière, « Quoi de neuf », états utiles

Plan vivant du chantier « petites choses importantes » côté visiteur et habitué.
Dernière mise à jour : décembre 2026.

## Diagnostic

| Sujet | Ce qui existe déjà | Ce qui manquait |
| --- | --- | --- |
| Bannière d'annonce en haut des pages | `packages/ui/src/notifications/InvertedCurveBanner.tsx`, annonce globale servie par `apps/api/internal/modules/home` et éditée dans `apps/admin` (`BroadcastAnnouncementConsole`) | Pas de date de publication, pas de lien vers un détail, fermeture peu claire, couleurs codées en dur, absente sur `hi` et `tenants` |
| Page publique « Quoi de neuf » | Aucune | Historique des versions lisible par tous, sur `hi` et `core` |
| Première visite / onboarding | `/onboarding` dans `core`, choix des thèmes et centres d'intérêt dans les réglages | Pas de parcours d'accueil guidé depuis la page publique |
| États vides et chargement | `EmptyState` partagé, squelettes et états de chargement dans la plupart des écrans | Recherche, notifications et fil sans action de sortie ; textes peu utiles |
| Pages d'erreur | `error.tsx` sur `core`, `not-found.tsx` sur `core`, `hi`, `studio`, `tenants` | Pas de frontière d'erreur sur `hi` et `tenants`, pas de lien de signalement |
| Maintenance / hors ligne | `offline-store` dans `core`, pages d'erreur génériques | Pas de page publique « hors ligne » dédiée ni de page de maintenance pilotée |
| E-mails transactionnels | Gabarits et envois dans `apps/api/internal/comms` et `workers` | Ton et cohérence à revoir (hors périmètre de cette passe) |
| Statut public et incident | Sonde `/healthz` de l'API | Aucune page publique ni bandeau de panne |
| Cookies et traceurs | Bannière de consentement sur `core` et `studio` | Absente sur `hi` et `tenants` |
| SEO et partage | `metadata`, Open Graph sur `core`, sitemaps `core`/`hi`, `robots.txt` | « Quoi de neuf » et `statut` absents des sitemaps et des liens de pied de page |
| Accessibilité et performances | Anneau de focus partagé, audit UI (`pnpm ui:audit`), `arch:audit` | Bannière sans rôle ni libellés accessibles complets ; contrastes et images de partage à vérifier au cas par cas |
| Signaler un bug | `/support` sur `core`, `hi` et `tenants` | Aucun lien direct depuis les pages d'erreur |

## Construit

- **Bannière d'annonce** : jetons du thème au lieu de couleurs codées en dur, date de publication lisible, lien « En savoir plus » vers `/quoi-de-neuf` par défaut, fermeture mémorisée, `role="status"` et libellés traduits. Affichée dans `core` (fixe), `hi` et `tenants` (dans le flux).
- **Date d'annonce** : ajoutée au modèle Go (`GLOBAL_ANNOUNCEMENT`), au DTO admin (format `AAAA-MM-JJ`, défaut aujourd'hui UTC) et au formulaire d'administration avec aperçu et lien par défaut.
- **« Quoi de neuf »** : contenu versionné dans `packages/config/src/changelog.ts` (copie FR/EN par entrée), rendu partagé `WhatsNewView` dans `@qoe/ui`, routes publiques `/quoi-de-neuf` sur `hi` et `core`, entrées de sitemap et liens de pied de page.
- **Contenu public défensif** : `packages/config/src/announcement.ts` lit l'annonce publique sans jamais faire échouer le rendu.
- **État du service** : page publique `/statut` sur `hi`, sonde `/healthz` avec délai maximal, états « tous les services répondent », « dégradé » et « indisponible ».
- **Erreurs** : frontières `error.tsx` sur `hi` et `tenants`, lien « Signaler un problème » ajouté aux erreurs `core`, `hi` et `tenants`.
- **États vides** : recherche sans résultat avec action « Effacer la recherche », notifications vides avec action « Explorer les publications », fil et signets avec actions.
- **Cookies** : bannière de consentement partagée montée sur `hi`.
- **Traductions** : nouvelles chaînes extraites et traduites en anglais (`messages/en.po`, `messages/fr.po`).
- **Registre UI** : écrans `marketing-quoi-de-neuf` et `reader-quoi-de-neuf` ajoutés via `ui:pack --generate`.

## Vérifications

- `pnpm typecheck` : 25/25 paquets verts.
- `pnpm lint` : 25/25 paquets verts.
- Compilations Next.js : `@qoe/hi`, `@qoe/core`, `@qoe/tenants`, `@qoe/admin` vertes.
- Tests ciblés : `@qoe/config` (132), `@qoe/ui` (bannière, Quoi de neuf, notifications), `@qoe/hi` (statut), `@qoe/core` (recherche, erreurs), `@qoe/admin` (actions d'annonce).
- Go : `go build ./...`, `gofmt` propre, `TestHomeGlobalAnnouncement` et les tests admin d'annonce verts. `TestHomePublicEndpoints` échoue sur une contrainte de clé étrangère de son jeu de données, hors de cette modification.
- `pnpm guard:i18n`, `pnpm arch:audit`, `node scripts/ui-pack.mjs --check` : verts.
- `pnpm ui:audit` : corrigé (bouton natif et espacement recopié remis dans le contrat).

## Comment voir

- `/quoi-de-neuf` sur `hi` et `core` : historique des nouveautés.
- `/statut` sur `hi` : état public du service.
- Bannière : publier une annonce dans la console admin (avec date et lien), ou consulter le rendu existant sur `core`, `hi`, `tenants`.
- États vides : recherche sans résultat sur `core/search`, notifications sans contenu sur `core/notifications`.

## Ce qui reste

- Parcours d'accueil guidé pour la première visite (thème, centres d'intérêt, découverte) côté sites publics.
- Relecture du ton et de la cohérence des e-mails transactionnels.
- Bannière de consentement aux cookies à déployer sur `tenants` (et vérification des traceurs réellement chargés).
- Page « hors ligne » et page de maintenance pilotables depuis l'administration.
- Bandeau d'incident en cours relié à la page `/statut` (actuellement l'annonce globale joue ce rôle).
- Audit d'accessibilité et de performance sur les pages publiques (contrastes, images de partage, Core Web Vitals).
- Tests de bout en bout des parcours visiteur (non présents dans le dépôt à ce jour).
