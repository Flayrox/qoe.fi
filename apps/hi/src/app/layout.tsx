// =====================================================================
// 🏝️ Root layout — apps/hi (PUBLIC SITE)
// =====================================================================

import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Inter, JetBrains_Mono, Geist } from 'next/font/google';
import { I18nClientProvider } from '@qoe/i18n/provider';
import { getStaticTranslations, getLanguage, initI18n } from '@qoe/i18n/server';
import { cn } from '@qoe/utils';
import { AppUrlsProvider } from '@qoe/ui/app-urls';
import { AnalyticsGate } from '@/components/AnalyticsGate';
import {
  CookieConsentBanner,
  DevtoolsPanel,
  InvertedCurveBanner,
  OfflineNotice,
  ServiceWorkerRegistrar,
  SkipLink,
  ThemeProvider,
  ThemeSeedScript,
} from '@qoe/ui';
import { JsonLd } from '@qoe/ui';
import { fetchPublicAnnouncement, resolveAnnouncementLink } from '@qoe/config/announcement';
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
import './landing.css';

// ⚡ Seule la police du corps principal est préchargée : Inter (footer) et
// JetBrains Mono (aperçus techniques) se chargent à la demande.
const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });
const inter = Inter({ variable: '--font-body', subsets: ['latin'], preload: false });
const jetbrainsMono = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  preload: false,
});

const landingUrl = (process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(/\/$/, '');

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLanguage();
  const isFr = lang === 'fr';

  const title = isFr
    ? 'qoefi — L’infrastructure pour les créateurs et médias indépendants'
    : 'qoefi — The Independent Creator & Media Platform';

  const description = isFr
    ? 'Lancez votre publication, monétisez sans intermédiaire et développez votre lectorat sur une infrastructure européenne ouverte.'
    : 'Launch your publication, monetize directly, and grow your audience on open, Europe-hosted infrastructure.';

  return {
    metadataBase: new URL(landingUrl),
    title: {
      default: title,
      template: '%s | qoefi',
    },
    description,
    keywords: isFr
      ? [
          'qoefi',
          'plateforme créateurs',
          'médias indépendants',
          'alternative substack',
          'newsletter souveraine',
          'espace lecteur',
          'infrastructure européenne',
          'journalisme indépendant',
          'monétisation créateur',
        ]
      : [
          'qoefi',
          'creator platform',
          'independent media',
          'substack alternative',
          'sovereign newsletter',
          'reader experience',
          'european infrastructure',
          'creator monetization',
        ],
    authors: [{ name: 'qoefi' }],
    creator: 'qoefi',
    publisher: 'qoefi',
    applicationName: 'qoefi',
    alternates: {
      canonical: landingUrl,
      languages: {
        'fr-FR': `${landingUrl}?lang=fr`,
        'en-US': `${landingUrl}?lang=en`,
        'x-default': landingUrl,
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
      url: landingUrl,
      siteName: 'qoefi',
      title,
      description,
      images: [
        {
          url: `${landingUrl}/sahara-4-3.jpeg`,
          width: 1200,
          height: 900,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@qoefi',
      creator: '@qoefi',
      title,
      description,
      images: [`${landingUrl}/sahara-4-3.jpeg`],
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
  let staticData: Awaited<ReturnType<typeof staticTranslations.loadTranslations>> = {};
  try {
    staticData = (await staticTranslations.loadTranslations()) ?? {};
  } catch {
    staticData = {};
  }
  const locale = await initI18n(
    undefined,
    Object.keys(staticData).length > 0 ? staticData : undefined
  );
  const reqHeaders = await headers();
  const ssrHost = reqHeaders.get('x-forwarded-host') || reqHeaders.get('host') || undefined;

  // Annonce globale publique (API Go). Panne ou absence → pas de bandeau,
  // la vitrine reste intacte.
  const announcement = await fetchPublicAnnouncement();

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

  return (
    <html
      lang={locale}
      // Pas de `scroll-smooth` ni de `data-scroll-behavior="smooth"` : le
      // saut vers une ancre devenait une animation, qui reste figée quand
      // l'onglet n'est pas au premier plan (lien profond, aperçu, test).
      className={cn('font-sans', geist.variable)}
      suppressHydrationWarning
    >
      <head>
        {/* Marque + organisation + site web : graphe schema.org */}
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Organization',
                '@id': `${landingUrl}/#organization`,
                name: 'qoefi',
                alternateName: ['qoe.fi', 'qoefi platform'],
                url: landingUrl,
                logo: `${landingUrl}/icon.svg`,
                sameAs: ['https://x.com/qoefi'],
              },
              {
                '@type': 'WebSite',
                '@id': `${landingUrl}/#website`,
                url: landingUrl,
                name: 'qoefi',
                publisher: {
                  '@id': `${landingUrl}/#organization`,
                },
                inLanguage: locale,
              },
            ],
          }}
        />
        <ThemeSeedScript />
      </head>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}
        style={{ '--font-classical': 'var(--font-sans)' } as React.CSSProperties}
        suppressHydrationWarning
      >
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <I18nClientProvider language={locale} staticData={staticData}>
            <AppUrlsProvider host={ssrHost}>
              <SkipLink />
              {announcement && (
                <InvertedCurveBanner
                  id={announcement.id}
                  message={announcement.message}
                  type={announcement.type}
                  linkUrl={resolveAnnouncementLink({
                    type: announcement.type,
                    linkUrl: announcement.linkUrl,
                  })}
                  linkText={announcement.linkText}
                  publishedAt={announcement.publishedAt}
                  locale={locale === 'en' ? 'en' : 'fr'}
                  placement="inline"
                />
              )}
              <div id="contenu-principal" tabIndex={-1} className="outline-none">
                {children}
              </div>
              {process.env.NODE_ENV === 'development' && (
                <DevtoolsPanel actions={devtoolsActions} />
              )}
            </AppUrlsProvider>
          </I18nClientProvider>
          <CookieConsentBanner locale={locale} />
          <OfflineNotice locale={locale} />
          <ServiceWorkerRegistrar
            enabled={
              process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_ENABLE_SW === '1'
            }
          />
        </ThemeProvider>

        <AnalyticsGate />
      </body>
    </html>
  );
}
