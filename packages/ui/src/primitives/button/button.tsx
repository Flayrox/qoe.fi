'use client';

import {
  Children,
  cloneElement,
  forwardRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  type Ref,
} from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@qoe/utils/cn';

import {
  CONTROL_SPACING,
  DISABLED,
  FOCUS_RING,
  ICON_SLOT,
  ICON_SLOT_SIZES,
  SIZE_CLASSES,
  isSpacingStep,
  type IconSize,
  type Size,
  type Spacing,
  type Tone,
  type Variant,
} from '../contract';

/**
 * Matrice variante × ton.
 *
 * Volontairement écrite à la main plutôt que générée : chaque case a été
 * choisie pour son contraste réel, et une génération automatique produirait
 * des combinaisons illisibles (`solid` + `success` sur fond clair, etc.).
 * Toute nouvelle case doit être vérifiée dans les deux thèmes.
 */
const SURFACES: Record<Variant, Record<Tone, string>> = {
  solid: {
    neutral: 'bg-foreground text-background hover:bg-foreground/90',
    brand: 'bg-primary text-primary-foreground hover:bg-primary/90',
    vivid: 'bg-brand-vivid text-brand-vivid-foreground hover:bg-brand-vivid/90',
    danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
    success: 'bg-success text-success-foreground hover:bg-success/90',
  },
  soft: {
    neutral: 'bg-secondary text-secondary-foreground hover:bg-secondary/70',
    brand: 'bg-primary/10 text-primary hover:bg-primary/15',
    vivid: 'bg-brand-vivid/15 text-brand-vivid-strong hover:bg-brand-vivid/20',
    danger: 'bg-destructive/10 text-destructive-text hover:bg-destructive/15',
    success: 'bg-success/15 text-success-text hover:bg-success/25',
  },
  outline: {
    neutral: 'border border-border bg-transparent text-foreground hover:bg-secondary',
    brand: 'border border-primary/40 bg-transparent text-primary hover:bg-primary/10',
    vivid:
      'border border-brand-vivid/50 bg-transparent text-brand-vivid-strong hover:bg-brand-vivid/10',
    danger:
      'border border-destructive/40 bg-transparent text-destructive-text hover:bg-destructive/10',
    success: 'border border-success/40 bg-transparent text-success-text hover:bg-success/10',
  },
  ghost: {
    neutral: 'bg-transparent text-foreground hover:bg-secondary',
    brand: 'bg-transparent text-primary hover:bg-primary/10',
    vivid: 'bg-transparent text-brand-vivid-strong hover:bg-brand-vivid/10',
    danger: 'bg-transparent text-destructive-text hover:bg-destructive/10',
    success: 'bg-transparent text-success-text hover:bg-success/10',
  },
  link: {
    neutral: 'text-muted-foreground hover:text-foreground',
    brand: 'text-primary hover:text-primary/80',
    vivid: 'text-brand-vivid-strong hover:text-brand-vivid',
    danger: 'text-destructive-text hover:text-destructive-text/80',
    success: 'text-success-text hover:text-success-text/80',
  },
};

export interface ButtonStyleOptions {
  variant?: Variant;
  tone?: Tone;
  /**
   * `auto` : aucune hauteur, padding, typographie ni `nowrap` imposés.
   *
   * Une action de barre d'outils porte souvent ses propres `px-*`, `text-*`
   * et `gap-*` ; elle n'a besoin ni de la hauteur de contrôle, ni de
   * `font-medium`, ni de l'interlignage du bouton. C'est ce que les écrans
   * neutralisaient avec `h-auto!`, `[font-size:inherit]!`,
   * `[font-weight:inherit]!` et `leading-[inherit]!`.
   */
  size?: Size | 'auto';
  /** Espacement seul d’une densité (padding + gouttière), sans hauteur ni
   *  typographie, ou une raison de ne rien poser (`flush`/`inset`/`free`) —
   *  voir `ButtonProps.spacing` pour la règle complète. */
  spacing?: Spacing;
  /** Ignoré par `link` et `auto` : sans hauteur contractuelle, il n'y a pas
   *  de carré à poser. */
  shape?: 'default' | 'icon';
  block?: boolean;
  iconSize?: IconSize;
  className?: string;
}

/**
 * Les classes d'un bouton, sans le rendu.
 *
 * Utile quand le bouton doit être fourni par un autre moteur : les triggers
 * de react-aria (MenuTrigger, Select) exigent leur propre `<Button>` pour
 * recevoir la presse et le clavier. On garde alors exactement la même peau,
 * sans dupliquer la matrice variante × ton.
 */
