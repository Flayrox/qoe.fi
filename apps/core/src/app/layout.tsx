// =====================================================================
// 🏠 Root layout — apps/console (AUTH + HOME/FEED)
// =====================================================================
// 📖 Sert : /home (feed), /login, /library, /highlights, /billing,
//    /settings, /onboarding, /dashboard/*, /admin/*
//
// 🎯 Charge i18n, Theme, fonts. C'est la coquille globale.
// =====================================================================

import type { Metadata } from 'next';
import { t } from '@lingui/core/macro';
import { Inter, JetBrains_Mono, Geist } from 'next/font/google';
import { I18nClientProvider } from '@qoe/i18n/provider';
import { getStaticTranslations, getLanguage, initI18n } from '@qoe/i18n/server';
import { TooltipProvider } from '@qoe/ui/ui/tooltip';
import { Toaster } from '@qoe/ui/toast';
import {
  CookieConsentBanner,
  JsonLd,
  buildWebSiteSchema,
  OfflineNotice,
  ServiceWorkerRegistrar,
  SkipLink,
} from '@qoe/ui';
import { AnalyticsGate } from '@/components/AnalyticsGate';
import { cn } from '@qoe/utils';
import {
  DevtoolsPanel,
  ThemeProvider,
  ThemeSeedScript,
  GlobalAuthModalProvider,
  InvertedCurveBanner,
} from '@qoe/ui';
import { parsePublicAnnouncement, resolveAnnouncementLink } from '@qoe/config/announcement';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { StaleServerActionBanner } from '@/components/StaleServerActionBanner';
import { ReadingPreferencesProvider } from '@/components/providers/ReadingPreferencesProvider';
import { createClient } from '@qoe/supabase/server';
import { goFetch } from '@qoe/sdk/actions/utils/go-client';
import { InAppPlacement } from '@/components/placements/InAppPlacement';
import type { InAppPlacementDTO } from '@/app/actions/placements';
import {
  getDevtoolsData,
  getEmbeddingDiagnosticAction,
  createMockUserAction,
  resetDatabaseAction,
  reindexAction,
  resetOnboardingAction,
  seedTopCompleteAction,
  seedTopProgressAction,
  simulateSubscriberAction,
  simulateFollowAction,
  simulateLikeAction,
  addMockFundsAction,
  impersonateLoginAction,
  logoutAction,
} from '@qoe/devtools';

// CSS global unifié — source unique dans @qoe/theme
import '@qoe/theme/styles';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });
const inter = Inter({ variable: '--font-body', subsets: ['latin'] });
const jetbrainsMono = JetBrains_Mono({ variable: '--font-mono', subsets: ['latin'] });

