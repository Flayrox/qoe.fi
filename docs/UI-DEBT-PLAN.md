# Dette UI — plan vivant (2026-12-09)

Mémoire de la campagne ouverte après F902. La checklist d’audit garde les
preuves (`docs/AUDIT-CHECKLIST.md`) ; ce fichier garde les **décisions**, la
**carte des métriques** et l’**ordre des vagues**. À lire avant de reprendre.

La vitrine publique (`hi.qoe.fi/ui` et `/projects`) a son propre plan :
`docs/UI-SITE-PLAN.md`. Elle dérive ses chiffres de ce chantier ; elle ne le
remplace pas.

## État

| Lot                       | Commit      | Effet                                                                                                                             |
| ------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| V0 — gardes               | `b03bb8952` | 7 compteurs ajoutés, `ui-budget.json` 18 → 25 métriques                                                                           |
| V1a — `!` redondants      | `f0bde657f` | 616 `!` retirés sur 247 contrôles `auto`, plafond 1 438 → 822                                                                     |
| V1b — tailles arbitraires | `c96f2f74f` | 1 232 `text-[Npx]` → `type-size-*`, 0 déplacement de ligne                                                                        |
| Build                     | `90cf40538` | `@lingui/swc-plugin` 6.7.1 ; Next 16.5.0 recompile                                                                                |
| V3a — couches             | `300c62d1b` | 143 `z-*` → `z-base…z-modal`, 203 → 63                                                                                            |
| V3b — surfaces média      | `bd895f97b` | 222 classes → `on-media`/`paper`/`scrim`, 292 → 70                                                                                |
| V4a — verrou de scroll    | `48e92b4bf` | hook à compteur, 3 surcouches, 9 → 0                                                                                              |
| V4b — voiles/wrappers     | `1cb3a7fea` | 10 `role="presentation"`, 33 → 22                                                                                                 |
| V4c — cibles réelles      | `6eda1973e` | `Pressable` + 4 rangées de cases, 22 → 13                                                                                         |
| V4d — typeahead           | `e1d827cb0` | listbox + `aria-activedescendant`, 4 tests de parcours                                                                            |
| V4e — carte article       | `d7b4c59e4` | lien-overlay : 1 navigation par activation, 13 → 11                                                                               |
| V4f — consolidation       | `30c344388` | suites core réalignées, 20 échecs → 0                                                                                             |
| V4g — preuve navigateur   | `f78e000b4` | overlay `z-0` → `z-raised`, 6 tests Chromium                                                                                      |
| V4h — garde a11y          | `973b1a3f4` | axe sur 2 cas réels, WCAG 2.5.3 corrigé (mention, réponse, repartage)                                                             |
| V4i — tiroir tenant       | `7e04956bf` | dialogue nommé, focus/Échap rendus, axe ouvert, 7 parcours clavier, géométrie figée                                               |
| V7a — thème               | `54ca2d9c1` | `--paper-foreground`, `z-consent`/`z-critical`/`z-top`                                                                            |
| V7b — hors Stage          | `4d4b3a0a1` | cinq métriques à 0 hors Stage ; 43 contrôles `auto` au contrat                                                                    |
| V7c — mesure              | `3b84db1a3` | le compteur `!` ignore les assertions TypeScript et la prose                                                                      |
| V7d — budget              | `86f2aa2b7` | six plafonds figés après le lot                                                                                                   |
| V7e — primitives          | `285e92196` | tailles et couleurs du contrat alignées ; 0 valeur arbitraire dans `packages/ui`                                                  |
| V7f — audit               | `7cf33c741` | clavier de `KnownLikers` rendu, 5 icônes `auto` finies, 111 → 106                                                                 |
| V7g — navigateur          | `1ce46511f` | cibles 24/28 px mesurées ; aperçu d'image (`fill`) et CMS traductions (catalogues + pluriés ICU, `53bf757df`/`98625def9`) réparés |
| V8 — espacement déclaré   | `07ce78ad8` | 106 → 0 : 48 pas du contrat, 58 `spacing="none"` nommés ; `Spacing = Size ou 'none'`                                              |
| V9 — sortie de secours    | `3108bc2a6` | `spacing="none"` compté : `spacingNone` figé à **59**, 26 métriques                                                               |
| V10 — raisons nommées     | ce lot      | 59 `none` → **35 `flush`**, **3 `inset`**, **21 `free`** ; 3 compteurs, 28 métriques                                              |

