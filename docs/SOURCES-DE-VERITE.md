# Sources de vérité et centralisation — qoe.fi

État au 2026-12-25. Ce document liste les vérités dupliquées ou divergentes
repérées dans le dépôt, tranche ce qui a été consolidé et fixe les règles pour
la suite. **Une règle métier n'existe qu'à un seul endroit ; elle est importée
depuis le bon paquet partagé ou lue depuis l'API Go.**

## 1. Règles de centralisation

1. **Règle métier / borne de contenu** : la source de vérité est **Go**
   (`apps/api/internal/antispam` et les constantes du module concerné). L'API
   l'expose au client (voir `GET /v1/home/config`, clé `CONTENT_LIMITS`) ; le
   client lit cette valeur, avec un repli explicite aligné sur
   `@qoe/schemas` (`CONTENT_LIMITS`).
2. **Validation de formulaire / schéma** : une seule définition dans
   `@qoe/schemas` (`limits.ts`, `common.ts`, `thought.ts`, `article.ts`,
   `moderation.ts`, `profile.ts`). `@qoe/config` et les apps importent ; on ne
   recopie pas un nombre (`10_000`, `40`, `24`, `96`…) dans un composant.
3. **Rôles et permissions** : comptes (`ROLES`, `ROLE_HIERARCHY`) dans
   `@qoe/config` ; média (`MEDIA_ROLES`, `MEDIA_ROLE_PERMISSIONS`, permissions
   `media:*`) dans `@qoe/auth/media`, en parité avec
   `apps/api/internal/permissions`. Une matrice de permissions ne se recopie
   jamais dans une app.
4. **Libellés d'interface** : le libellé mis en forme pour l'utilisateur reste
   dans l'app ou le composant partagé (Lingui), mais les **clés et la liste des
   valeurs** viennent du paquet partagé. Un endonyme de langue vit dans
   `LANGUAGE_LABELS` (`@qoe/config`).
5. **Dates et nombres** : passer par `@qoe/formatters` (`formatDate`,
   `formatDateTime`, `formatTransactionDate`, `formatCount`…). Pas de
   `toLocaleDateString` / `Intl.DateTimeFormat` recopié dans une page, sauf
   format produit documenté et testé.
6. **Listes de données partagées entre TS et Go** (ex. domaines d'e-mails
   jetables) : une seule source versionnée (ici le TS dans
   `packages/moderation`), un miroir Go **généré** par script, et un test de
   parité qui échoue si les deux divergent.
7. **Pagination** : `LIMITS.DEFAULT_PAGE_SIZE` / `LIMITS.MAX_PAGE_SIZE`
   (`@qoe/config`, issus de `@qoe/schemas`), utilisés par `@qoe/sdk`.
8. **Routes, origines, URLs légales** : `@qoe/config` (`routes.ts`,
   `domain-hub.ts`, `legal.ts`). Aucune concaténation d'hôte ou de route à la
   main dans un composant.

### Vérifier avant de merger une nouvelle valeur

- Chercher la valeur ou le libellé dans tout le dépôt
  (`code_search`) avant de le créer.
- Ajouter le test qui prouve que deux consommateurs lisent la même définition
  (parité de listes, import de constante, parseur avec repli).
- Mettre à jour ce document si un doublon est laissé en place (avec la raison
  et le risque).

## 2. Carte des doublons repérés

