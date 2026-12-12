// =====================================================================
// 📐 contract.ts — le vocabulaire commun des primitives @qoe/ui
// =====================================================================
// 📖 Tout ce qui est ici est partagé par les 29 primitives. Rien de
//    spécifique à un composant : si une décision ne concerne qu'un seul
//    composant, elle vit dans son dossier.
//
// 🎯 La règle qui fait tenir l'ensemble : un composant ne décide jamais
//    d'une couleur, d'un rayon ou d'une taille. Il CHOISIT dans ce
//    contrat, qui lit lui-même les tokens de `@qoe/theme`.
//
//    Conséquence concrète : changer `--radius-button` change les 29
//    composants ; changer `--control-h-md` change leur densité ; personne
//    n'a besoin d'aller dans les écrans.
// =====================================================================

/**
 * Intention sémantique. `neutral` est le défaut, jamais une couleur.
 *
 * `brand` = le vermillon de la maison ; `vivid` = le même orange poussé
 * d'un cran (actions qu'on veut voir, jamais des alertes). `danger` et
 * `success` sont des états, pas des accents : ils ne servent pas à décorer.
 */
export type Tone = 'neutral' | 'brand' | 'vivid' | 'danger' | 'success';

/**
 * Poids visuel du composant.
 * `solid` = action principale, `soft` = action courante, `outline` = action
 * secondaire posée sur une surface, `ghost` = action de barre d'outils,
 * `link` = action texte qui hérite de la typographie ambiante (dans une
 * phrase, une ligne de commentaire, une légende) sans imposer hauteur,
 * padding ni taille de police.
 */
export type Variant = 'solid' | 'soft' | 'outline' | 'ghost' | 'link';

/**
 * Densité. 4 pas, alignés sur l'échelle `--control-h-*` du thème.
 * Pas de `xl` : au-delà de 36 px, ce n'est plus un contrôle mais un CTA,
 * et un CTA doit être un cas explicite, pas une taille de plus.
 */
export type Size = 'xs' | 'sm' | 'md' | 'lg';

/**
 * Raisons de ne prendre aucun padding du contrat.
 *
 * Un contrôle `auto` qui n'a pas de pas de densité doit dire **pourquoi** :
 *
 * - `flush` : le contrôle est posé sur sa bordure ou son soulignement
 *   (`p-0`, `border-b`, champ transparent dans une ligne de texte) ;
 * - `inset` : le padding horizontal vient d'une classe asymétrique
 *   (`pl-9`, `pl-11 pr-14`), qu'aucun pas de densité ne sait exprimer ;
 * - `free` : forme libre — CTA sur mesure, carte, rangée pleine largeur,
 *   cible à dimension imposée — dont les classes portent tout le gabarit.
 *
 * Ces trois valeurs n'émettent aucune classe. Elles existent pour que
 * l'absence de padding soit une décision nommée, et non une prop omise
 * (indistinguable d'un oubli, ce que le ratchet mesure). `ui:audit` compte
 * chaque raison à part : une poussée de `free` ne se cache pas dans un total
 * unique. Une raison ne vaut que pour `size="auto"` ; une densité garde son
 * padding.
 */
export const SPACING_REASONS = ['flush', 'inset', 'free'] as const;
export type SpacingReason = (typeof SPACING_REASONS)[number];
export type Spacing = Size | SpacingReason;

/** `true` quand `spacing` est un pas de densité, `false` pour une raison vide. */
export const isSpacingStep = (spacing: Spacing): spacing is Size =>
  !(SPACING_REASONS as readonly string[]).includes(spacing);

/**
 * Hauteur + typographie + gouttière interne, par taille.
 * Les valeurs viennent des tokens : `h-control-md` = `--control-h-md`.
 */
export const SIZE_CLASSES: Record<Size, string> = {
  xs: 'h-control-xs gap-1 px-2 type-control-xs',
  sm: 'h-control-sm gap-1.5 px-2.5 type-control-sm',
  md: 'h-control-md gap-1.5 px-3 type-control-md',
  lg: 'h-control-lg gap-2 px-3.5 type-control-lg',
};

