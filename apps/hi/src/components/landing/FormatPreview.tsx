'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { t } from '@lingui/core/macro';
import { FileText, Mail, Volume2, BarChart2, Zap, Circle, Maximize2, Terminal } from 'lucide-react';
import { Button } from '@qoe/ui/button';

interface FormatPreviewProps {
  config: Record<string, string>;
}

export const FormatPreview = ({ config }: FormatPreviewProps) => {
  const [activeFormat, setActiveFormat] = useState('essay');

  const title = config['format_title'] || t`Cinq Formats de Récits`;
  const tagline = config['format_tagline'] || t`Au-delà du simple mur de texte`;

  const formats = [
    {
      id: 'essay',
      label: t`Essais Profonds`,
      icon: FileText,
      color: 'text-primary',
      bg: 'bg-primary/10',
      content: {
        title: t`Éloge de la lenteur attentionnelle`,
        badge: t`ESSAI RECHERCHE`,
        preview: t`L'essai sur qoefi privilégie la structure monastique : de grands espaces de respiration, une typographie classique Serif hautement lisible, et l'exclusion de tout distraction pour plonger le lecteur dans un état de flow intellectuel.`,
        meta: t`12 min de lecture • Publié dans Philosophie`,
      },
    },
    {
      id: 'newsletter',
      label: t`Newsletters`,
      icon: Mail,
      color: 'text-primary',
      bg: 'bg-primary/10',
      content: {
        title: t`Le Courrier de la Souveraineté`,
        badge: t`NEWSLETTER HEBDOMADAIRE`,
        preview: t`Envoyez directement vos travaux à vos abonnés par e-mail en un clic via notre infrastructure intégrée. Les e-mails reprennent fidèlement votre style, votre logo, et vos couleurs d'accentuation, sans publicité additionnelle.`,
        meta: t`Lu par 14,000 abonnés`,
      },
    },
    {
      id: 'audio',
      label: t`Audio Lectures`,
      icon: Volume2,
      color: 'text-primary',
      bg: 'bg-primary/10',
      content: {
        title: t`Version Vocale Synthétisée`,
        badge: t`PODCAST / LECTURE AUDIO`,
        preview: t`Permettez à vos lecteurs d'écouter vos articles lors de leurs déplacements. Intégration d'un lecteur audio flottant et épuré avec des voix synthétiques naturelles respectant le rythme éditorial.`,
        meta: t`Lecteur audio HTML5 natif`,
      },
    },
    {
      id: 'data',
      label: t`Data Stories`,
      icon: BarChart2,
      color: 'text-primary',
      bg: 'bg-primary/10',
      content: {
        title: t`La souveraineté cloud en chiffres`,
        badge: t`INFOGRAPHIES & DATA`,
        preview: t`Intégrez des graphiques réactifs (Recharts) directement au fil de l'article pour étayer vos thèses. Idéal pour les journalistes de données et les rapports d'investigation complexes.`,
        meta: t`Prise en charge des graphiques interactifs`,
      },
    },
  ];

  const current = formats.find((f) => f.id === activeFormat) || formats[0];

  return (
    <section className="py-32 px-6 bg-background relative overflow-hidden" id="formats">
      {/* Decorative halos removed */}

      <div className="max-w-6xl mx-auto relative z-raised space-y-20">
        {/* Title block */}
        <div className="text-center space-y-4">
          <span className="type-size-micro tracking-wider text-muted-foreground uppercase font-semibold block">
            {tagline}
          </span>
          <h2 className="text-4xl md:text-6xl text-foreground font-medium tracking-tight">
            {title}
          </h2>
        </div>

        {/* Cursor IDE Layout Showcase */}
        <div className="bg-card border border-border/50 rounded-xl shadow-2xl overflow-hidden flex flex-col md:flex-row h-[560px]">
          {/* Left panel: Format selectors (IDE sidebar) */}
          <div className="w-full md:w-64 border-r border-border/40 bg-muted/20 flex flex-col">
            {/* Header window controls */}
            <div className="px-6 py-4 border-b border-border/40 flex items-center gap-2">
              <Circle className="w-3.5 h-3.5 fill-destructive/80 text-transparent" />
              <Circle className="w-3.5 h-3.5 fill-highlight/80 text-transparent" />
              <Circle className="w-3.5 h-3.5 fill-success/80 text-transparent" />
              <span className="type-size-micro text-muted-foreground uppercase tracking-wider ml-4">
                {t`IDE FORMATS`}
              </span>
            </div>

            {/* Selection list */}
            <div className="flex-1 p-4 space-y-2 overflow-y-auto">
              {formats.map((f) => {
                const Icon = f.icon;
                return (
                  // spacing="free" : rangée de liste, gap 12 px hors échelle.
                  <Button
                    size="auto"
                    spacing="free"
                    key={f.id}
                    iconSize="md"
                    variant="ghost"
                    block
                    onClick={() => setActiveFormat(f.id)}
                    className={`w-full items-center gap-3 rounded-lg px-4 py-3.5 text-left text-xs font-medium tracking-wide hover:bg-transparent ${
                      activeFormat === f.id
                        ? 'bg-card border border-border/40 text-foreground font-bold shadow-md'
                        : 'text-muted-foreground hover:text-foreground'
                    } leading-[16px] justify-normal `}
                  >
                    <Icon className={f.color} />
                    <span>{f.label}</span>
                  </Button>
                );
              })}
            </div>

            {/* Sidebar Footer */}
            <div className="p-4 border-t border-border/40 bg-muted/40 type-size-micro text-muted-foreground flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-primary" />
              <span>{t`v1.0.2 prêt`}</span>
            </div>
          </div>

          {/* Right panel: Editor Workspace view */}
          <div className="flex-1 flex flex-col bg-card relative">
            <div className="px-6 py-4 border-b border-border/40 flex items-center justify-between bg-muted/10">
              <div className="flex items-center gap-2 type-size-micro text-muted-foreground">
                <span>src</span>
                <span>/</span>
                <span>formats</span>
                <span>/</span>
                <span className="text-foreground font-bold">{current.id}.md</span>
              </div>
              <Maximize2 className="w-3.5 h-3.5 text-muted-foreground" />
            </div>

            {/* Display Pane with animation */}
            <div className="flex-1 p-8 md:p-12 overflow-y-auto custom-scrollbar flex items-center justify-center">
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, x: 20, filter: 'blur(10px)' }}
                  animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, x: -20, filter: 'blur(10px)' }}
                  transition={{ duration: 0.4 }}
                  className="w-full max-w-lg space-y-6"
                >
                  <span
                    className={`px-3 py-1 rounded-lg type-size-micro font-bold uppercase tracking-wider border ${current.color} ${current.bg}`}
                  >
                    {current.content.badge}
                  </span>

                  <h3 className="font-sans text-3xl md:text-4xl text-foreground font-semibold leading-tight">
                    {current.content.title}
                  </h3>

                  <p className="font-sans text-lg text-foreground/80 leading-relaxed border-l-2 border-border/80 pl-4 py-1">
                    {current.content.preview}
                  </p>

                  <div className="pt-4 flex items-center justify-between type-size-micro text-muted-foreground uppercase tracking-wider border-t border-border/40">
                    <span>{current.content.meta}</span>
                    <span className="flex items-center gap-1 text-primary animate-pulse">
                      <Zap className="w-3.5 h-3.5" /> {t`EN DIRECT`}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
