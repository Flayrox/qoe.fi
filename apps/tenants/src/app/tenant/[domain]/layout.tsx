import React from 'react';
import { notFound } from 'next/navigation';
import { createClient } from '@qoe/supabase/server';
import { getCurrentUser } from '@qoe/auth/current-user';
import {
  CookieConsentBanner,
  InvertedCurveBanner,
  OnboardingModal,
  type OnboardingCategory,
  type OnboardingCreator,
} from '@qoe/ui';
import { getLanguage } from '@qoe/i18n/server';
import { fetchPublicAnnouncement, resolveAnnouncementLink } from '@qoe/config/announcement';
import { getLandingAppUrl } from '@qoe/config';
import { completeOnboarding } from './onboarding-actions';
import { fetchTenantPublisher } from '@/lib/tenant-data';
import { AnalyticsGate } from '@/components/AnalyticsGate';
import { normalizeTenantDomain } from '@/lib/tenant-domain';

interface TenantLayoutProps {
  children: React.ReactNode;
  params: Promise<{ domain: string }>;
}

export default async function TenantLayout({ children, params }: TenantLayoutProps) {
  const { domain } = await params;
  const decodedDomain = normalizeTenantDomain(domain);

  // Go-first : GET /v1/publishers/by-domain/{domain} — résolution polymorphe
  // de la Publication (personnelle OU média) comme identité tenant.
  const publisher = await fetchTenantPublisher(decodedDomain);

  if (!publisher) {
    notFound();
  }

  const umamiWebsiteId = publisher.umamiWebsiteId || process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  const locale = await getLanguage();

  // Annonce globale publique : visible aussi sur les publications. Le détail
  // vit sur la vitrine (`/quoi-de-neuf` et `/statut` n'existent pas sur un
  // domaine tenant) : les liens par défaut y sont résolus en absolu.
  const announcement = await fetchPublicAnnouncement();
  const landingUrl = getLandingAppUrl();

  // Onboarding en popup : si l'utilisateur est connecté mais n'a pas terminé
  // l'onboarding, on l'affiche sur n'importe quelle page tenant (pas de redirect
  // vers core). Non fermable tant qu'il n'est pas terminé.
  let onboardingProps: {
    categories: OnboardingCategory[];
    suggestedCreators: OnboardingCreator[];
  } | null = null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    try {
      const dbUser = await getCurrentUser();
      if (dbUser && !dbUser.hasCompletedOnboarding) {
        // Go-first : GET /v1/home/onboarding (catégories + créateurs suggérés).
        const data = await fetch(`${process.env.QOE_API_URL}/v1/home/onboarding`, {
          cache: 'no-store',
        });
        if (data.ok) {
          onboardingProps = (await data.json()) as {
            categories: OnboardingCategory[];
            suggestedCreators: OnboardingCreator[];
          };
        }
      }
    } catch (err) {
      console.error('[tenant layout] onboarding data:', err);
    }
  }

  return (
    <>
      {/* Mesure d'audience conditionnée au consentement traceurs. */}
      <AnalyticsGate websiteId={umamiWebsiteId} />
      {announcement && (
        <InvertedCurveBanner
          id={announcement.id}
          message={announcement.message}
          type={announcement.type}
          linkUrl={resolveAnnouncementLink({
            type: announcement.type,
            linkUrl: announcement.linkUrl,
            landingUrl,
          })}
          linkText={announcement.linkText}
          publishedAt={announcement.publishedAt}
          locale={locale === 'en' ? 'en' : 'fr'}
          placement="inline"
        />
      )}
      {children}
      <CookieConsentBanner locale={locale} />
      {onboardingProps && (
        <OnboardingModal
          open
          dismissible={false}
          categories={onboardingProps.categories}
          suggestedCreators={onboardingProps.suggestedCreators}
          onSubmit={completeOnboarding}
        />
      )}
    </>
  );
}