/**
 * Champ de saisie (input, combobox, champ de couleur, zone de texte) :
 * hauteur, gouttière et typographie par densité. Le bouton et le champ
 * partagent les mêmes hauteurs, pas les mêmes paddings — un bouton a un
 * libellé centré, un champ a du texte qui commence au bord.
 */
export const FIELD_SIZES: Record<Size, string> = {
  xs: 'h-control-xs px-2 type-control-xs',
  sm: 'h-control-sm px-2.5 type-control-sm',
  md: 'h-control-md px-3 type-control-md',
  lg: 'h-control-lg px-3.5 type-control-lg',
};

/**
 * Espacement seul — la part de `SIZE_CLASSES`/`FIELD_SIZES` qu’un écran
 * recopiait à la main.
 *
 * Un contrôle en `size="auto"` choisit sa hauteur et sa typographie, mais son
 * rythme horizontal reste celui d’une densité. Sans ces échelles, chaque appel
 * recopiait `gap-1.5 px-3` : changer l’espacement de `md` ne touchait plus les
 * écrans. `spacing="md"` le redistribue depuis le contrat.
 *
 * Trois constantes littérales et non une dérivation : Tailwind lit des
 * littéraux dans le source, `[gap, px].join(' ')` ne produirait aucun CSS. Un
 * test (`primitives/__tests__/spacing.test.tsx`) vérifie qu’elles restent
 * exactement contenues dans `SIZE_CLASSES`, `FIELD_SIZES` et `TEXTAREA_SIZES`
 * — la dérive est détectée, pas espérée.
 */
export const CONTROL_SPACING: Record<Size, string> = {
  xs: 'gap-1 px-2',
  sm: 'gap-1.5 px-2.5',
  md: 'gap-1.5 px-3',
  lg: 'gap-2 px-3.5',
};

/** Espacement d’un champ : padding horizontal seul (pas de gouttière). */
export const FIELD_SPACING: Record<Size, string> = {
  xs: 'px-2',
  sm: 'px-2.5',
  md: 'px-3',
  lg: 'px-3.5',
};

/** Espacement d’une zone de texte : padding horizontal et vertical. */
export const TEXTAREA_SPACING: Record<Size, string> = {
  xs: 'px-2 py-1',
  sm: 'px-2.5 py-1.5',
  md: 'px-3 py-2',
  lg: 'px-3.5 py-2.5',
};

/**
 * Densité des éléments de liste (menu, options de sélecteur, de combobox).
 *
 * Un `size` qui ne change que le déclencheur ment : la liste s'ouvre à la
 * même hauteur, et un menu compact reste épais. Ces hauteurs suivent la
 * même échelle que les contrôles.
 */
export const MENU_SIZES: Record<Size, string> = {
  xs: 'min-h-6 px-1.5 type-control-xs',
  sm: 'min-h-7 px-2 type-control-sm',
  md: 'min-h-8 px-2 type-control-md',
  lg: 'min-h-9 px-2.5 type-control-lg',
};

/**
 * Largeur d'un panneau flottant (menu d'actions, liste de sélection).
 *
 * Trois contraintes, et il faut les trois :
 * - `w-max` : c'est le contenu qui décide. Un menu de trois mots courts
 *   n'a aucune raison de faire 224 px ; c'était le cas tant que le
 *   panneau avait un `min-w-56` codé en dur, si bien qu'un déclencheur
 *   `⋯` de 24 px ouvrait un panneau de 224 px.
 * - `min-w-[min(--trigger-width,14rem)]` : le panneau ne devient jamais
 *   plus étroit que son déclencheur — sinon la liste paraît décalée sous
 *   le bouton — mais on plafonne cette assise. Un champ pleine largeur
 *   (formulaire de réglages) ouvrait sinon une liste aussi large que lui,
 *   deux fois plus large que ses options.
 * - `max-w` : un libellé long tronque au lieu de pousser le panneau hors
 *   de l'écran. Le plafond suit `--available-width` quand react-aria le
 *   fournit (bords de fenêtre), avec un repli fixe.
 */