## Décisions prises

1. **Typographie : deux axes, pas un.**
   - `type-control-*` = taille **+** interligne (densité d’un contrôle).
   - `type-size-*` = taille **seule** (l’exact équivalent de `text-[Npx]`).
     C’est l’axe de migration sans risque : aucun `line-height` ajouté.
   - Le plancher reste **10 px** (`--text-micro`). Les 9 px, 7,5 px et 11,5 px
     hors Stage ont été alignés sur l’échelle le 2026-12-09, apps **et**
     primitives ; les valeurs fractionnaires du Stage restent des exceptions
     hors périmètre.
2. **Média : tokens dédiés** (`--on-media`, `--paper`, `--scrim`, et
   `--paper-foreground` depuis V7a) plutôt que `text-white` / `bg-black`.
   `--paper` est blanc dans les deux thèmes : son encre est un token, pas une
   couleur de palette.
3. **Couches : échelle unique** (`--layer-*`) pour remplacer les littéraux
   `z-*`. Elle couvre les besoins réels au-dessus de `toast` : consentement
   (70), critique (100), accueil (1000). Aucune valeur intermédiaire.
4. **Cadence : 2–3 lots par passe de vérification**, un commit par lot. La
   preuve est structurelle (diff jeton par jeton, idempotence du codemod) plus
   `typecheck` + lint + tests ciblés. Le build/visuel ne se paie que si le lot
   change un rendu ou un parcours.

## Carte des métriques (`ui-budget.json`, plafonds figés)

| Métrique             | Sens | Sens restant                                                               |
| -------------------- | ---: | -------------------------------------------------------------------------- |
| `autoWithoutSpacing` |    0 | tout contrôle `auto` déclare son espacement : un pas, ou une raison nommée |
| `spacingFlush`       |   35 | posé sur une bordure : `p-0`, `border-b`, champ transparent                |
| `spacingInset`       |    3 | padding asymétrique venu d’une classe (`pl-9`, `pl-11 pr-14`)              |
| `spacingFree`        |   21 | forme libre : CTA, carte, rangée, cible à dimension imposée                |
| `importantUtilities` |  529 | Stage uniquement                                                           |
| `arbitraryTextSizes` |  133 | Stage uniquement                                                           |
| `paletteClasses`     |    2 | Stage uniquement                                                           |
| `hardcodedZIndex`    |   20 | Stage uniquement (les `packages/ui` n’en ont plus)                         |
| `clickableDivs`      |    6 | 3 dans le Stage + 3 surfaces structurelles nommées                         |
| `manualScrollLock`   |    0 | `useBodyScrollLock`                                                        |
| `unusedPrimitives`   |    9 | primitives du contrat jamais montées hors Lab, arbitrage « ne rien faire » |

Les métriques d’origine (boutons/inputs/selects/tables bruts, overlays,
primitives locales, `copiedControlSpacing`, moteurs) restent inchangées.

## Lot du 2026-12-09 — dette hors Stage soldée

Cinq métriques ne comptent plus aucun site hors du Stage.

- **`!important` : 65 → 0.** 61 utilitaires réels (icônes rendues à
  `iconSize` ou à leur classe simple, deux boutons de l’éditeur admin passés
  en `size="auto"`, cases à cocher sans `!`). Les 4 autres étaient des faux
  positifs : trois assertions TypeScript (`post.repost!`) et un mot de prose
  (`Basta!`) ; V7c exige un tiret dans le jeton mesuré.
