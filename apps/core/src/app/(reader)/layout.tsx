import React from 'react';
import { headers } from 'next/headers';
import { createClient } from '@qoe/supabase/server';
import { getStudioAppUrl } from '@qoe/config';
import { isUnauthorizedError } from '@qoe/sdk';
import { getRequestDbUser } from '../../lib/cached-queries';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { ReaderNavOverlay } from '@/components/layout/ReaderNavOverlay';
import { MainContentWrapper } from '@/components/layout/MainContentWrapper';
import { Toaster } from '@qoe/ui/toast';
import { getLanguage } from '@qoe/i18n/server';
import { fetchPendingAcceptances } from '@qoe/sdk/actions/legal';
import {
  LegalConsentGate,
  type ConsentItem,
  ExitInterstitialProvider,
  ExternalLinkInterceptor,
} from '@qoe/ui';
import { ArticleOverlayProvider } from '@/components/article-overlay/ArticleOverlayProvider';
import { ThoughtOverlayProvider } from '@/components/thought-overlay/ThoughtOverlayProvider';
import { FeatureAnnouncements } from '@/features/upcoming/provider';
import { logout } from '@/app/login/actions';

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // `getUser()` et non `getSession()` : un cookie périmé passerait la seconde
  // lecture sans jamais interroger le serveur d'auth, et tout appel qui
  // transmet ce jeton répondait 401 — /home tombait alors en 500.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // La coquille doit tenir sans profil : `getUser()` dit « connecté », Go peut
  // malgré tout refuser ce cookie-là (autre domaine, secret différent, jeton
  // révoqué) — /home répondait 500 sur « Token invalide ou expiré ». On repart
  // en visiteur anonyme pour un refus d'authentification, et seulement pour
  // lui : une panne réelle du backend doit continuer à remonter.
  const dbUser = user
    ? await getRequestDbUser(user.id, true).catch((err: unknown) => {
        if (isUnauthorizedError(err)) return null;
        throw err;
      })
    : null;
  const locale = await getLanguage();

  // 🎛️ Bascule vers le Studio : l'URL absolue suit l'hôte de la requête
  // (qoe.test, lvh.me, qoe.fi). La calculer côté serveur évite un href
  // différent à l'hydratation et garde la session SSO sur le même domaine.
  const requestHost = (await headers()).get('host') ?? undefined;
  const studioHref = getStudioAppUrl(requestHost);

  // Consentements légaux manquants (une nouvelle version d'un document
  // « à accepter » redéclenche la demande). Vide pour un visiteur anonyme.
  // Le gate est une politesse, pas une condition de rendu : si le service
  // légal est indisponible, toutes les pages lecteur ne doivent pas tomber.
  let pendingConsents: ConsentItem[] = [];
  if (user) {
    const items = await fetchPendingAcceptances(locale).catch(() => []);
    pendingConsents = items.map((item) => ({
      slug: item.slug,
      title: item.title,
      version: item.version,
    }));
  }

  // 🛡️ Garde Onboarding : Tout compte lecteur connecté qui n'a pas terminé son onboarding
  // est immédiatement redirigé vers /onboarding (sauf s'il y est déjà).
  // Note: /onboarding est dans (reader), son layout est ce fichier.
  // Une redirection ici quand on est déjà sur /onboarding provoquait une boucle 307 infinie.

  const userEmail = dbUser?.email || user?.email || '';
  // Pas de repli en dur ici : `AppSidebar` et `ReaderNavOverlay` portent déjà
  // un défaut traduit (`t`Lecteur``). Passer la chaîne littérale depuis le
  // serveur écrasait ce libellé et figeait le repli en français.
  const userName = dbUser?.name || dbUser?.username || undefined;
  const userAvatar = dbUser?.logoUrl || null;

  return (
    <div className="relative min-h-screen bg-background text-foreground transition-colors duration-300 font-sans">
      <AppSidebar
        userId={dbUser?.id || user?.id}
        userName={userName}
        userUsername={dbUser?.username}
        userEmail={userEmail}
        userAvatar={userAvatar}
        userType={dbUser?.type}
        userRole={dbUser?.role}
        onLogout={logout}
        studioHref={studioHref}
      />
      <ReaderNavOverlay
        userId={dbUser?.id || user?.id}
        userName={userName}
        userUsername={dbUser?.username}
        userEmail={userEmail}
        userAvatar={userAvatar}
        userType={dbUser?.type}
        userRole={dbUser?.role}
        onLogout={logout}
      />
      <MainContentWrapper>
        <FeatureAnnouncements locale={locale}>
          <ExitInterstitialProvider sourceName="Qoefi">
            <ExternalLinkInterceptor sourceName="Qoefi">
              {/* 🪟 La surcouche d'article vit ici : une seule instance pour
                  toutes les pages, donc un article ouvert depuis un profil
                  n'est plus une navigation complète. */}
              <ArticleOverlayProvider
                currentUserProfile={
                  dbUser
                    ? {
                        id: dbUser.id,
                        name: dbUser.name,
                        username: dbUser.username,
                        logoUrl: dbUser.logoUrl,
                        type: dbUser.type,
                      }
                    : null
                }
              >
                {/* 🧵 Le fil vit sous l'article : un article cité dans un fil
                    s'ouvre au-dessus, et le refermer rend le fil intact. */}
                <ThoughtOverlayProvider
                  dbUser={
                    dbUser
                      ? {
                          id: dbUser.id,
                          name: dbUser.name,
                          email: dbUser.email,
                          logoUrl: dbUser.logoUrl,
                          username: dbUser.username,
                          type: dbUser.type,
                        }
                      : null
                  }
                >
                  {children}
                </ThoughtOverlayProvider>
              </ArticleOverlayProvider>
            </ExternalLinkInterceptor>
          </ExitInterstitialProvider>
        </FeatureAnnouncements>
      </MainContentWrapper>
      <LegalConsentGate pending={pendingConsents} locale={locale} />
      <Toaster />
    </div>
  );
}