| # | Vérité | Fichiers concernés | Risque | État |
| - | ------ | ------------------ | ------ | ---- |
| 1 | Matrice des permissions média (`ROLE_DEFAULT_PERMS`) recopiée dans le studio alors que `MEDIA_ROLE_PERMISSIONS` existe dans `@qoe/auth/media` | `apps/studio/src/app/(creator)/media/media-studio-logic.ts`, `packages/auth/src/media.ts`, `apps/api/internal/permissions` | **Règle de sécurité appliquée différemment** : `viewer` recevait `media:view_analytics` côté studio mais aucune permission côté auth/Go ; l'UI proposait une permission non accordée | **Consolidé** : le studio importe `MEDIA_ROLE_PERMISSIONS` ; libellé `subscribers:import_request` ajouté ; test de parité |
| 2 | Liste des domaines d'e-mails jetables en TS et en Go | `packages/moderation/src/email/disposable-domains.ts`, `apps/api/internal/emailguard/disposable.go` | **Incohérence de règle** : un domaine ajouté côté web ne bloquait pas côté API (et inversement) | **Consolidé** : source TS unique, miroir Go généré (`scripts/sync-disposable-domains.mjs`), test de parité Go |
| 3 | Bornes de contenu recopiées dans `LIMITS` (config), les schémas Zod et Go (`antispam`) | `packages/schemas/src/{thought,article,profile,moderation,common}.ts`, `packages/config/src/constants.ts`, `apps/api/internal/antispam/antispam.go` | **Validation différente** entre client et API (ex. une borne modifiée d'un côté seulement) | **Consolidé côté TS** : `@qoe/schemas/CONTENT_LIMITS` unique ; `@qoe/config` et les schémas le lisent. Go expose ses bornes via `CONTENT_LIMITS` dans `/v1/home/config` ; parseur client + repli ajouté |
| 4 | `MAX_PAGE_SIZE` / `DEFAULT_PAGE_SIZE` recopiés dans le SDK | `packages/sdk/src/actions/utils/pagination.ts`, `packages/config/src/constants.ts`, `apps/api/internal/middleware/middleware.go` | Page tronquée ou refusée différemment selon le client | **Consolidé côté TS** : le SDK lit `LIMITS` ; bornes Go documentées |
| 5 | Endonymes de langues recopiés dans le footer de la vitrine | `apps/hi/src/components/layout/Footer.tsx`, `packages/config/src/constants.ts` | **Incohérence d'affichage** si une langue est ajoutée (`ALL_LANGUAGES`) sans le footer | **Consolidé** : `LANGUAGE_LABELS` dans `@qoe/config`, consommé par le footer |
| 6 | Formatage date/heure recopié dans plusieurs écrans admin, core, studio, hi, mobile et ui (`toLocaleDateString`, `toLocaleString`, `Intl.DateTimeFormat`) | `apps/{admin,core,studio,hi,mobile}/**`, `packages/ui/src/**` | **Incohérence d'affichage** (options, locale, fuseau) et formats qui dérivent | **Consolidé** : `formatDate`/`formatDateTime` dans `@qoe/formatters` ; toutes les apps migrées (seules exceptions documentées : `calendar.tsx` `data-day` technique, formats UTC déterministes de `@qoe/config`, `ServiceMessageView.tsx` en cours chez un autre agent) |
| 7 | Libellés de rôle utilisateur (`Lecteur`, `Créateur`, `Administrateur`, `Super administrateur`) recopiés | `apps/core/src/app/(reader)/settings/SettingsPageClient.tsx`, `apps/mobile/src/app/settings/account.tsx`, `apps/studio/.../media/join/page.tsx` (rôles `admin/editor/writer` divergents), `packages/config/src/constants.ts` (`ROLES` sans `admin`) | **Incohérence d'affichage** ; le join média affichait « Membre » pour `owner`/`viewer` | **Consolidé** : `ACCOUNT_ROLES`/`getAccountRole` dans `@qoe/config` (identifiants, clés i18n, libellés de repli) lus par core et mobile ; join média lit `ROLE_LABELS` du studio ; test `roles.test.ts` |
| 8 | Rôles d'invitation de collaboration (`PRIMARY_AUTHOR`, `CO_AUTHOR`, `EDITOR`, `CONTRIBUTOR`, …) et libellés recopiés | `apps/studio/src/features/editor/components/{CollaborationInviteLinks,ArticleAttributionEditor}.tsx`, `apps/studio/src/app/(creator)/collaborate/join/page.tsx` | **Incohérence d'affichage** (libellé ou rôle accepté différent entre création et adhésion) | **Consolidé** : `COLLABORATION_ROLES`, `COLLABORATION_INVITE_ROLES`, `collaborationRoleLabel` dans `@qoe/config` ; adaptateur i18n unique `apps/studio/src/features/editor/lib/collaboration-roles.ts` ; tests studio et config |
| 9 | Limite d'affichage du compositeur (`500`) vs borne API (`10 000`) | `packages/schemas/src/limits.ts`, `apps/api/internal/antispam/antispam.go`, `apps/api/internal/modules/posts/{create,handler}.go`, `packages/sdk/src/actions/feed/index.ts`, compositeurs core/mobile | **Validation différente** entre client et API | **Consolidé** : `PENSEE_CHAR_LIMIT = 500` (TS) et `MaxPenseeChars = 500` (Go), exposé comme `penseeCharLimit` dans `CONTENT_LIMITS`, refus serveur « Une pensée ne peut pas dépasser 500 caractères. », compositeurs web/mobile et SDK lisent la constante / la config serveur ; articles inchangés ; tests de parité Go/TS |
| 10 | Statuts et libellés de files admin (modération, recours, support, campagnes, imports, notifications) chacun dans leur composant | `apps/admin/src/app/(admin)/admin/**` | Faible : périmètres différents, mais typographie et statuts proches | **Laissé** (pas de doublon strict identifié) |
| 11 | Compatibilité de fuseau des dates de facturation | `@qoe/formatters` (`Europe/Paris`), écrans admin/campagnes en fuseau local | Affichage possiblement différent selon le poste pour les transactions | **Laissé** : les dates de facturation passent déjà par `formatTransactionDate` |
| 12 | Libellés d'erreur / messages de validation en français recopiés entre Zod et Go | `packages/schemas`, `apps/api/internal/antispam` | Faible : texte différent d'un canal à l'autre (UI vs API) | **Laissé** : les codes d'erreur Go sont stables, les schémas Zod plus tôt |
| 13 | Listes de valeurs d'enum dupliquées entre `@qoe/config` (`ContentVisibility`, `POST_VISIBILITY`) et les types Go/SQL | `packages/config/src/constants.ts`, `apps/api/internal/**`, `apps/api/sql/schema` | Moyen : ajout d'une valeur oubliée d'un côté | **Laissé** : grands enums SQL/Go, nécessite une génération dédiée |
| 14 | Statuts/metadata de fonctionnalités ou de rôles admin (libellés dans le cockpit) | `apps/admin/src/lib/admin-*`, `apps/api/internal/modules/admin/**` | Faible : les libellés sont propres à la console française | **Laissé** (documenté) |

## 3. Reste à faire

- Exceptions de dates assumées : `packages/ui/src/ui/calendar.tsx` (`data-day`
  technique), `packages/config/src/{announcement,changelog}.ts` (formats UTC
  déterministes sans dépendance à `@qoe/formatters`),
  `apps/studio/src/features/editor/lib/datetime.ts` (`currentTimeZoneLabel`
  technique), `packages/ui/src/content/ServiceMessageView.tsx` (fichier en
  cours chez un autre agent).
- Brancher `parseServerContentLimits` dans les autres formulaires au fur et à
  mesure (les compositeurs web et mobile le lisent déjà ; le parseur et la clé
  API sont prêts pour les futurs formulaires).
- Envisager un générateur d'enums partagés Go/TS/SQL pour les grands enums
  (`ContentVisibility`, statuts) si le besoin se confirme.

## 4. Fichiers de référence

- Bornes TS : `packages/schemas/src/limits.ts`
- Limites config : `packages/config/src/constants.ts`
- Seuils serveur exposés : `apps/api/internal/modules/home/service.go`
  (`PublicContentLimits`), `apps/api/internal/antispam/antispam.go`
- Parseur client : `packages/config/src/content-limits.ts`
- Rôles/permissions : `packages/config/src/constants.ts`,
  `packages/config/src/roles.ts`, `packages/auth/src/media.ts`
- Formatage : `packages/formatters/src/dates.ts`
- Domaines jetables : `packages/moderation/src/email/disposable-domains.ts`,
  `scripts/sync-disposable-domains.mjs`,
  `apps/api/internal/emailguard/disposable_parity_test.go`