- **Tailles arbitraires : 118 → 0.** Alignement sur l’échelle :
  7,5–10,5 px → `type-size-micro` ; 11–11,5 → `type-size-xs` ; 12–12,5 →
  `type-size-sm` ; 13–13,5 → `type-size-md` ; 14 → `type-size-lg` ;
  15–16 → `text-base` ; 17–18 → `text-lg` ; 20–21 → `text-xl` ; 23 →
  `text-2xl` ; 34 → `text-4xl`. Écart assumé de 1 à 2,5 px sur les valeurs
  fractionnaires et les grands titres (7,5 → 10 = 2,5 px).
- **Palette : 68 → 0.** `bg-white` → `bg-paper`, `text-white` →
  `text-on-media`, `bg-black` → `bg-scrim`, `text-black` sur papier →
  `text-paper-foreground`, `fill-red/yellow/green-500` →
  `destructive`/`highlight`/`success`.
- **Couches : 43 → 0.** 10/20/30/40/50 → `z-raised`/`z-sticky`/`z-drawer`/
  `z-overlay`/`z-modal` ; 60 → `z-toast` ; 65/70/80 → `z-consent` ;
  100/110/150 → `z-critical` ; 999999 → `z-top`. Les primitives de
  `packages/ui` suivent la même échelle (mêmes valeurs). Une exception
  volontaire : `TenantHeader` passe de 50 à `z-sticky` (20), pour rester sous
  le tiroir et les surcouches qui doivent le couvrir.
- **Contrat aligné (V7e).** `packages/ui/src` ne contient plus aucune taille
  arbitraire (`text-[Npx]`) ni couleur de palette brute : onglets, `kbd`,
  pagination, pastilles, en-têtes de section, nuanciers et devtools sont sur
  `type-size-*`/`text-*`, `on-media`/`scrim`. Écarts visibles assumés :
  `section-header` h1 22 → 20, `stat` 22 → 20, `kbd`/`badge`/`tag` 10,5 → 10.
- **Divs cliquables : 3 surfaces réelles → 0 hors exceptions.** L’image de
  `ThoughtBody`, la rangée de `MinimalSidebarDrawer` et la drop zone
  d’`articles-client` passent à `Pressable` ou à un bouton réel. Les deux
  entrées de `KnownLikers` étaient inertes (`onOpenLikersList` jamais fourni) :
  la conversion a révélé une régression clavier (profils sortis du tab order),
  corrigée en V7f — la rangée redevient un conteneur et « et N autres » est le
  seul contrôle.

Preuves : `pnpm ui:audit` exit 0 (25 métriques, marge 0) ;
`pnpm ui:catalog --check` ✔ ; `pnpm test:scripts` 154/154 ; typecheck
`--force` 23/23 et `@qoe/ui` seul ; `pnpm --filter @qoe/hi build` exit 0, et
le CSS produit contient `z-consent`, `z-critical`, `z-top`,
`text-paper-foreground`, `fill-highlight`, `stroke-highlight`.

**Vérifié au navigateur le 2026-12-09 (F918).** Sur le stack local (core,
admin, GoTrue relayé) : `Supprimer le brouillon` et `Réinitialiser` mesurent
24×24 (icône 14), les cinq contrôles d’image du composeur 28×28 (icône 14),
`Supprimer ce livre` 24×24 (icône 14) et les contrôles de note 24×24 (icône
12). Aucun débordement horizontal. Le passage a révélé deux pannes : aperçu
d’image sans dimensions (`fill` ajouté) et CMS de traduction qui recevait les
tableaux Lingui au lieu de chaînes (aplatis avant le merge). `pnpm
e2e:visual` n’a pas été rejoué.

**Surcharge client (2026-12-09).** Le provider charge `staticData` avant le premier rendu
(les macros ne s’abonnent pas au contexte), le singleton SSR reçoit le même catalogue via
`initI18n`, et le compilateur ICU est explicite en production. Preuve navigateur : surcharge
plurielle `2pLjfi` enregistrée depuis l’admin, puis re-rendue par un vote client
(`13 VOTES-CLIENT-PLUS` → `14 VOTES-CLIENT-PLUS`), reset restauré. Le formateur des messages
compilés vit dans `packages/i18n/src/compiled.ts`. Les cinq cibles restent à 24/28 px, sans
débordement.

