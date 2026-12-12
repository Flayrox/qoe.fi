'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { t } from '@lingui/core/macro';
import { useI18n } from '@qoe/i18n';
import Link from 'next/link';
import { ArrowUpRight, Check } from 'lucide-react';
import { Tab, TabList, Tabs } from '@qoe/ui/tabs';
import { useAppUrls } from '@qoe/ui/app-urls';
import { isFilledString, isRecord, isStringArray, parseJsonArray } from '@/lib/config-json';

interface CreatorHubProps {
  config: Record<string, string>;
}

// Identifiants stables, libellés traduits au rendu : une valeur d'état n'a pas
// à changer de langue (sinon changer de langue casse l'onglet actif).
const TABS = ['creators', 'media', 'api'] as const;
type CreatorTab = (typeof TABS)[number];

// Hôte affiché dans la maquette de la console API (pas de la copie).
const API_HOST = 'api.qoe.fi';

interface TabContent {
  eyebrow: string;
  headline: string;
  body: string;
  features: string[];
  cta: string;
  ctaHref: string;
}

// Garde de forme : `creator_hub_tabs` vient de la console en JSON libre. Un
// objet incomplet faisait planter toute la page (`content.features.map`).
function toTabContent(value: unknown): TabContent | null {
  if (!isRecord(value)) return null;
  const { eyebrow, headline, body, features, cta, ctaHref } = value;
  if (
    !isFilledString(eyebrow) ||
    !isFilledString(headline) ||
    !isFilledString(body) ||
    !isFilledString(cta) ||
    !isFilledString(ctaHref) ||
    !isStringArray(features)
  ) {
    return null;
  }
  return { eyebrow, headline, body, features, cta, ctaHref };
}

// Libellés d'onglets résolus au rendu (t`...` au module resterait figé).
const getTabLabel = (tab: CreatorTab): string => {
  if (tab === 'creators') return t`Créateurs`;
  if (tab === 'media') return t`Médias & CMS`;
  return t`API`;
};

