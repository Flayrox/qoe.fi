// =====================================================================
// 🏝️ /start — Landing marketing qoefi (version simplifiée pour typecheck)
// =====================================================================

import { headers } from 'next/headers';
import { getLanguage } from '@qoe/i18n/server';
import { getMonorepoUrl } from '@qoe/config';
import { WelcomeGate } from '@qoe/ui';
import { HeroStatic } from '@/components/landing/HeroStatic';
import { HeroExperience } from '@/components/landing/HeroExperience';
import { Marquee } from '@/components/landing/Marquee';
import { BentoFeatures } from '@/components/landing/BentoFeatures';
import { FormatPreview } from '@/components/landing/FormatPreview';
import { ComparisonTable } from '@/components/landing/ComparisonTable';
import { TrustedCreators } from '@/components/landing/TrustedCreators';
import { CreatorHub } from '@/components/landing/CreatorHub';
import { ProductPreview } from '@/components/landing/ProductPreview';
import { FeaturedPublishers } from '@/components/landing/FeaturedPublishers';
import { CTA } from '@/components/landing/CTA';

import { unstable_cache } from 'next/cache';

// Go-first : GET /v1/home/config (public) — map clé → valeur des SystemConfig.
const getCachedSystemConfig = unstable_cache(
  async () => {
    const res = await fetch(`${process.env.QOE_API_URL}/v1/home/config`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return {};
    const data = (await res.json()) as Record<string, string>;
    return data ?? {};
  },
  ['system-config'],
  {
    tags: ['system-config'],
    revalidate: 3600,
  }
);

import { Footer } from '@/components/layout/Footer';

export const dynamic = 'force-dynamic';

export default async function StartLanding() {
  let config: Record<string, string> = {};
  try {
    config = await getCachedSystemConfig();
  } catch {
    config = {};
  }
  const requestHeaders = await headers();
  const host = requestHeaders.get('x-forwarded-host') || requestHeaders.get('host') || undefined;
  const feedHref = `${getMonorepoUrl('feed', host)}/home`;
  const studioHref = getMonorepoUrl('studio', host);
  const locale = await getLanguage();
  const pageTitle =
    locale === 'en'
      ? 'qoefi — The Independent Creator & Media Platform'
      : 'qoefi — L’infrastructure pour les créateurs et médias indépendants';

  return (
    <main className="min-h-screen bg-background text-foreground">
      <h1 className="sr-only">{pageTitle}</h1>
      <WelcomeGate feedHref={feedHref} locale={locale} />
      <HeroExperience
        config={config}
        fallback={
          <HeroStatic config={config} locale={locale} feedHref={feedHref} studioHref={studioHref} />
        }
      />

      <Marquee />

      <BentoFeatures config={config} />

      <FormatPreview config={config} />

      <ComparisonTable config={config} />

      <TrustedCreators config={config} />

      <CreatorHub config={config} />

      <ProductPreview config={config} />

      <FeaturedPublishers config={config} articles={[]} />

      <CTA config={config} locale={locale} feedHref={feedHref} />

      <Footer config={config} />
    </main>
  );
}