## Reliquat `size="auto"` — soldé en V8

Le lot a ramené 43 contrôles au contrat (puis 5 en V7f). La boîte est exacte
quand l’icône fait 16 px ; une icône 14 px gagne 2 px, et les boutons `p-0`
passent à 24 px :

- bouton icône carré à padding uniforme `p-1`/`p-1.5`/`p-2` → `size`
  `xs`/`sm`/`md` + `shape="icon"` (24/28/32 px : exact à 16 px, +2 px à
  14 px ; un `p-0` passe à 24 px, soit +8 à +12) ;
- action texte `p-0` sans fond ni bordure → `variant="link"`.

Les 106 restants (admin 50, core 30, studio 17, hi 7, tenants 2) étaient des
formes que la densité ne peut pas exprimer. Trois familles, et c’est la règle
d’exception :

1. **champ/zone inline** (`p-0`, `border-0`, `bg-transparent`) : le contrôle
   doit ressembler à son texte ;
2. **CTA sur mesure** (`px-4 py-2`, `px-6 py-3`, `rounded-xl`, ombre) : la
   forme est le design, pas une densité ;
3. **carte/rangée actionnable** (`w-full`, `flex-col`, `p-3+`, `text-left`) ou
   **pastille à dimension imposée** (`h-10 w-10`, `h-24 w-24`, `aspect-square`).

Un `size="auto"` ajouté hors de ces familles est une régression : la densité
du contrat doit suffire.

## Lot V8 — l’espacement est déclaré, plus hérité (2026-12-09)

Les 106 formes libres ne pouvaient pas toutes prendre un pas : une moitié n’a
pas de padding du tout (champ inline, cible superposée, rangée pleine
largeur), l’autre est un CTA ou une carte hors échelle. Le compteur ne
mesurait donc plus un oubli possible, mais une **absence de déclaration** —
indistinguable d’une omission.

- **`Spacing = Size | 'none'`** dans `contract.ts` : `none` n’émet aucune
  classe, il déclare que zéro padding est la décision (rangée pleine largeur,
  cible superposée, champ posé sur une bordure). Une densité garde son
  padding : `none` ne vaut que pour `size="auto"`.
- **48 sites prennent un pas** (écart ≤ 2,5 px par côté, précédent F917) :
  `px-4 py-2 gap-1.5` → `lg` (−0,5), `p-3` → `md` avec `py-3` conservé,
  `px-5`/`px-6` → `lg` (−1,5 / −2,5), `px-1.5 py-1` → `xs` (+0,5).
- **58 sites prennent `none`** et gardent leurs classes : `p-0`/`px-0`
  (champs à soulignement, onglets, case native, champ fichier masqué), inset
  asymétrique (`pl-9`, `pl-11 pr-14`), cible à dimension imposée
  (`h-10 w-10`, `aspect-square`), et `gap-3`/`gap-4` qu’aucun pas n’exprime.

Preuves : `pnpm ui:audit` exit 0 (`autoWithoutSpacing` **0**) ; `pnpm
typecheck` 25/25 ; `pnpm test` 25 tâches vertes (ui 777, studio 686, core
476, admin 196, sdk 258, tenants 63, hi 21, mobile 206, theme 18) ; `pnpm
lint` 25/25 ; `pnpm test:scripts` 154/154 ; `pnpm ui:catalog --check` ✔.
**Non vérifié au navigateur** : les écarts sont ≤ 2,5 px par côté, mais aucun
rendu n’a été ouvert.

Deux tests périmés par la migration typographique V7e sont corrigés au
passage : `ReadingPreferences` attendait `text-[20px]` et
`ArticleCardShadowMutations` `text-[17px]` — ils attendent `text-xl` /
`text-lg`. Les deux étaient rouges avant ce lot.

## Exceptions nommées (hors Stage)

- **3 `<div onClick>` structurels**, volontairement non convertis :
  `ZoomableLightbox` (surface de pan/zoom, pas une action),
  `BlockWrapper` (sélection d’éditeur contenant des `IconButton` focusables),
  `NodeRenderer` (conteneur de nœuds dont les enfants peuvent être
  interactifs). Les convertir imbriquerait des contrôles dans une surface
  cliquable.