export function buttonClasses({
  variant = 'soft',
  tone = 'neutral',
  size = 'md',
  spacing,
  shape = 'default',
  block = false,
  iconSize,
  className,
}: ButtonStyleOptions = {}) {
  // Une action texte n'est pas un bouton compact : elle vit dans une phrase,
  // une ligne de commentaire ou une légende. Elle hérite donc de la
  // typographie du parent (taille, graisse, interlignage) et ne reçoit ni
  // hauteur de contrôle, ni padding, ni `whitespace-nowrap`. Sans cette
  // variante, chaque écran neutralisait la peau du bouton à coups de
  // `h-auto!`, `[font-size:inherit]!` et `whitespace-normal!` — des dizaines
  // de fichiers au moment du lot.
  if (variant === 'link') {
    return cn(
      'inline-flex select-none items-center justify-start gap-1 text-left whitespace-normal',
      'rounded-sm transition-colors duration-150',
      SURFACES.link[tone],
      FOCUS_RING,
      DISABLED,
      ICON_SLOT,
      iconSize && ICON_SLOT_SIZES[iconSize],
      block && 'w-full',
      className
    );
  }

  if (size === 'auto') {
    return cn(
      'inline-flex select-none items-center justify-center',
      'rounded-control transition-colors duration-150',
      spacing && isSpacingStep(spacing) && CONTROL_SPACING[spacing],
      SURFACES[variant][tone],
      FOCUS_RING,
      DISABLED,
      ICON_SLOT,
      iconSize && ICON_SLOT_SIZES[iconSize],
      block && 'w-full',
      className
    );
  }

  return cn(
    'inline-flex select-none items-center justify-center whitespace-nowrap',
    'rounded-control font-medium transition-colors duration-150',
    SIZE_CLASSES[size],
    // Après la densité : à valeurs différentes, tailwind-merge garde celle-ci.
    spacing && isSpacingStep(spacing) && CONTROL_SPACING[spacing],
    shape === 'icon' && 'aspect-square px-0',
    SURFACES[variant][tone],
    FOCUS_RING,
    DISABLED,
    ICON_SLOT,
    iconSize && ICON_SLOT_SIZES[iconSize],
    block && 'w-full',
    className
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Poids visuel. Défaut `soft` : l'action courante, pas l'action principale. */
  variant?: Variant;
  /** Intention. Défaut `neutral` — la couleur est un choix, pas un défaut. */
  tone?: Tone;
  /** Densité, alignée sur `--control-h-*`. Défaut `md`. `link` l'ignore :
   *  l'action texte hérite de la typographie et de la cible de son parent.
   *  `auto` ne pose ni hauteur, ni padding, ni typographie, ni `nowrap`. */
  size?: Size | 'auto';
  /**
   * Espacement seul d'une densité (padding + gouttière), sans hauteur ni
   * typographie. Pour un contrôle `auto` qui garde son propre gabarit mais
   * doit suivre le rythme du contrat. `none` déclare un espacement nul par
   * construction (rangée pleine largeur, cible superposée) : l'absence de
   * padding est alors une décision du contrat, pas un oubli au point d'appel.
   */
  spacing?: Spacing;
  /**
   * `icon` donne un bouton carré (même largeur que hauteur), sans padding
   * horizontal — le cas de la croix de fermeture ou de l'action de barre.
   * Le libellé reste obligatoire côté accessibilité (`aria-label`).
   * Ignoré par `link` (une action texte n'est pas un carré) et par `auto`
   * (aucune hauteur de contrôle à rendre carrée).
   */
  shape?: 'default' | 'icon';
  /**
   * Taille des SVG **directs** dans l'échelle `ICON_SIZES` (12, 14, 16, 20,
   * 24 px). Sans elle, l'icône suit le 14 px du contrat — ou la classe
   * qu'elle porte. C'est la prop qui remplace les `[&_svg]:size-*` et les
   * `size-4` collés sur chaque icône d'appel.
   *
   * `asChild` garde la règle : les classes sont fusionnées sur l'enfant,
   * donc `[&>svg]` cible les SVG directs de cet enfant (un lien-bouton),
   * et un SVG enveloppé dans un `<span>` garde sa propre taille. Le
   * spinner de `loading` est un SVG direct : il suit aussi `iconSize`.
   *
   * ```tsx
   * <IconButton label="Fermer" iconSize="lg"><X /></IconButton>
   * ```
   */
  iconSize?: IconSize;
  /** Occupe toute la largeur de son conteneur. */
  block?: boolean;
  /**
   * Action en cours : le bouton n'est plus activable, annonce `aria-busy`
   * et remplace son icône de tête par un spinner. Le libellé reste en
   * place — la largeur ne saute donc pas au moment du clic.
   */
  loading?: boolean;
  /**
   * Rend l'élément enfant à la place du `<button>` (`next/link`, `<a>`…)
   * en lui appliquant la peau du contrat. L'enfant doit être unique.
   * Les `ref`, `onClick`, `className` et `style` sont fusionnés ; les
   * `aria-busy`/`aria-disabled` de l'enfant sont conservés, les autres props
   * du parent priment. Le ref reste typé `HTMLButtonElement` pour
   * compatibilité, mais pointe l'élément enfant quand `asChild` est actif.
   *
   * ```tsx
   * <Button asChild variant="solid" tone="brand">
   *   <Link href="/articles">Nouvel article</Link>
   * </Button>
   * ```
   */
  asChild?: boolean;
}

type ClickHandler = (event: MouseEvent<HTMLElement>) => void;

/** Un ref de composant peut être un objet ou une fonction (React 19). */
function mergeRefs<T>(...refs: Array<Ref<T> | null | undefined>) {
  return (node: T | null) => {
    const cleanups = refs.flatMap((ref) => {
      if (!ref) return [];
      if (typeof ref === 'function') {
        const result = ref(node) as unknown;
        return typeof result === 'function' ? [result as () => void] : [];
      }
      (ref as { current: T | null }).current = node;
      return [];
    });
    return cleanups.length > 0 ? () => cleanups.forEach((cleanup) => cleanup()) : undefined;
  };
}

/**
 * Le bouton de qoe.fi — et à ce titre le composant de référence du package :
 * tout ce qui suit (champ, onglet, badge) reprend cette structure.
 *
 * Trois décisions à connaître :
 *
 * 1. **`type="button"` par défaut.** Un `<button>` sans `type` dans un
 *    formulaire déclenche un submit : c'est la fuite la plus fréquente des
 *    design systems maison. On inverse le défaut, et `type="submit"` reste
 *    possible explicitement.
 * 2. **Aucune couleur en dur.** Chaque case de `SURFACES` lit un token
 *    sémantique, donc le composant suit les deux thèmes sans code.
 * 3. **`className` est fusionné, pas remplacé.** Le point d'appel peut
 *    ajuster la disposition (largeur, marge), pas l'identité visuelle.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'soft',
    tone = 'neutral',
    size = 'md',
    spacing,
    shape = 'default',
    block = false,
    iconSize,
    loading = false,
    asChild = false,
    className,
    type = 'button',
    onClick,
    style,
    disabled,
    children,
    ...props
  },
  ref
) {
  const classes = buttonClasses({
    variant,
    tone,
    size,
    spacing,
    shape,
    block,
    iconSize,
    className,
  });

  if (asChild) {
    // `Children.only` lève si l'appelant passe plusieurs enfants : c'est
    // voulu, un bouton-lien ne peut envelopper qu'un seul élément.
    const child = Children.only(children) as ReactElement<Record<string, unknown>>;

    const childProps = child.props as {
      className?: string;
      style?: CSSProperties;
      onClick?: ClickHandler;
      ref?: Ref<HTMLElement>;
      disabled?: boolean;
      type?: 'button' | 'submit' | 'reset';
      'aria-busy'?: boolean;
      'aria-disabled'?: boolean;
    };
    const childBusy = childProps['aria-busy'];
    const blocked = Boolean(
      disabled === true || loading || childProps.disabled || childProps['aria-disabled']
    );
    const childOnClick = childProps.onClick;
    const parentOnClick = onClick as ClickHandler | undefined;
    const mergedOnClick =
      childOnClick || parentOnClick || blocked
        ? (event: MouseEvent<HTMLElement>) => {
            if (blocked) {
              event.preventDefault();
              return;
            }
            childOnClick?.(event);
            if (!event.defaultPrevented) parentOnClick?.(event);
          }
        : undefined;

    return cloneElement(child, {
      ...(props as Record<string, unknown>),
      ...(child.type === 'button' ? { disabled: blocked, type: childProps.type ?? type } : {}),
      // `asChild` rend un élément arbitraire (lien, `<a>` stylé) : le ref du
      // bouton est un `Ref<HTMLButtonElement>`, que React accepte ici comme un
      // ref d'élément. Un seul cast, pas de double saut par `unknown`.
      ref: mergeRefs<HTMLElement>(childProps.ref, ref as Ref<HTMLElement>),
      className: cn(classes, childProps.className),
      style: childProps.style || style ? { ...childProps.style, ...style } : undefined,
      onClick: mergedOnClick,
      'aria-busy': loading || childBusy || undefined,
      'aria-disabled': blocked || undefined,
      'data-loading': loading ? '' : undefined,
      'data-slot': 'button',
    });
  }

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      onClick={onClick}
      style={style}
      // `loading` n'est pas décoratif : le clic doit être impossible, sinon
      // on double la requête que le spinner est censé représenter.
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading ? '' : undefined}
      className={classes}
    >
      {loading && <Loader2 aria-hidden className="animate-spin" />}
      {children}
    </button>
  );
});
