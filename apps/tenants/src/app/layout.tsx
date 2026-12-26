// =====================================================================
// 🏠 Root layout — apps/tenants (PUBLIC)
// =====================================================================

import type { Metadata } from 'next';
import { JetBrains_Mono, Geist, Newsreader, Outfit, Space_Grotesk } from 'next/font/google';
import { I18nClientProvider } from '@qoe/i18n/provider';
import { getStaticTranslations, getLanguage, initI18n } from '@qoe/i18n/server';
import { cn } from '@qoe/utils';
import {
  DevtoolsPanel,
  ThemeProvider,
  ThemeSeedScript,
  GlobalAuthModalProvider,
  OfflineNotice,
  ServiceWorkerRegistrar,
  SkipLink,
} from '@qoe/ui';
import { getCurrentUser } from '@qoe/auth';
import { resolveTenantMetadataBase } from '../lib/metadata-base';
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
const jetbrainsMono = JetBrains_Mono({ variable: '--font-mono', subsets: ['latin'] });
// Polices réellement utilisées sur les tenants :
// - Newsreader (`--font-serif`) : corps d'article (`.article-prose`)
// - Outfit / Space Grotesk : choix de police d'une publication
//   (`publisher.fontFamily`, résolu par `resolveFontFamily` / `var(--font-*)`)
// - JetBrains Mono : blocs de code des articles
// - Geist : police d'interface (`--font-sans`)
// Inter (`--font-body`) n'est référencée par aucun composant public ni CSS
// des tenants : retirée du chargement.
const newsreader = Newsreader({
  subsets: ['latin'],
  variable: '--font-serif',
  style: ['normal', 'italic'],
});
const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
});
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
});

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLanguage();
  const isFr = lang === 'fr';

  return {
    metadataBase: new URL(
      resolveTenantMetadataBase({
        NEXT_PUBLIC_ROOT_DOMAIN: process.env.NEXT_PUBLIC_ROOT_DOMAIN,
        NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
        NODE_ENV: process.env.NODE_ENV,
      })
    ),
    title: isFr
      ? 'qoefi — Publications et blogs indépendants'
      : 'qoefi — Independent publications & blogs',
    description: isFr
      ? 'Découvrez les publications, articles et réflexions de créateurs indépendants propulsés par qoefi.'
      : 'Discover publications, articles, and insights from independent creators powered by qoefi.',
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
  const currentUser = await getCurrentUser().catch(() => null);
  // staticData peut être vide en dev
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
      className={cn(
        geist.variable,
        jetbrainsMono.variable,
        newsreader.variable,
        outfit.variable,
        spaceGrotesk.variable
      )}
      suppressHydrationWarning
    >
      <head>
        <ThemeSeedScript />
      </head>
      <body
        className={`${jetbrainsMono.variable} ${newsreader.variable} ${outfit.variable} ${spaceGrotesk.variable} antialiased`}
        style={{ '--font-classical': 'var(--font-sans)' } as React.CSSProperties}
        suppressHydrationWarning
      >
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <I18nClientProvider language={locale} staticData={staticData}>
            <GlobalAuthModalProvider isAuthenticated={!!currentUser}>
              <SkipLink />
              <div id="contenu-principal" tabIndex={-1} className="outline-none">
                {children}
              </div>
              {process.env.NODE_ENV === 'development' && (
                <DevtoolsPanel actions={devtoolsActions} />
              )}
            </GlobalAuthModalProvider>
          </I18nClientProvider>
          <OfflineNotice locale={locale} />
          <ServiceWorkerRegistrar
            enabled={
              process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_ENABLE_SW === '1'
            }
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