- **2 `<details>` légitimes** : FAQ d’aide (`help-center`) et section de
  conformité repliée (`ComplianceLifecycle`). Ils fonctionnent sans JS.
- **9 primitives jamais montées** : `accordion`, `annotation-mark`, `card`,
  `combobox/autocomplete`, `dialog/list-dialog`, `pagination`, `stepper`,
  `surface`, `toolbar`. Arbitrage « ne rien faire » écrit plus bas.
- **Stage** : 529 `!`, 133 tailles, 2 couleurs, 20 couches, 3 cliquables,
  3 overlays faits main, 9 fichiers de surcharge. Hors périmètre par décision.

## Adoption du contrat — 9 primitives jamais montées (2026-12-08)

Le ratchet ne mesurait que `src/ui/` (héritage) : son compteur « primitives
jamais importées » affichait **0** alors que neuf modules du contrat
(`src/primitives/`) n’étaient montés par aucun écran, seulement par le Lab.
La mesure couvre désormais les deux couches, plafond figé à **9** dans
`ui:audit`. Le Lab reste exclu du compte : il rend chaque primitive par
construction, donc l’inclure rendrait le garde décoratif — un usage compté
est un usage produit.

**Arbitrage du 2026-12-08 : ne rien faire, neuf fois.** Le plafond reste à 9
et interdit d'en ajouter ; chaque primitive est un candidat sérieux, mais
chacune demanderait un lot visuel ou une décision produit qu'aucun écran ne
réclame aujourd'hui :

| Primitive         | Décision      | Raison                                                                                                                                       |
| ----------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `card`            | ne rien faire | aucun écran ne réimplémente la forme du contrat ; les conteneurs sont des `<div>` sur mesure — migrer est un lot visuel, pas un remplacement |
| `accordion`       | ne rien faire | la FAQ publique est un `<details>` natif : il fonctionne sans JS et reste indexable                                                          |
| `annotation-mark` | ne rien faire | les marks produit passent par `mark-skin` (même CSS que le lecteur) ; la primitive est un doublon                                            |
| `autocomplete`    | ne rien faire | le typeahead du composeur suit déjà le motif listbox (`aria-activedescendant`, V4d)                                                          |
| `list-dialog`     | ne rien faire | aucun parcours n'ouvre de modale à liste                                                                                                     |
| `pagination`      | ne rien faire | fils en pagination serveur/infinie, aucun sélecteur de page                                                                                  |
| `stepper`         | ne rien faire | aucun parcours à étapes (l'onboarding est un formulaire unique)                                                                              |
| `surface`         | ne rien faire | trop générique pour remplacer un conteneur sans changer le rendu ; aucun site d'appel évident                                                |
| `toolbar`         | ne rien faire | la barre de l'éditeur admin est un composant métier, et Stage est en pause                                                                   |

## Menus natifs — soldés (2026-12-08)

Les **huit** menus et panneaux `<details>/<summary>` du studio et de l'admin
sont remplacés : cinq menus d'actions par `@qoe/ui/dropdown` (flèches, Échap,
clic extérieur, retour du focus viennent de react-aria) et trois panneaux de
réglages par `@qoe/ui/ui/popover` (dialogue nommé, Échap, focus rendu).

`articles-client.tsx` (2 panneaux), `article-list-row.tsx` (1 menu),
`GridView.tsx` (1 panneau), `WorkTable.tsx` (2 menus), `triage-board.tsx`
(2 menus). Il reste deux `<details>` légitimes (FAQ d'aide, section de
conformité repliée) et celui de Stage, hors périmètre.

## Icônes de bouton — `iconSize` remplace les `!` (2026-12-08)

110 icônes portaient `w-3! h-3!` (ou 3,5/4) dans un `<Button>` : 220
surcharges `!important` retirées, la taille vient désormais de
`Button.iconSize` (échelle `ICON_SIZES`, spécificité du contrat).

