'use client';

// =====================================================================
// 🪪 UserIdentity — une seule façon de nommer quelqu'un
// =====================================================================
// 📖 Le produit composait « nom + ✓ + @handle » à la main dans une
//    dizaine de surfaces : tailles de badge 12/13/14/16, six replis
//    différents pour le nom, et la certification oubliée dès qu'une
//    nouvelle liste apparaissait (les notifications, par exemple).
//
// 🎯 Ce composant possède la *composition*, pas l'avatar : `SafeAvatar`
//    reste la source de vérité pour la forme (rond = personne, carré =
//    média) et `ProfileHoverCard` pour l'aperçu. Ici on décide seulement
//    de ce qu'on montre et de ce qui est cliquable.
//
// ⚠️ Un nom n'est pas toujours un lien : une ligne de notification est
//    déjà une ancre, et imbriquer `<a>` dans `<a>` est invalide. D'où
//    `interactive` — le mode dit qui porte la navigation, pas seulement
//    si c'est cliquable.
// =====================================================================

import React, { type ReactNode } from 'react';
import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { cn } from '@qoe/utils/cn';
import { SafeAvatar } from '../SafeAvatar';
import { ProfileHoverCard } from '../social/ProfileHoverCard';
import { CertifiedBadge } from './CertifiedBadge';
import { Button } from '../primitives/button/button';

export type UserIdentitySize = 'xs' | 'sm' | 'md' | 'lg';

/** Aucune navigation inventée par le composant en mode `inherit`. */
const NOOP = () => undefined;

/**
 * Qui porte la navigation :
 * - `link` : le nom est un lien (ou un bouton vers `onOpenProfile`) ;
 * - `preview` : pas de lien, la carte de survol est le seul contrôle
 *   (utile hors d'une ancre, avec un arrêt de tabulation propre) ;
 * - `inherit` : aperçu au survol seulement, navigation laissée à
 *   l'ancêtre (ligne de notification, carte entière) — aucun arrêt de
 *   tabulation ajouté, car l'ancêtre est déjà focusable ;
 * - `none` : texte et badge, rien d'interactif.
 */
export type UserIdentityInteractive = 'link' | 'preview' | 'inherit' | 'none';

export type UserIdentityHandle = 'hidden' | 'inline' | 'below';

export interface UserIdentityData {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  isCertified?: boolean | null;
  type?: 'PERSONAL' | 'MEDIA' | string | null;
}

// La règle vit dans un module neutre (`public-handle`) : les pages serveur
// doivent pouvoir l'appeler sans passer par ce module `'use client'`.
// ⚠️ Import local + ré-export : un `export ... from` ne crée aucune liaison
// dans ce module, et la composition plus bas l'appelle directement.
import {
  isVerifiedAccount,
  resolveDisplayName,
  resolvePublicHandle,
  shouldShowPublicHandle,
} from '@qoe/config/identity';

export { resolvePublicHandle };

export interface UserIdentityProps {
  user?: UserIdentityData | null;
  size?: UserIdentitySize;
  /** L'avatar précède le nom. `none` pour les listes denses qui l'ont déjà. */
  avatar?: 'leading' | 'none';
  /** Le handle public, jamais deviné : masqué s'il répète le nom affiché. */
  handle?: UserIdentityHandle;
  interactive?: UserIdentityInteractive;
  /** Cible du nom en mode `link`. */
  href?: string;
  /**
   * Cible du handle. Sans elle, le handle suit `href` en mode `link` : une
   * byline « Nom @handle » n'a qu'une destination, mais le handle reste
   * cliquable — hors du flux de tabulation, puisque le nom le porte déjà.
   */
  handleHref?: string;
  onOpenProfile?: (handle: string) => void;
  /**
   * Pastille « Média », désactivée par défaut : dans une byline, une phrase
   * ou une liste dense, elle alourdit plus qu'elle n'informe (le carré de
   * l'avatar dit déjà la nature du compte). Opt-in pour les vues de gestion.
   */
  mediaTag?: boolean;
  /** Nom de repli quand la donnée est absente. */
  fallbackName?: string;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  className?: string;
  nameClassName?: string;
  /** Balise du nom : un en-tête de profil reste un `h1`, pas un `span`. */
  nameAs?: 'span' | 'h1' | 'h2' | 'h3';
}

/**
 * Une échelle, pas quatre composants : la taille décide de l'avatar, du
 * badge et de la typographie ensemble. Un badge de 13 px à côté d'un nom
 * de 16 px n'est plus une décision locale.
 */
const SIZES: Record<
  UserIdentitySize,
  { avatar: number; badge: number; name: string; handle: string; gap: string; tag: string }
> = {
  xs: {
    avatar: 20,
    badge: 10,
    name: 'type-size-sm',
    handle: 'type-size-xs',
    gap: 'gap-1.5',
    tag: 'type-size-micro px-1 py-px',
  },
  sm: {
    avatar: 28,
    badge: 12,
    name: 'type-size-md',
    handle: 'type-size-xs',
    gap: 'gap-2',
    tag: 'type-size-micro px-1 py-px',
  },
  md: {
    avatar: 36,
    badge: 14,
    name: 'text-sm',
    handle: 'text-xs',
    gap: 'gap-2',
    tag: 'type-size-micro px-1.5 py-0.5',
  },
  lg: {
    avatar: 48,
    badge: 16,
    name: 'text-base',
    handle: 'type-size-md',
    gap: 'gap-2.5',
    tag: 'type-size-xs px-1.5 py-0.5',
  },
};

