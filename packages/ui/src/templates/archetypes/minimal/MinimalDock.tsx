'use client';

// =====================================================================
// ⚓ MinimalDock.tsx — Dock flottant contextuel Minimal Craft
// =====================================================================
// Fonctions intelligentes :
// 1. Mode Accueil / Sommaire :
//    - Pastille d'accentuation
//    - Bouton d'accès au Sommaire & Rubriques
//    - Bouton d'action direct « S'abonner » ou Soutien
// 2. Mode Article :
//    - Progression de lecture dynamique (% lu et temps restant)
//    - Bouton de retour au Sommaire
//    - Bouton « Partager » (copie du lien dans le presse-papiers avec feedback)
// =====================================================================

import React, { useState, useEffect } from 'react';
import { Share2, Check, ArrowLeft } from 'lucide-react';
import { cn } from '@qoe/utils/cn';
import { CRAFT_DRAWER_ID, SidebarToggleIcon } from '../../../ui/craft-sidebar-drawer';
import { Button } from '../../../primitives/button/button';

export interface MinimalDockProps {
  mode?: 'home' | 'article';
  articleTitle?: string | null;
  itemsCount?: number;
  readingTimeMinutes?: number;
  indicatorColor?: string;
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
  onSubscribeClick?: () => void;
  supportUrl?: string | null;
  className?: string;
}

export function MinimalDock({
  mode = 'home',
  itemsCount = 0,
  readingTimeMinutes = 4,
  indicatorColor = '#F97316',
  isDrawerOpen,
  onToggleDrawer,
  onSubscribeClick,
  supportUrl,
  className,
}: MinimalDockProps) {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [copied, setCopied] = useState(false);

  // Suivi dynamique du pourcentage de lecture sur la page article
  useEffect(() => {
    if (mode !== 'article') return;

    const handleScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (totalHeight > 0) {
        const progress = Math.min(
          100,
          Math.max(0, Math.round((window.scrollY / totalHeight) * 100))
        );
        setScrollProgress(progress);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [mode]);

  const handleShare = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const remainingMinutes = Math.max(1, Math.round(readingTimeMinutes * (1 - scrollProgress / 100)));

  return (
    <div
      data-footer="true"
      className={cn(
        'footer_root fixed bottom-6 max-sm:bottom-4 left-1/2 -translate-x-1/2 z-drawer select-none pointer-events-auto rounded-[20px] shadow-lg border border-border/50 bg-background/90 backdrop-blur-md px-3 py-1.5',
        className
      )}
    >
      <div className="flex items-center gap-2">
        {mode === 'article' ? (
          /* ── DOCK CONTEXTUEL ARTICLE : CONFORT DE LECTURE & ACTIONS ── */
          <>
            {/* Bouton retour Accueil */}
            <a
              href="/"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-muted text-foreground transition-all cursor-pointer text-xs group"
              title="Retour à l'accueil"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span className="font-medium hidden sm:inline">Accueil</span>
            </a>

            <div className="h-3 w-px bg-border/60" />

            {/* Bouton Sommaire */}
            <Button
              type="button"
              variant="link"
              onClick={onToggleDrawer}
              className="gap-1.5 rounded-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              title={isDrawerOpen ? 'Fermer le sommaire' : 'Ouvrir le sommaire'}
              aria-expanded={isDrawerOpen}
              aria-controls={CRAFT_DRAWER_ID}
            >
              <SidebarToggleIcon isOpen={isDrawerOpen} size={13} />
              <span className="font-medium hidden sm:inline">Sommaire</span>
            </Button>

            <div className="h-3 w-px bg-border/60" />

            {/* Progression dynamique de lecture */}
            <div className="flex items-center gap-2 px-2.5 py-1 text-xs text-muted-foreground">
              <span
                className="w-2 h-2 rounded-full shrink-0 shadow-2xs"
                style={{ backgroundColor: indicatorColor }}
              />
              <span className="font-medium text-foreground">{scrollProgress}% lu</span>
              <span className="text-muted-foreground/40 hidden sm:inline">·</span>
              <span className="type-size-xs hidden sm:inline">
                {scrollProgress >= 95 ? 'Terminé' : `${remainingMinutes} min restantes`}
              </span>
            </div>

            <div className="h-3 w-px bg-border/60" />

            {/* Bouton Partager */}
            <Button
              type="button"
              variant="link"
              onClick={handleShare}
              className="gap-1.5 rounded-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Copier le lien"
              aria-label="Copier le lien"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-success-text" />
                  <span className="type-size-xs font-medium text-success-text">Copié</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="type-size-xs hidden sm:inline">Partager</span>
                </>
              )}
            </Button>
          </>
        ) : (
          /* ── DOCK CONTEXTUEL ACCUEIL : EXPLORATION & ABONNEMENT ── */
          <>
            {/* Bouton d'accès au Sommaire */}
            <Button
              type="button"
              variant="link"
              onClick={onToggleDrawer}
              className="group gap-2 rounded-full px-3.5 py-1.5 text-xs text-foreground hover:bg-muted"
              aria-expanded={isDrawerOpen}
              aria-controls={CRAFT_DRAWER_ID}
            >
              <div
                className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs transition-transform group-hover:scale-110"
                style={{ backgroundColor: indicatorColor }}
              />
              <span className="font-semibold tracking-tight">Index</span>
              {itemsCount > 0 && (
                <span className="type-size-xs text-muted-foreground">({itemsCount})</span>
              )}
              <SidebarToggleIcon isOpen={isDrawerOpen} size={13} />
            </Button>

            {/* Séparateur */}
            <div className="h-3.5 w-px bg-border/60" />

            {/* Bouton S'abonner / Soutenir */}
            {supportUrl ? (
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-full text-xs font-semibold text-on-media shadow-2xs transition-transform active:scale-95"
                style={{ backgroundColor: indicatorColor }}
              >
                S'abonner
              </a>
            ) : onSubscribeClick ? (
              <Button
                type="button"
                variant="solid"
                tone="neutral"
                size="xs"
                onClick={onSubscribeClick}
                className="rounded-full px-3 text-xs font-semibold text-on-media shadow-2xs active:scale-95"
                style={{ backgroundColor: indicatorColor }}
              >
                S'abonner
              </Button>
            ) : (
              <Button
                type="button"
                variant="link"
                onClick={onToggleDrawer}
                className="rounded-full px-2.5 py-1 type-size-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-expanded={isDrawerOpen}
                aria-controls={CRAFT_DRAWER_ID}
              >
                Rubriques
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
