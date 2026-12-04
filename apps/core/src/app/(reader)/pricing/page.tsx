// =====================================================================
// 💎 /pricing — Offres & Abonnement Lecteur (Gratuit vs Plus)
// =====================================================================
// Convention d'URL : /pricing (slug EN acté).
// Présentation transparente de l'offre Plus (audio TTS, packs hors-ligne,
// résumés IA, thèmes confort) et rappel que Studio Pro inclut Plus.
// =====================================================================

import { t } from '@lingui/core/macro';
import { getLanguage } from '@qoe/i18n/server';
import { Crown } from 'lucide-react';
import { PricingCompare } from './components/pricing-compare';

export async function generateMetadata() {
  const isFr = (await getLanguage()) === 'fr';
  return {
    title: isFr ? 'Abonnements & Offres | qoefi' : 'Plans & Subscriptions | qoefi',
    description: isFr
      ? 'Découvrez la formule Qoefi Plus pour enrichir votre expérience de lecture.'
      : 'Discover the Qoefi Plus plan to enrich your reading experience.',
  };
}

export default function PricingPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-8 sm:py-12">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary mb-2">
        <Crown className="w-4 h-4" />
        {t`Offres & Abonnements`}
      </div>
      <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
        {t`Choisissez votre expérience de lecture`}
      </h1>
      <p className="text-xs sm:text-sm text-muted-foreground mt-2 leading-relaxed max-w-2xl">
        {t`Lire, surligner et échanger reste gratuit pour toujours.`}{' '}
        <strong>{'Qoefi Plus'}</strong>{' '}
        {t`apporte le confort audio, le hors-ligne et l'intelligence de lecture à ceux qui veulent aller plus loin.`}
      </p>

      <div className="mt-8">
        <PricingCompare supportUrl="/support" />
      </div>
    </main>
  );
}
