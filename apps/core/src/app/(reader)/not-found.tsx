import { getLanguage } from '@qoe/i18n/server';
import { NotFoundView } from '@qoe/ui';

export async function generateMetadata() {
  const isFr = (await getLanguage()) === 'fr';
  return {
    title: isFr ? 'Page introuvable — qoefi' : 'Page not found — qoefi',
    description: isFr
      ? 'La page que vous cherchez est introuvable ou a été déplacée.'
      : 'The page you are looking for cannot be found or has been moved.',
    robots: { index: false, follow: false },
  };
}

export default function ReaderNotFound() {
  return <NotFoundView />;
}
