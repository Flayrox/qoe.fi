# Dette UI — plan vivant (2026-12-07)

Mémoire de la campagne ouverte après F902. La checklist d’audit garde les
preuves (`docs/AUDIT-CHECKLIST.md`) ; ce fichier garde les **décisions**, la
**carte des métriques** et l’**ordre des vagues**. À lire avant de reprendre.

## État

| Lot                       | Commit      | Effet                                                                               |
| ------------------------- | ----------- | ----------------------------------------------------------------------------------- |
| V0 — gardes               | `b03bb8952` | 7 compteurs ajoutés, `ui-budget.json` 18 → 25 métriques                             |
| V1a — `!` redondants      | `f0bde657f` | 616 `!` retirés sur 247 contrôles `auto`, plafond 1 438 → 822                       |
| V1b — tailles arbitraires | `c96f2f74f` | 1 232 `text-[Npx]` → `type-size-*`, 0 déplacement de ligne                          |
| Build                     | `90cf40538` | `@lingui/swc-plugin` 6.7.1 ; Next 16.5.0 recompile                                  |
| V3a — couches             | `300c62d1b` | 143 `z-*` → `z-base…z-modal`, 203 → 63                                              |
| V3b — surfaces média      | `bd895f97b` | 222 classes → `on-media`/`paper`/`scrim`, 292 → 70                                  |
| V4a — verrou de scroll    | `48e92b4bf` | hook à compteur, 3 surcouches, 9 → 0                                                |
| V4b — voiles/wrappers     | `1cb3a7fea` | 10 `role="presentation"`, 33 → 22                                                   |
| V4c — cibles réelles      | `6eda1973e` | `Pressable` + 4 rangées de cases, 22 → 13                                           |
| V4d — typeahead           | `e1d827cb0` | listbox + `aria-activedescendant`, 4 tests de parcours                              |
| V4e — carte article       | `d7b4c59e4` | lien-overlay : 1 navigation par activation, 13 → 11                                 |
| V4f — consolidation       | `30c344388` | suites core réalignées, 20 échecs → 0                                               |
| V4g — preuve navigateur   | `f78e000b4` | overlay `z-0` → `z-raised`, 6 tests Chromium                                        |
| V4h — garde a11y          | `973b1a3f4` | axe sur 2 cas réels, WCAG 2.5.3 corrigé (mention, réponse, repartage)               |
| V4i — tiroir tenant       | `7e04956bf` | dialogue nommé, focus/Échap rendus, axe ouvert, 7 parcours clavier, géométrie figée |

## Décisions prises (déléguées, 2026-12-07)

1. **Typographie : deux axes, pas un.**
   - `type-control-*` = taille **+** interligne (densité d’un contrôle).
   - `type-size-*` = taille **seule** (l’exact équivalent de `text-[Npx]`).
     C’est l’axe de migration sans risque : aucun `line-height` ajouté.
   - L’échelle s’arrête à **10 px** (`--text-micro`). 9 px et 11,5 px sont des
     exceptions nommées dans la checklist, pas un pas de plus.
2. **Média : tokens dédiés** (`--on-media`, `--paper`, `--scrim`) plutôt que
   `text-white` / `bg-black` : un overlay est une surface, pas une couleur de
   palette. Fait en F905, à valeur identique.
3. **Couches : échelle unique** (`--layer-*`) pour remplacer les 203 `z-*`
   littéraux. Vérifier d’abord que Tailwind v4 génère bien l’utilitaire avant
   de migrer (sinon les couches disparaissent en silence).
4. **Cadence : 2–3 lots par passe de vérification**, un commit par lot. La
   preuve est structurelle (diff jeton par jeton, idempotence du codemod) plus
   `typecheck` + lint + tests ciblés. Le build/visuel ne se paie que si le lot
   change un rendu ou un parcours.

## Carte des métriques (`ui-budget.json`, plafonds figés)

