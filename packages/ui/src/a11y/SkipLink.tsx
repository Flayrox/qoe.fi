import { t } from '@lingui/core/macro';

export interface SkipLinkProps {
  targetId?: string;
  label?: string;
}

/**
 * Lien d'évitement clavier : premier élément focusable de la page, il amène
 * directement au contenu sans retraverser l'annonce ou la navigation.
 */
export function SkipLink({ targetId = 'contenu-principal', label }: SkipLinkProps) {
  return (
    <a
      href={`#${targetId}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-consent focus:rounded-xl focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-primary"
    >
      {label ?? t`Aller au contenu principal`}
    </a>
  );
}