export const MENU_POPOVER_WIDTH =
  'w-max min-w-[min(var(--trigger-width),14rem)] ' +
  'max-w-[min(18rem,calc(var(--available-width)-0.75rem))]';

/**
 * Anneau de focus : identique partout, visible au clavier uniquement.
 * Un anneau qui diffère d'un composant à l'autre est le premier signe
 * d'un design system qui se délite.
 */
export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 ' +
  'focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** État désactivé, pour un `<button disabled>` comme pour un `aria-disabled`. */
export const DISABLED =
  'disabled:pointer-events-none disabled:opacity-50 ' +
  'aria-disabled:pointer-events-none aria-disabled:opacity-50';

/**
 * Icônes : elles suivent la densité du contrôle et ne cassent jamais
 * l'alignement du texte. On cible le `svg` **direct** plutôt que d'imposer
 * une prop `icon` — les composants restent composables
 * (`<Button><Plus />Ajouter</Button>`).
 *
 * Le 14 px par défaut vit dans `base.css` sous un `:where()` (spécificité 0) :
 * une classe explicite sur le SVG (`size-4`, `w-3`, `sm:w-[18px]`…) gagne
 * toujours. Un logo ou une icône enveloppée dans un `<div>` n'est donc plus
 * écrasé par le bouton. Les icônes composées gardent leur propre taille.
 */
export const ICON_SLOT = 'qoe-icon-slot [&>svg]:shrink-0';

/**
 * Échelle d'icônes — cinq pas, alignés sur les densités de contrôle.
 *
 * Une icône ne se dimensionne pas au hasard : `xs` (12 px) vit dans un
 * badge, `sm` (14 px) dans un bouton, `md` (16 px) dans un en-tête, `lg`
 * (20 px) dans un état vide, `xl` (24 px) dans une flèche de visionneuse.
 * Passer une classe `size-*` à la main est le premier signe d'un jeu
 * d'icônes qui se délite.
 */
export const ICON_SIZES = {
  xs: 'size-3',
  sm: 'size-3.5',
  md: 'size-4',
  lg: 'size-5',
  xl: 'size-6',
} as const;

export type IconSize = keyof typeof ICON_SIZES;

/**
 * La même échelle, appliquée aux SVG **directs** d'un bouton (`iconSize`).
 *
 * Écrit à la main, pas dérivé de `ICON_SIZES` : Tailwind lit les classes
 * dans le source, une concaténation `[&>svg]:${ICON_SIZES[size]}` ne
 * produirait aucun CSS. La spécificité (0,1,1) passe devant le 14 px du
 * contrat et devant une classe `size-*` portée par le SVG (0,1,0) : c'est
 * ce qui remplace les `[&_svg]:size-*` des points d'appel. Le sélecteur
 * reste `> svg` — un logo ou une icône composée garde sa taille.
 */
export const ICON_SLOT_SIZES = {
  xs: '[&>svg]:size-3',
  sm: '[&>svg]:size-3.5',
  md: '[&>svg]:size-4',
  lg: '[&>svg]:size-5',
  xl: '[&>svg]:size-6',
} as const satisfies Record<IconSize, string>;

/**
 * Épaisseur de trait unique. 1.5 est le réglage Lucide de la maison :
 * lisible à 14 px, sans graisse à 20 px. `strong` est réservé aux états
 * actifs, `hairline` aux icônes décoratives de grande taille.
 */
export const ICON_STROKE = {
  hairline: 1.25,
  regular: 1.5,
  strong: 1.75,
} as const;

/**
 * Surface d'un composant : c'est ici que se joue la cohérence des fonds.
 * `rounded-panel` lit `--radius-card`, `border-border` lit `--border`.
 */
export const SURFACE_BASE = 'rounded-panel border border-border bg-card text-card-foreground';
