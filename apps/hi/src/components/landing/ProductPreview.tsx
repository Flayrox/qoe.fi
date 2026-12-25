'use client';

import React, { useState } from 'react';
import { t } from '@lingui/core/macro';
import { Type, Eye, Coffee, Accessibility } from 'lucide-react';
import { Button } from '@qoe/ui/button';

type FontSize = 'text-base' | 'text-lg' | 'text-xl';

interface ProductPreviewProps {
  config: Record<string, string>;
}

export const ProductPreview = ({ config }: ProductPreviewProps) => {
  const [fontSize, setFontSize] = useState<FontSize>('text-lg');
  const [readingMode, setReadingMode] = useState<'classic' | 'sepia' | 'dyslexia'>('classic');

  const previewTitle = config['preview_title'] || t`L'architecture du silence`;
  const previewContent =
    config['preview_content'] ||
    t`Dans un monde saturé de stimuli, la lecture souveraine n'est pas un acte de consommation, mais une forme de résistance. C'est ici, dans ce Sanctuaire Elfique, que l'esprit retrouve sa trajectoire originelle, loin des algorithmes de capture de l'attention.`;

  const getThemeClasses = () => {
    switch (readingMode) {
      case 'sepia':
        return 'bg-[#f4ecd8] text-[#5b4636] border-[#d3c1a5]';
      case 'dyslexia':
        return 'bg-paper text-paper-foreground font-sans leading-relaxed';
      default:
        return 'bg-[#fcfbf9] text-foreground border-border/60';
    }
  };

  return (
    <section className="py-32 px-6 bg-scrim overflow-hidden">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          {/* Left Side: Controls */}
          <div className="space-y-12">
            <div>
              <span className="font-mono type-size-micro tracking-[0.4em] text-on-media/40 uppercase font-semibold mb-6 block">
                {t`L'expérience sensorielle`}
              </span>
              <h2 className="font-classical text-4xl md:text-6xl text-on-media font-medium tracking-tight mb-8">
                {t`Un confort de lecture absolu.`}
              </h2>
              <p className="font-sans text-on-media/40 text-lg leading-relaxed">
                {t`Testez en direct notre interface adaptative. Ajustez la typographie et l'ambiance pour créer votre propre espace de réflexion.`}
              </p>
            </div>

            {/* Accessibility Controls */}
            <div className="space-y-8 p-8 rounded-[2rem] bg-foreground/40 backdrop-blur-2xl border border-on-media/5">
              <div className="space-y-4">
                <span
                  id="product-preview-size-label"
                  className="flex items-center gap-2 type-size-micro font-mono text-on-media/40 uppercase tracking-widest"
                >
                  <Type className="w-3 h-3" aria-hidden /> {t`Taille du texte`}
                </span>
                <div
                  className="flex gap-2"
                  role="group"
                  aria-labelledby="product-preview-size-label"
                >
                  {/* spacing="free" : segments de largeur égale, px-0 voulu. */}
                  {['text-base', 'text-lg', 'text-xl'].map((size) => (
                    <Button
                      size="auto"
                      spacing="free"
                      key={size}
                      aria-pressed={fontSize === size}
                      onClick={() => setFontSize(size as FontSize)}
                      className={`gap-1.5 flex-1 rounded-xl border py-3 text-sm ${
                        fontSize === size
                          ? 'bg-paper text-paper-foreground border-on-media'
                          : 'bg-paper/5 text-on-media/40 border-on-media/10 hover:border-on-media/20'
                      } leading-[20px] justify-normal inline-block px-0 `}
                    >
                      {size === 'text-base' ? 'A' : size === 'text-lg' ? 'A+' : 'A++'}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <span
                  id="product-preview-mode-label"
                  className="flex items-center gap-2 type-size-micro font-mono text-on-media/40 uppercase tracking-widest"
                >
                  <Eye className="w-3 h-3" aria-hidden /> {t`Mode d'affichage`}
                </span>
                <div
                  className="grid grid-cols-1 gap-3"
                  role="group"
                  aria-labelledby="product-preview-mode-label"
                >
                  {/* spacing="free" : cartes de choix, gap 16 px hors échelle. */}
                  <Button
                    size="auto"
                    spacing="free"
                    aria-pressed={readingMode === 'classic'}
                    onClick={() => setReadingMode('classic')}
                    className={`items-center justify-start gap-4 rounded-xl border p-4 hover:bg-transparent ${
                      readingMode === 'classic'
                        ? 'bg-paper/10 border-on-media/40'
                        : 'bg-paper/5 border-on-media/10 hover:border-on-media/20'
                    } justify-normal `}
                  >
                    <div
                      className="w-6 h-6 rounded-full bg-[#fcfbf9] border border-border"
                      aria-hidden
                    />
                    <span className="text-on-media text-sm font-medium">
                      {t`Sanctuaire Elfique (Clair)`}
                    </span>
                  </Button>
                  <Button
                    size="auto"
                    spacing="free"
                    aria-pressed={readingMode === 'sepia'}
                    onClick={() => setReadingMode('sepia')}
                    className={`items-center justify-start gap-4 rounded-xl border p-4 hover:bg-transparent ${
                      readingMode === 'sepia'
                        ? 'bg-[#f4ecd8]/10 border-[#d3c1a5]/40'
                        : 'bg-paper/5 border-on-media/10 hover:border-on-media/20'
                    } justify-normal `}
                  >
                    <div
                      className="w-6 h-6 rounded-full bg-[#f4ecd8] border border-[#d3c1a5]"
                      aria-hidden
                    />
                    <span className="text-on-media text-sm font-medium">{t`Sépia (Reposant)`}</span>
                  </Button>
                  <Button
                    size="auto"
                    spacing="free"
                    aria-pressed={readingMode === 'dyslexia'}
                    onClick={() => setReadingMode('dyslexia')}
                    className={`items-center justify-start gap-4 rounded-xl border p-4 hover:bg-transparent ${
                      readingMode === 'dyslexia'
                        ? 'bg-paper/10 border-on-media/40'
                        : 'bg-paper/5 border-on-media/10 hover:border-on-media/20'
                    } justify-normal `}
                    iconSize="xl"
                  >
                    <Accessibility className="text-on-media" aria-hidden />
                    <span className="text-on-media text-sm font-medium">{t`Dyslexia Friendly`}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Side: Live Simulation — aperçu décoratif */}
          <div className="relative" aria-hidden="true" data-decorative-preview>
            <div
              className={`relative aspect-[3/4] md:aspect-square w-full rounded-[3rem] p-12 shadow-[0_0_50px_rgba(0,0,0,0.5)] border-2 transition-colors duration-700 overflow-hidden ${getThemeClasses()}`}
            >
              <div
                key={readingMode}
                className="h-full flex flex-col animate-in fade-in-0 duration-300"
              >
                <div className="flex items-center justify-between mb-16 opacity-40">
                  <span className="type-size-micro font-mono uppercase tracking-[0.3em]">
                    {t`Lecture en cours`}
                  </span>
                  <Coffee className="w-4 h-4" />
                </div>

                <div
                  className={`font-classical leading-tight mb-12 tracking-tight ${fontSize === 'text-base' ? 'text-3xl' : fontSize === 'text-lg' ? 'text-4xl' : 'text-5xl'}`}
                >
                  {previewTitle}
                </div>

                <div
                  className={`leading-relaxed ${fontSize} ${readingMode === 'dyslexia' ? 'font-sans font-medium' : 'font-classical'}`}
                >
                  <p className="mb-8">{previewContent}</p>
                  <p className="opacity-60 italic">
                    {t`Continuez à lire pour découvrir l'essence de la souveraineté numérique...`}
                  </p>
                </div>

                <div className="mt-auto pt-12 flex items-center gap-4 opacity-20">
                  <div className="h-1 flex-1 bg-current rounded-full" />
                  <span className="type-size-micro font-mono uppercase">15%</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