Le lot du 2026-12-09 a retiré les 61 dernières occurrences hors Stage. Les 529
restantes sont toutes dans Stage : icônes en template literal, icônes
imbriquées et icônes hors bouton (badges, en-têtes). Le compteur ne peut pas
les mécaniser sans nommer chaque site.

## Vagues restantes

| Vague | Contenu                                                                                   | Garde                               | Preuve                                                         |
| ----- | ----------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
| V2    | Tailles `text-[Npx]` hors Stage : **fait** (118 → 0)                                      | `arbitraryTextSizes`                | échelle figée, écart 1–2,5 px documenté                        |
| V3    | Couches et palette hors Stage : **fait** (43 + 68 → 0)                                    | `paletteClasses`, `hardcodedZIndex` | CSS compilé contient les nouveaux utilitaires                  |
| V4    | `<div onClick>` → `Button`/`Dialog` : **fait** sauf 3 surfaces structurelles              | `clickableDivs`, `manualScrollLock` | conversion structurelle ; parcours V4c/V4d non rejoués sur V7b |
| V5    | 6 réf. visuelles core/admin                                                               | `visual.yml` élargi                 | `e2e:visual`                                                   |
| V11   | `AdminField` : gabarit étiquette + contrôle + aide (~100 `<label>` recopiés dans l'admin) | à créer                             | lot visuel, passe navigateur obligatoire                       |
| V6    | 9 primitives jamais montées hors Lab : arbitrage « ne rien faire » écrit                  | `unusedPrimitives`                  | plafond 9 conservé, Lab exclu                                  |

**V11 — `AdminField` (planifié le 2026-12-10, non commencé).** L'admin
recopie le bloc `label` + `Input`/`Textarea` + aide : 103 `<label>` mesurés,
dont 27 dans `FrontendCMS.tsx` et 13 dans `LegalCMS.tsx`. Le studio a déjà
`StudioField` ; l'admin n'a pas d'équivalent. Contrainte mesurée en R145 :
un `<label for>` ne peut pas nommer un `Select` (son déclencheur est un
`<button>`), donc le composant rend un `<span>` et passe le nom par
`aria-label`. Les écrans n'ont pas tous le même style d'étiquette : c'est un
lot visuel, à faire en deux temps (composant + 2 écrans, puis passe
navigateur, puis le reste). Décision d'attente demandée par l'utilisateur le
2026-12-10.

## Angles morts assumés

- **Aucune référence visuelle core/admin** : `visual.yml` ne couvre que le Lab
  et `apps/studio`. Tant que V5 n’est pas fait, un lot de classes se prouve par
  équivalence structurelle, pas par capture. Le lot du 2026-12-09 n’a pas
  ouvert de navigateur : les écarts de 1–2,5 px sont assumés, pas vus.
- **`size="auto"`** : le scanner ne distingue pas une forme libre d’un
  contrôle recopié. Les 106 restants sont classés par la règle ci-dessus, à
  relire quand une nouvelle famille apparaît.
- **OpenAPI → TS** : `packages/sdk/src/types.ts` et `client.ts` sont manuels ;
  aucun garde ne détecte une dérive avec le spec Go.
- **Bundle** : `arch-budget.json` ne contient que `asUnknownMax` ; aucune
  limite de first-load JS.
- **a11y** : `axe-core` scanne trois surfaces du banc (`tests/browser`) sur
  WCAG 2.1 A/AA + structure : carte article, dialogue partagé (ouvert), tiroir
  tenant (ouvert). `KnownLikers` est revenu à une ligne non interactive avec
  profils focusables, mais reste hors scan ; l’éditeur de blocs et le
  composeur de pensées aussi. `MinimalSidebarDrawer` garde un défaut
  pré-existant : ses liens (et maintenant ses rangées `Pressable`) restent
  focusables quand le tiroir est fermé (`-translate-x-full`, pas `inert`).
- **Stage / mobile** : hors périmètre (pause totale), y compris pour ces lots.

## Blocages connus (hors UI, ne pas oublier)

- **Build réparé** (`90cf40538`) : `@lingui/swc-plugin` 6.7.1 accepte le
  `swc_core` de Next 16.5.0. `pnpm --filter @qoe/hi build` est vert après V7b,
  et le CSS contient les nouveaux tokens de couleur et de couche.
- **Zone native** : `@qoe/mobile#typecheck` et `@qoe/brand#typecheck` sont
  verts (`--force`, 2/2, mesuré le 2026-12-09). L26 reste en pause par
  décision, plus par blocage technique.
- **Checklist alignée (F917)** : les lignes UI de `docs/AUDIT-CHECKLIST.md`
  (frontière, F902, F903, F917) portent les valeurs mesurées. Le fichier porte
  toujours le WIP DNS non lié ; sa section e2e n'a pas été touchée.

## Lot V9 — `none` n’est plus une sortie gratuite (2026-12-10)

Le lot V8 a soldé `autoWithoutSpacing` (106 → 0), mais `spacing="none"` a
créé un angle mort : un contrôle peut désormais écrire `none` sur chaque
nouveau site et rester « déclaré ». Le compteur ne peut donc plus
redescendre, et l’exception devient la règle.

La métrique **`spacingNone`** compte les balises qui déclarent
`spacing="none"` (ou `spacing={'none'}`), commentaires retirés, sur les apps
**et** les composants partagés hors primitives — le même périmètre que
`autoWithoutSpacing`. Plafond figé à la mesure du jour : **59**.

- `none` ne se paie plus : le 60ᵉ site casse `pnpm ui:audit`.
- La sortie est de choisir un pas `xs|sm|md|lg`, ou de nommer l’exception
  dans `docs/AUDIT-CHECKLIST.md` (padding nul voulu, inset asymétrique,
  cible à dimension imposée, `gap-3`/`gap-4` hors échelle).
- Le compte est exact au site près : le bilan du lot V8 annonçait 58, le
  scanner en lit **59** (une ligne de plus dans `FrontendCMS.tsx` que le
  décompte du sous-agent).

Preuves : `pnpm ui:audit` exit 0, 26 métriques, `spacingNone` 59/59 ;
plafond relâché à 58 → exit 1 (le ratchet mord). Aucun site modifié, donc
rien à regarder au navigateur.

Depuis le lot V10, `none` n’existe plus : les mêmes 59 sites déclarent
`flush`, `inset` ou `free`, comptés séparément.

## Lot V10 — trois raisons nommées remplacent `none` (2026-12-10)

Le lot V9 a figé `spacing="none"` à 59, mais un plafond unique mélangeait
trois dettes différentes : un champ posé sur sa bordure, un inset
asymétrique, et un CTA à forme libre. Le code ne disait pas laquelle, et une
poussée de la troisième famille ne se voyait pas dans le total.

`Spacing = Size | 'flush' | 'inset' | 'free'` :

- `flush` — le contrôle est posé sur sa bordure ou son soulignement (`p-0`,
  `border-b`, champ transparent dans une ligne) : **35** sites ;
- `inset` — le padding horizontal vient d’une classe asymétrique (`pl-9`,
  `pl-11 pr-14`), qu’aucun pas de densité ne sait exprimer : **3** sites ;
- `free` — forme libre : CTA sur mesure, carte, rangée pleine largeur, cible
  à dimension imposée : **21** sites.

Aucune de ces valeurs n’émet de classe : le rendu ne change pas, donc rien à
regarder au navigateur. `isSpacingStep()` remplace le test `!== 'none'` dans
les trois primitives, et `ui:audit` compte chaque raison à part
(`spacingFlush`, `spacingInset`, `spacingFree`) : **28 métriques**.

Preuves : `pnpm ui:audit` exit 0, 28 métriques, 35/3/21 ; `pnpm test` suite
`@qoe/ui` verte (les trois raisons ne posent rien) ; `pnpm typecheck` et
`pnpm lint` verts.

## Commandes

```bash
pnpm ui:audit            # 28 métriques, plafonds versionnés
pnpm ui:catalog --check  # inventaire du Lab identique au scan
pnpm test:scripts        # tests du scanner et des harnais
pnpm typecheck
```
