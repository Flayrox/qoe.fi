# Dette UI — plan vivant (2026-12-07)

Mémoire de la campagne ouverte après F902. La checklist d’audit garde les
preuves (`docs/AUDIT-CHECKLIST.md`) ; ce fichier garde les **décisions**, la
**carte des métriques** et l’**ordre des vagues**. À lire avant de reprendre.

## État

| Lot | Commit | Effet |
| --- | --- | --- |
| V0 — gardes | `b03bb8952` | 7 compteurs ajoutés, `ui-budget.json` 18 → 25 métriques |
| V1a — `!` redondants | `f0bde657f` | 616 `!` retirés sur 247 contrôles `auto`, plafond 1 438 → 822 |
| V1b — tailles arbitraires | `c96f2f74f` | 1 232 `text-[Npx]` → `type-size-*`, 0 déplacement de ligne |

## Décisions prises (déléguées, 2026-12-07)

1. **Typographie : deux axes, pas un.**
   - `type-control-*` = taille **+** interligne (densité d’un contrôle).
   - `type-size-*` = taille **seule** (l’exact équivalent de `text-[Npx]`).
     C’est l’axe de migration sans risque : aucun `line-height` ajouté.
   - L’échelle s’arrête à **10 px** (`--text-micro`). 9 px et 11,5 px sont des
     exceptions nommées dans la checklist, pas un pas de plus.
2. **Média : tokens dédiés** (`--color-on-media`, `--color-scrim`) plutôt que
   `text-white` / `bg-black` : un overlay est une surface, pas une couleur de
   palette. À implémenter en V3.
3. **Couches : échelle unique** (`--layer-*`) pour remplacer les 203 `z-*`
   littéraux. Vérifier d’abord que Tailwind v4 génère bien l’utilitaire avant
   de migrer (sinon les couches disparaissent en silence).
4. **Cadence : 2–3 lots par passe de vérification**, un commit par lot. La
   preuve est structurelle (diff jeton par jeton, idempotence du codemod) plus
   `typecheck` + lint + tests ciblés. Le build/visuel ne se paie que si le lot
   change un rendu ou un parcours.

## Carte des métriques (`ui-budget.json`, plafonds figés)

| Métrique | Sens | Où elle mord |
| --- | ---: | --- |
| `autoWithoutSpacing` | 166 | reliquat F902, apps |
| `importantUtilities` | 822 | apps + `packages/ui` hors primitives, commentaires retirés |
| `arbitraryTextSizes` | 251 | `text-[Npx]` restants (Stage, 9/11,5/15/17 px) |
| `paletteClasses` | 292 | `text-white`, `bg-black`… |
| `hardcodedZIndex` | 203 | `z-10…50`, `z-[…]` |
| `clickableDivs` | 33 | `<div onClick>` sans rôle |
| `manualScrollLock` | 9 | `document.body.style.overflow` |

Les métriques d’origine (boutons/inputs/selects/tables bruts, overlays,
primitives locales, `copiedControlSpacing`, moteurs) restent inchangées.

## Vagues restantes

| Vague | Contenu | Garde | Preuve |
| --- | --- | --- | --- |
| V2 | `type-size-*` sur 11/10/12/13 px ; 15/17/11,5 px arbitrés au cas | `arbitraryTextSizes` | diff exact (même `font-size`), build + grep CSS |
| V3 | `--color-on-media`/`--color-scrim`, `--layer-*` | `paletteClasses`, `hardcodedZIndex` | captures lightbox/landing, grep 0 |
| V4 | `<div onClick>` → `Button`/`Dialog`, verrous de scroll | `clickableDivs`, `manualScrollLock` | 3 parcours clavier Playwright |
| V5 | 6 réf. visuelles core/admin | `visual.yml` élargi | `e2e:visual` |

## Angles morts assumés

- **Aucune référence visuelle core/admin** : `visual.yml` ne couvre que le Lab
  et `apps/studio`. Tant que V5 n’est pas fait, un lot de classes se prouve par
  équivalence structurelle, pas par capture.
- **OpenAPI → TS** : `packages/sdk/src/types.ts` et `client.ts` sont manuels ;
  aucun garde ne détecte une dérive avec le spec Go.
- **Bundle** : `arch-budget.json` ne contient que `asUnknownMax` ; aucune
  limite de first-load JS.
- **a11y** : pas d’`axe-core` dans le repo ; seuls des parcours clavier
  manuels couvrent les overlays.
- **Stage / mobile** : hors périmètre (pause totale), y compris pour ces lots.

## Blocages connus (hors UI, ne pas oublier)

- **`pnpm build` est cassé** depuis le bump Next 16.5.0 (`9d712c68c`) :
  `@lingui/swc-plugin` 6.6.0 est bâti pour un `swc_core` antérieur (35), et les
  384 erreurs SWC tombent sur toutes les pages. Conséquence : pas de build Next,
  pas de matrice de routes fiable, pas de capture visuelle. Le CSS de ce lot a
  donc été prouvé par compilation Tailwind directe (`@tailwindcss/node`), pas
  par un build d'app.
- **`@qoe/mobile#typecheck` échoue** : `react-native/index.js` est parsé comme du
  TypeScript (TS1109/TS1005). Préexistant, L26 en pause ; les 24 autres tâches
  passent (`turbo run typecheck --filter=!@qoe/mobile` → 24/24).

## Commandes

```bash
pnpm ui:audit            # 25 métriques, plafonds versionnés
pnpm ui:catalog --check  # inventaire du Lab identique au scan
pnpm test:scripts        # tests du scanner et des harnais
pnpm typecheck
```