const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://qoe.fi').replace(/\/$/, '');
const landingUrl = (process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(/\/$/, '');
const defaultOgImage = `${landingUrl}/sahara-4-3.jpeg`;

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLanguage();
  const isFr = lang === 'fr';

  const title = isFr
    ? 'qoefi — Plateforme de publication & réseau de créateurs'
    : 'qoefi — Independent Publishing & Reader Network';

  const description = isFr
    ? 'Plateforme européenne pour créateurs, médias et lecteurs indépendants. Écrits de fond, pensées, newsletters et abonnements directs.'
    : 'European platform for independent writers, media publications, and readers. In-depth articles, thoughts, newsletters, and direct subscriptions.';

  return {
    metadataBase: new URL(appUrl),
    title: {
      default: title,
      template: '%s | qoefi',
    },
    description,
    applicationName: 'qoefi',
    authors: [{ name: 'qoefi', url: 'https://qoe.fi' }],
    creator: 'qoefi',
    publisher: 'qoefi',
    alternates: {
      canonical: appUrl,
      languages: {
        'fr-FR': `${appUrl}?lang=fr`,
        'en-US': `${appUrl}?lang=en`,
        'x-default': appUrl,
      },
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      type: 'website',
      locale: isFr ? 'fr_FR' : 'en_US',
      alternateLocale: isFr ? ['en_US'] : ['fr_FR'],
      url: appUrl,
      siteName: 'qoefi',
      title,
      description,
      images: [{ url: defaultOgImage, width: 1200, height: 900, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@qoefi',
      creator: '@qoefi',
      title,
      description,
      images: [defaultOgImage],
    },
    verification: {
      google: '5G2LP8qdCURCY_GzijCkVe7CaXxsEDGr73pl_II-0fM',
    },
    icons: {
      icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
      apple: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const staticTranslations = await getStaticTranslations();
  const staticData = await staticTranslations.loadTranslations().catch(() => ({}));
  const locale = await initI18n(undefined, staticData);

  // Session Supabase (auth uniquement — plus aucun accès Prisma).
  const supabase = await createClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();

  // Préférences lecteur : Go (GET /v1/settings/preferences) — utilisé pour le
  // thème d'accessibilité (SSR). Erreur Go → défauts (le thème reste sain).
  const accountSettings = currentUser
    ? await goFetch<{
        fontScale: number;
        reduceMotion: boolean;
        highContrast: boolean;
        autoplayMedia: boolean;
      }>('/v1/settings/preferences').catch(() => null)
    : null;

  // 🦄 Moteur souverain In-App Placements (Licorne 2027) : slot global.notch
  const notchPlacement = await goFetch<InAppPlacementDTO | null>(
    '/v1/placements?slot=global.notch'
  ).catch(() => null);

  // 📣 Annonce globale de repli si aucun placement dédié n'est configuré.
  // Lecture défensive partagée : un lien dangereux ou une charge malformée
  // ne casse jamais le rendu.
  const globalAnnouncement = parsePublicAnnouncement(
    !notchPlacement ? await goFetch<unknown>('/v1/home/announcement').catch(() => null) : null
  );

  const devtoolsActions = {
    getDevtoolsData,
    embeddingDiagnosticAction: getEmbeddingDiagnosticAction,
    createMockUserAction,
    resetDatabaseAction,
    reindexAction,
    resetOnboardingAction,
    seedTopCompleteAction,
    seedTopProgressAction,
    simulateSubscriberAction,
    simulateFollowAction,
    simulateLikeAction,
    addMockFundsAction,
    impersonateLoginAction,
    logoutAction,
  };

  const brandDescription = t`Plateforme européenne pour créateurs, médias et lecteurs indépendants.`;
  return (
    <html
      lang={locale}
      className={cn('font-sans', geist.variable)}
      data-qoe-reduce-motion={accountSettings?.reduceMotion ? 'true' : 'false'}
      data-qoe-high-contrast={accountSettings?.highContrast ? 'true' : 'false'}
      suppressHydrationWarning
    >
      <head>
        {/* Marque : nom "qoefi" + ancien nom en alternateName pour que les
            requêtes "qoefi" comme "qoe.fi" résolvent vers ce site. */}
        <JsonLd
          data={buildWebSiteSchema({
            name: 'qoefi',
            alternateName: 'qoe.fi',
            url: appUrl,
            description: brandDescription,
          })}
        />
        <ThemeSeedScript />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}
        style={
          {
            fontSize: `${accountSettings?.fontScale ?? 100}%`,
            '--font-classical': 'var(--font-sans)',
          } as React.CSSProperties
        }
        suppressHydrationWarning
      >
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <I18nClientProvider language={locale} staticData={staticData}>
            <QueryProvider>
              <ReadingPreferencesProvider initial={accountSettings}>
                <GlobalAuthModalProvider isAuthenticated={!!currentUser}>
                  <TooltipProvider>
                    <SkipLink />
                    {notchPlacement ? (
                      <InAppPlacement slot="global.notch" initialPlacement={notchPlacement} />
                    ) : globalAnnouncement ? (
                      <InvertedCurveBanner
                        id={globalAnnouncement.id}
                        message={globalAnnouncement.message}
                        type={globalAnnouncement.type}
                        linkUrl={resolveAnnouncementLink({
                          type: globalAnnouncement.type,
                          linkUrl: globalAnnouncement.linkUrl,
                        })}
                        linkText={globalAnnouncement.linkText}
                        publishedAt={globalAnnouncement.publishedAt}
                        locale={locale === 'en' ? 'en' : 'fr'}
                      />
                    ) : null}
                    {children}
                    <StaleServerActionBanner />
                    <Toaster />
                    {process.env.NODE_ENV === 'development' && (
                      <DevtoolsPanel actions={devtoolsActions} />
                    )}
                  </TooltipProvider>
                </GlobalAuthModalProvider>
              </ReadingPreferencesProvider>
            </QueryProvider>
          </I18nClientProvider>
        </ThemeProvider>

        {/* Mesure d'audience conditionnée au consentement traceurs, et
            bannière de choix (refus aussi simple qu'acceptation). */}
        <AnalyticsGate />
        <CookieConsentBanner locale={locale} />
        <OfflineNotice locale={locale} />
        <ServiceWorkerRegistrar
          enabled={
            process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_ENABLE_SW === '1'
          }
        />
      </body>
    </html>
  );
}