export function UserIdentity({
  user,
  size = 'sm',
  avatar = 'leading',
  handle: handleMode = 'hidden',
  interactive = 'none',
  href,
  handleHref,
  onOpenProfile,
  mediaTag = false,
  fallbackName,
  onClick,
  className,
  nameClassName,
  nameAs: NameTag = 'span',
}: UserIdentityProps) {
  const styles = SIZES[size] ?? SIZES.sm;
  const isMedia = user?.type === 'MEDIA';
  const isCertified = isVerifiedAccount(user);

  const displayName = resolveDisplayName(user, fallbackName || t`Utilisateur`);
  const publicHandle = resolvePublicHandle(user);
  // Un handle identique au nom affiché (« camille @camille ») est une
  // répétition, pas une information : on le masque (règle partagée mobile).
  const showHandle = handleMode !== 'hidden' && shouldShowPublicHandle(displayName, publicHandle);

  const interactiveNameClass = cn(
    'min-w-0 truncate font-semibold text-foreground',
    styles.name,
    interactive !== 'none' && 'cursor-pointer underline-offset-2 hover:underline',
    nameClassName
  );

  const name = <NameTag className={interactiveNameClass}>{displayName}</NameTag>;

  let nameNode: ReactNode = name;
  if (interactive === 'link') {
    if (href) {
      nameNode = (
        <Link href={href} className="min-w-0 focus-visible:outline-none">
          {name}
        </Link>
      );
    } else if (onOpenProfile) {
      nameNode = (
        <Button
          type="button"
          variant="link"
          onClick={() => onOpenProfile(publicHandle)}
          className="min-w-0 justify-start gap-0 text-left text-inherit"
        >
          {name}
        </Button>
      );
    }
  }

  // 🔍 L'aperçu est une amélioration : il ne doit jamais voler la
  // navigation de l'ancêtre (`inherit`), ni créer un second arrêt de
  // tabulation dans une ligne déjà focusable.
  // L'aperçu accompagne tous les modes sauf `none` : même quand le nom est
  // un lien, on doit pouvoir regarder qui c'est sans quitter la page.
  const withPreview = interactive !== 'none';
  // Un seul arrêt de tabulation par identité : c'est le nom qui le porte.
  // L'avatar suit au survol seulement — sinon un même profil se tabulait
  // deux fois, et une ligne de notification ajoutait un arrêt de plus.
  const nameTabIndex = interactive === 'preview' ? 0 : -1;
  // `ProfileHoverCard` n'accepte pas `null` sur `id` : on aligne la donnée
  // sans la copier dans un type plus permissif que le sien.
  const previewUser = user
    ? { ...user, id: user.id ?? undefined, isCertified: Boolean(user.isCertified) }
    : undefined;

  const renderPreview = (node: ReactNode, tabIndex: number) =>
    withPreview && publicHandle ? (
      <ProfileHoverCard
        user={previewUser}
        username={publicHandle}
        // `inherit` ne doit jamais inventer une navigation : si aucun
        // ancêtre n'en porte, le clic ne fait rien.
        onOpenProfile={interactive === 'preview' || interactive === 'link' ? onOpenProfile : NOOP}
        triggerTabIndex={tabIndex}
      >
        {node}
      </ProfileHoverCard>
    ) : (
      node
    );

  const handleTarget = handleHref ?? (interactive === 'link' ? href : undefined);
  const handleClassName = cn('min-w-0 truncate text-muted-foreground', styles.handle);
  const handleNode = showHandle ? (
    handleTarget ? (
      <Link
        href={handleTarget}
        tabIndex={-1}
        translate="no"
        className={cn(handleClassName, 'hover:underline underline-offset-2')}
      >
        @{publicHandle}
      </Link>
    ) : (
      <span className={handleClassName} translate="no">
        @{publicHandle}
      </span>
    )
  ) : null;

  return (
    <span
      onClick={onClick}
      data-user-identity
      data-size={size}
      data-interactive={interactive}
      className={cn(
        'inline-flex min-w-0 max-w-full items-center align-middle',
        styles.gap,
        className
      )}
    >
      {avatar === 'leading' && (
        <span className="shrink-0">
          {renderPreview(
            <SafeAvatar
              id={user?.id}
              src={user?.logoUrl}
              name={displayName}
              username={publicHandle || undefined}
              type={user?.type}
              size={styles.avatar}
            />,
            -1
          )}
        </span>
      )}

      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1">
          {renderPreview(nameNode, nameTabIndex)}

          {isCertified && (
            <>
              {/* Le badge est une image décorative : le sens est porté par
                  le texte caché ci-dessous, annoncé une seule fois. */}
              <span aria-hidden className="inline-flex shrink-0">
                <CertifiedBadge size={styles.badge} />
              </span>
              <span className="sr-only">{t`compte certifié`}</span>
            </>
          )}

          {mediaTag && isMedia && (
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-0.5 rounded bg-muted font-bold tracking-wider text-muted-foreground uppercase',
                styles.tag
              )}
            >
              <Building2 aria-hidden className="size-2.5" />
              {t`Média`}
            </span>
          )}

          {handleMode === 'inline' && handleNode}
        </span>

        {handleMode === 'below' && handleNode}
      </span>
    </span>
  );
}
