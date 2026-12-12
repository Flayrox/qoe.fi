// =====================================================================
// 🏠 Root layout — apps/console (AUTH + HOME/FEED)
// =====================================================================
// 📖 Sert : /home (feed), /login, /library, /highlights, /billing,
//    /settings, /onboarding, /dashboard/*, /admin/*
//
// 🎯 Charge i18n, Theme, fonts. C'est la coquille globale.
// =====================================================================

import type { Metadata } from 'next';
import { Inter, Geist, Newsreader, Outfit, Space_Grotesk } from 'next/font/google';
import { I18nClientProvider } from '@qoe/i18n/provider';
import { getLanguage, getStaticTranslations, initI18n } from '@qoe/i18n/server';
import { TooltipProvider } from '@qoe/ui/ui/tooltip';
import { Toaster } from '@qoe/ui/toast';
import { LocaleProvider } from '@qoe/ui/locale';
import { cn } from '@qoe/utils';
import { CookieConsentBanner, DevtoolsPanel, ThemeProvider, ThemeSeedScript } from '@qoe/ui';
import { AnalyticsGate } from '@/components/AnalyticsGate';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { StepUpGate } from '@/features/security/step-up';
import { getDevtoolsData } from '@/features/devtools/actions';
import {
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
// Ajustements propres au corps d'article dans l'éditeur
import './editor.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-sans' });
const inter = Inter({ variable: '--font-body', subsets: ['latin'] });
const displayFont = Geist({ variable: '--font-classical', subsets: ['latin'] });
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

// Les métadonnées sont rendues hors du provider i18n : on lit la langue de la
// requête (sans activer le singleton, cf. packages/i18n/src/server.ts) pour
// éviter une copie figée en anglais dans une app dont la source est le français.
export async function generateMetadata(): Promise<Metadata> {
  const isFr = (await getLanguage()) === 'fr';
  return {
    title: isFr ? 'qoefi Studio — tableau de bord créateur' : 'qoefi Studio — Creator Dashboard',
    description: isFr
      ? 'Console de gestion des créateurs qoefi.'
      : 'Creator management console for qoefi.',
    robots: {
      index: false,
      follow: false,
      nocache: true,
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
  const staticData = await staticTranslations.loadTranslations();
  const locale = await initI18n(undefined, staticData);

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
      data-scroll-behavior="smooth"
      className={cn(
        'scroll-smooth',
        geist.variable,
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
        className={`${inter.variable} ${displayFont.variable} ${newsreader.variable} ${outfit.variable} ${spaceGrotesk.variable} antialiased`}
        suppressHydrationWarning
      >
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <I18nClientProvider language={locale} staticData={staticData}>
            {/* La locale du serveur, pas celle du navigateur : react-aria
                formate les dates avec la même langue des deux côtés. */}
            <LocaleProvider locale={locale}>
              <QueryProvider>
                <TooltipProvider>
                  {children}
                  <Toaster />
                  {/* Vérification de facteur fort (step-up) : monté une fois,
                    appelable via requestStepUp depuis les actions sensibles. */}
                  <StepUpGate />
                  {process.env.NODE_ENV === 'development' && (
                    <DevtoolsPanel actions={devtoolsActions} />
                  )}
                </TooltipProvider>
              </QueryProvider>
            </LocaleProvider>
          </I18nClientProvider>
        </ThemeProvider>

        {/* Mesure d'audience conditionnée au consentement traceurs, et
            bannière de choix (refus aussi simple qu'acceptation). */}
        <AnalyticsGate />
        <CookieConsentBanner locale={locale} />
      </body>
    </html>
  );
}
