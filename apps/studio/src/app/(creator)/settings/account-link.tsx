'use client';

import { useEffect, useState } from 'react';
import { Button } from '@qoe/ui/button';
import { URLS, getMonorepoUrl } from '@qoe/config';
import { t } from '@lingui/core/macro';

/**
 * Lien vers les paramètres du compte personnel.
 *
 * Il vit dans un composant client parce que `Button` l'est : l'appeler depuis
 * le composant serveur Settings casserait la frontière RSC. La peau vient du
 * même bouton que le reste du produit (`asChild`), pas de classes importées.
 *
 * L'origine vient de `URLS.CONSOLE` : un hôte écrit à la main envoyait le
 * studio de développement (ou toute instance auto-hébergée) vers `qoe.fi`.
 */
export function AccountLink() {
  const [consoleOrigin, setConsoleOrigin] = useState(() => getMonorepoUrl('feed', ''));

  useEffect(() => {
    setConsoleOrigin(URLS.CONSOLE);
  }, []);

  return (
    <Button asChild variant="outline" size="sm">
      <a href={`${consoleOrigin}/settings`}>{t`Gérer mon compte`}</a>
    </Button>
  );
}
