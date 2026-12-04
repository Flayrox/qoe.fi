'use client';

import { Button } from '../primitives/button/button';
import type { Size, Tone, Variant } from '../primitives/contract';

import { openCookiePreferences } from './cookie-consent-storage';

/**
 * 🍪 Rouvre la bannière de consentement (« Gérer mes cookies »).
 *
 * La peau est celle de `Button` : un pied de page qui veut un lien texte
 * demande `variant="link"` au lieu de réécrire les classes du bouton.
 */
export function CookiePreferencesButton({
  label = 'Gérer mes cookies',
  className,
  variant = 'outline',
  tone = 'neutral',
  size = 'lg',
}: {
  label?: string;
  className?: string;
  variant?: Variant;
  tone?: Tone;
  size?: Size;
}) {
  return (
    <Button
      type="button"
      onClick={openCookiePreferences}
      variant={variant}
      tone={tone}
      size={size}
      className={className}
    >
      {label}
    </Button>
  );
}