export const CreatorHub = ({ config }: CreatorHubProps) => {
  const [activeTab, setActiveTab] = useState<CreatorTab>('creators');
  const urls = useAppUrls();

  const TAB_CONTENT: Record<CreatorTab, TabContent> = {
    creators: {
      eyebrow: t`Journalistes, essayistes, collectifs`,
      headline: t`Votre média en 3 minutes.`,
      body: t`Pas de code. Pas de serveur. Pas de comptable. Vous avez une voix — nous vous donnons l'infrastructure. Sous-domaine personnalisé, SSL automatique, éditeur riche, newsletter intégrée, paiement direct.`,
      features: [
        t`Sous-domaine media.qoe.fi ou votre propre domaine`,
        t`Éditeur WYSIWYG + Markdown — auto-sauvegarde`,
        t`Paywall & abonnements via Stripe Connect`,
        t`Distribution newsletter intégrée`,
        t`Analytics éthiques, sans cookies (Umami)`,
        t`Hébergement zéro coût jusqu'à 1 000 abonnés`,
      ],
      cta: t`Créer mon média`,
      ctaHref: urls.STUDIO,
    },
    media: {
      eyebrow: t`Rédactions, titres indépendants`,
      headline: t`Votre CMS. Votre audience. Votre ligne.`,
      body: t`Synchronisation bidirectionnelle avec vos bases existantes. Importez vos archives, continuez à publier où vous êtes, diffusez ici en temps réel. Votre audience grandit — nos serveurs absorbent.`,
      features: [
        t`API REST + webhooks pour sync CMS existants`,
        t`Import d'archives (RSS, JSON, CSV)`,
        t`Multi-auteurs et rôles éditoriaux`,
        t`Mise en avant croisée inter-médias sur qoefi`,
        t`Certification officielle (badge vérifié)`,
        t`Dashboard éditorial centralisé`,
      ],
      cta: t`Rejoindre l'écosystème`,
      ctaHref: urls.STUDIO,
    },
    api: {
      eyebrow: t`Développeurs, intégrateurs`,
      headline: t`Headless. Ouvert. Souverain.`,
      body: t`Accédez à l'intégralité de notre infrastructure via une API REST sémantique. Construisez votre front, votre app mobile, votre propre CMS. Nos données, votre interface.`,
      features: [
        t`API REST documentée (OpenAPI 3.0)`,
        t`Authentification via Supabase JWT`,
        t`Webhooks temps réel (publication, abonnement)`,
        t`SDK TypeScript open-source`,
        t`Sandbox de test gratuit`,
        t`SLA 99.9% — hébergement Hetzner (Allemagne)`,
      ],
      cta: t`Lire la documentation`,
      ctaHref: urls.DOCS,
    },
  };

  const i18n = useI18n();
  const locale = i18n.getLanguage() || 'fr';

  const sectionTitle =
    config[`creator_hub_title_${locale}`] ||
    config['creator_hub_title'] ||
    t`Une infrastructure pour ceux qui pensent.`;
  const sectionTagline =
    config[`creator_hub_tagline_${locale}`] ||
    config['creator_hub_tagline'] ||
    t`Rejoignez l'écosystème`;

  const convictionHeadline =
    config[`creator_hub_conviction_${locale}`] ||
    config['creator_hub_conviction'] ||
    t`Zéro VC. Zéro GAFAM. Zéro compromis.`;
  const convictionSubtitle =
    config[`creator_hub_conviction_sub_${locale}`] ||
    config['creator_hub_conviction_sub'] ||
    t`Bootstrapé par conviction. Hébergé en Allemagne (Hetzner, énergie verte). Données souveraines. RGPD by design.`;
  const manifestoText =
    config[`creator_hub_manifesto_${locale}`] ||
    config['creator_hub_manifesto'] ||
    t`Lire le manifeste`;

  const customTabsJson = config[`creator_hub_tabs_${locale}`] || config['creator_hub_tabs'];
  let content = TAB_CONTENT[activeTab];
  if (customTabsJson) {
    const parsed = parseJsonArray(customTabsJson);
    const idx = TABS.indexOf(activeTab);
    const custom = idx !== -1 ? toTabContent(parsed[idx]) : null;
    if (custom) content = custom;
  }

  return (
    <section className="bg-background py-28 px-6 border-t border-border" id="creators">
      <div className="max-w-6xl mx-auto">
        {/* Section header */}
        <div className="max-w-2xl mb-16">
          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="type-size-micro tracking-[0.3em] text-muted-foreground uppercase font-semibold mb-4"
          >
            {sectionTagline}
          </motion.p>
          <motion.h2
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="text-4xl md:text-5xl font-bold text-foreground tracking-tight leading-tight"
          >
            {sectionTitle}
          </motion.h2>
        </div>

        {/* Tab switcher */}
        <Tabs
          variant="segmented"
          value={activeTab}
          onValueChange={(id) => setActiveTab(id as CreatorTab)}
          className="mb-12 w-fit"
        >
          <TabList aria-label={t`Profils créateurs`}>
            {TABS.map((tab) => (
              <Tab key={tab} id={tab}>
                {getTabLabel(tab)}
              </Tab>
            ))}
          </TabList>
        </Tabs>

        {/* Tab content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start"
          >
            {/* Left: text content */}
            <div>
              <p className="type-size-micro tracking-[0.2em] text-[#EE4B2B] uppercase font-semibold mb-4">
                {content.eyebrow}
              </p>
              <h3 className="text-3xl font-bold text-foreground tracking-tight leading-tight mb-5">
                {content.headline}
              </h3>
              <p className="text-muted-foreground leading-relaxed mb-8 text-base">{content.body}</p>

              {/* Feature list */}
              <ul className="space-y-3 mb-10">
                {content.features.map((f, i) => (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.06 }}
                    className="flex items-start gap-3"
                  >
                    <Check className="w-4 h-4 text-[#EE4B2B] flex-shrink-0 mt-0.5" />
                    <span className="text-sm text-muted-foreground">{f}</span>
                  </motion.li>
                ))}
              </ul>

              <Link
                href={content.ctaHref}
                className="inline-flex items-center gap-2 bg-foreground text-background font-semibold px-6 py-3 rounded-xl hover:bg-secondary transition-colors text-sm"
              >
                {content.cta}
                <ArrowUpRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Right: visual panel */}
            <div className="rounded-2xl border border-border overflow-hidden bg-paper shadow-sm">
              {activeTab === 'api' ? (
                /* Code block for API tab */
                <div className="bg-foreground h-full min-h-[380px] flex flex-col">
                  <div className="flex items-center gap-1.5 px-5 py-4 border-b border-border">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#EE4B2B]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-highlight" />
                    <span className="w-2.5 h-2.5 rounded-full bg-success" />
                    <span className="ml-3 type-size-micro text-muted-foreground font-mono">
                      {API_HOST}
                    </span>
                  </div>
                  <pre className="flex-1 p-6 type-size-xs font-mono leading-relaxed text-muted-foreground overflow-auto">
                    <code>{`curl -X GET https://api.qoe.fi/v1/articles \\
  -H "Authorization: Bearer <token>" \\
  -H "Content-Type: application/json"`}</code>
                  </pre>
                </div>
              ) : activeTab === 'media' ? (
                /* Dashboard mockup for Media tab */
                <div className="p-8 min-h-[380px] flex flex-col gap-5">
                  <div className="flex items-center justify-between">
                    <span className="type-size-micro text-muted-foreground uppercase tracking-wider">
                      {t`Dashboard éditorial`}
                    </span>
                    <span className="type-size-micro text-[#EE4B2B] font-semibold">{t`● En direct`}</span>
                  </div>
                  {[
                    { title: t`Vers une presse souveraine`, stat: t`4.2k lecteurs`, prog: 82 },
                    { title: t`Le numérique militant`, stat: t`2.9k lecteurs`, prog: 65 },
                    { title: t`Décroissance et liberté`, stat: t`1.7k lecteurs`, prog: 41 },
                  ].map((row, i) => (
                    <div key={i} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-foreground line-clamp-1">
                          {row.title}
                        </span>
                        <span className="type-size-xs text-muted-foreground flex-shrink-0 ml-4">
                          {row.stat}
                        </span>
                      </div>
                      <div className="h-1 bg-muted rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${row.prog}%` }}
                          transition={{ delay: i * 0.1 + 0.3, duration: 0.7 }}
                          className="h-full rounded-full bg-[#EE4B2B]"
                        />
                      </div>
                    </div>
                  ))}
                  <div className="mt-auto pt-4 border-t border-border flex items-center justify-between">
                    <span className="type-size-micro text-muted-foreground">{t`Abonnés ce mois`}</span>
                    <span className="text-lg font-bold text-foreground">+248</span>
                  </div>
                </div>
              ) : (
                /* Creator setup mockup */
                <div className="p-8 min-h-[380px] flex flex-col gap-6">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#EE4B2B] flex items-center justify-center text-on-media font-bold text-sm">
                      M
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{t`Mon Média`}</p>
                      <p className="type-size-micro text-muted-foreground">monmedia.qoe.fi</p>
                    </div>
                    <span className="ml-auto type-size-micro text-success-text font-semibold border border-success bg-success/10 px-2 py-0.5 rounded-full">
                      {t`Actif`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { n: '12', l: t`Articles` },
                      { n: '340', l: t`Abonnés` },
                      { n: '2.4k€', l: t`Ce mois` },
                    ].map((s) => (
                      <div key={s.l} className="bg-muted rounded-xl p-3 text-center">
                        <p className="text-lg font-bold text-foreground">{s.n}</p>
                        <p className="type-size-micro text-muted-foreground mt-0.5">{s.l}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex-1 bg-muted rounded-xl p-4 flex flex-col gap-2">
                    <span className="type-size-micro text-muted-foreground uppercase tracking-wider">
                      {t`Dernier brouillon`}
                    </span>
                    <p className="text-sm font-semibold text-foreground line-clamp-2">
                      {t`L'architecture du silence — pourquoi la lenteur est un acte politique`}
                    </p>
                    <span className="type-size-micro text-muted-foreground">
                      {t`642 mots · Auto-sauvegardé il y a 2 min`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Bottom conviction line */}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.3 }}
          className="mt-20 pt-12 border-t border-border flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
        >
          <div className="max-w-lg">
            <p className="text-lg font-semibold text-foreground leading-snug mb-2">
              {convictionHeadline}
            </p>
            <p className="text-sm text-muted-foreground">{convictionSubtitle}</p>
          </div>
          <Link
            href={`${urls.APP}/login`}
            className="inline-flex items-center gap-2 border border-border text-muted-foreground font-medium px-5 py-2.5 rounded-lg hover:border-border transition-colors text-sm flex-shrink-0"
          >
            {manifestoText}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </motion.div>
      </div>
    </section>
  );
};