| Métrique             | Sens | Où elle mord                                               |
| -------------------- | ---: | ---------------------------------------------------------- |
| `autoWithoutSpacing` |  166 | reliquat F902, apps                                        |
| `importantUtilities` |  822 | apps + `packages/ui` hors primitives, commentaires retirés |
| `arbitraryTextSizes` |  251 | `text-[Npx]` restants (Stage, 9/11,5/15/17 px)             |
| `paletteClasses`     |   70 | `text-black`, couleurs d'état, Stage                       |
| `hardcodedZIndex`    |   63 | Stage, `z-[…]`, `z-60`                                     |
| `clickableDivs`      |   11 | cas structurels restants                                   |
| `manualScrollLock`   |    0 | `useBodyScrollLock`                                        |

Les métriques d’origine (boutons/inputs/selects/tables bruts, overlays,
primitives locales, `copiedControlSpacing`, moteurs) restent inchangées.

## Vagues restantes

| Vague | Contenu                                                                                        | Garde                               | Preuve                                          |
| ----- | ---------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------- |
| V2    | `type-size-*` sur 11/10/12/13 px ; 15/17/11,5 px arbitrés au cas                               | `arbitraryTextSizes`                | diff exact (même `font-size`), build + grep CSS |
| V3    | Couches (F904) et surfaces média (F905) faites ; restent 70 classes (text-black, états, Stage) | `paletteClasses`                    | captures lightbox/landing, grep 0               |
| V4    | `<div onClick>` → `Button`/`Dialog`, verrous de scroll                                         | `clickableDivs`, `manualScrollLock` | 3 parcours clavier Playwright                   |
| V5    | 6 réf. visuelles core/admin                                                                    | `visual.yml` élargi                 | `e2e:visual`                                    |

## Angles morts assumés

- **Aucune référence visuelle core/admin** : `visual.yml` ne couvre que le Lab
  et `apps/studio`. Tant que V5 n’est pas fait, un lot de classes se prouve par
  équivalence structurelle, pas par capture.
- **OpenAPI → TS** : `packages/sdk/src/types.ts` et `client.ts` sont manuels ;
  aucun garde ne détecte une dérive avec le spec Go.
- **Bundle** : `arch-budget.json` ne contient que `asUnknownMax` ; aucune
  limite de first-load JS.
- **a11y** : `axe-core` (via `@axe-core/playwright`) scanne trois surfaces du banc
  (`tests/browser`) sur WCAG 2.1 A/AA + structure : carte article, dialogue
  partagé (ouvert), tiroir tenant (ouvert, cf. F914). Restent hors scan :
  `KnownLikers` (arbitrage produit ouvert — déclencheurs focusables dans une
  surface cliquable), l’éditeur de blocs et le composeur de pensées. Un cas
  coûte une entrée dans `CASES`, et pour une surface repliée le geste qui l’ouvre.
- **Stage / mobile** : hors périmètre (pause totale), y compris pour ces lots.

## Blocages connus (hors UI, ne pas oublier)

- **Build réparé** (`90cf40538`) : `@lingui/swc-plugin` 6.7.1 (au lieu de 6.6.0)
  accepte le `swc_core` de Next 16.5.0. `pnpm --filter @qoe/hi build` est vert, et
  le CSS du build contient bien `.type-size-xs` / `.type-size-micro`.
- **Zone native en pause** : `@qoe/mobile#typecheck` et `@qoe/brand#typecheck`
  échouent sur `react-native` sans déclarations (TS7016/TS1109). Hors périmètre
  (L26), laissé tel quel ; `turbo typecheck --filter=!@qoe/mobile
--filter=!@qoe/brand` → 23/23.

## Commandes

```bash
pnpm ui:audit            # 25 métriques, plafonds versionnés
pnpm ui:catalog --check  # inventaire du Lab identique au scan
pnpm test:scripts        # tests du scanner et des harnais
pnpm typecheck
```
