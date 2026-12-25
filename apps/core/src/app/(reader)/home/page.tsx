import { getLanguage } from '@qoe/i18n/server';
import { WelcomeGate } from '@qoe/ui';
import { loadHomeFeedData } from '@/lib/home-feed-data';
import { FeedDashboard } from './FeedDashboard';

export default async function ReaderHomePage() {
  const [feedProps, locale] = await Promise.all([loadHomeFeedData(), getLanguage()]);
  return (
    <>
      <FeedDashboard {...feedProps} />
      {/* Première visite d'un visiteur sans compte : présentation + thème + sujets. */}
      <WelcomeGate feedHref="/home" locale={locale} enabled={!feedProps.dbUser} />
    </>
  );
}
