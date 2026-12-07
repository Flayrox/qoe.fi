'use client';

// =====================================================================
// 🧭 exit-interstitial.tsx — Apple-esque External Redirection Interstitial
// =====================================================================
// Design de haute précision inspiré des dialogues macOS/iOS et de l'artisanat
// de Rauno Freiberg (rauno.me).
// Compact, élégant, flou en verre, typographie chirurgicale.
// =====================================================================

import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { ArrowUpRight, ArrowLeft } from 'lucide-react';
import { Button } from '../primitives/button/button';

interface ParsedUrlInfo {
  isValid: boolean;
  hostname: string;
  displayUrl: string;
  isHttps: boolean;
}

export function parseExternalUrl(rawUrl?: string | null): ParsedUrlInfo {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { isValid: false, hostname: '', displayUrl: '', isHttps: false };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { isValid: false, hostname: '', displayUrl: '', isHttps: false };
  }

  try {
    const parsed = new URL(trimmed);
    const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    if (!isHttp) {
      return { isValid: false, hostname: '', displayUrl: '', isHttps: false };
    }

    return {
      isValid: true,
      hostname: parsed.hostname.replace(/^www\./, ''),
      displayUrl: parsed.href,
      isHttps: parsed.protocol === 'https:',
    };
  } catch {
    return { isValid: false, hostname: '', displayUrl: '', isHttps: false };
  }
}

// ── 1. MODALE IN-SITU STYLE APPLE / MACOS HUD ────────────────────────

export interface ExitInterstitialModalProps {
  isOpen: boolean;
  targetUrl: string | null;
  sourceName?: string;
  onClose: () => void;
}

export function ExitInterstitialModal({
  isOpen,
  targetUrl,
  sourceName,
  onClose,
}: ExitInterstitialModalProps) {
  if (!isOpen || !targetUrl) return null;

  const parsed = parseExternalUrl(targetUrl);
  if (!parsed.isValid) return null;

  const handleProceed = () => {
    window.open(parsed.displayUrl, '_blank', 'noopener,noreferrer');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-modal-title"
      className="fixed inset-0 z-modal flex items-center justify-center p-4 select-none animate-in fade-in duration-150"
    >
      {/* Voile flou en verre liquide sombre */}
      <div
        role="presentation"
        className="fixed inset-0 bg-scrim/30 dark:bg-scrim/50 backdrop-blur-md transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Boîtier flottant compact (format HUD Apple / Linear) */}
      <div className="relative w-full max-w-[360px] rounded-2xl bg-card/95 backdrop-blur-2xl border border-border/60 shadow-[0_20px_50px_rgba(0,0,0,0.18)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)] p-5 text-left space-y-3.5 animate-in zoom-in-95 duration-150">
        {/* En-tête horizontal épuré */}
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-muted/60 border border-border/40 text-foreground shrink-0 mt-0.5">
            <ArrowUpRight className="w-4 h-4" />
          </div>
          <div className="space-y-0.5 min-w-0 flex-1">
            <h3
              id="exit-modal-title"
              className="type-size-md font-semibold text-foreground tracking-tight leading-tight truncate"
            >
              Ouvrir {parsed.hostname} ?
            </h3>
            <p className="type-size-xs text-muted-foreground leading-normal line-clamp-2">
              Lien externe vers un site tiers hors de {sourceName || 'cette publication'}.
            </p>
          </div>
        </div>

        {/* Barre d'URL discrète */}
        <div className="px-3 py-1.5 rounded-lg bg-muted/30 border border-border/40 text-xs text-muted-foreground truncate select-all">
          <span className="text-foreground/90">{parsed.displayUrl}</span>
        </div>

        {/* Actions ergonomiques Apple : Annuler à gauche, Action à droite */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={onClose}
            className="rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          >
            Annuler
          </Button>
          <Button
            type="button"
            variant="solid"
            tone="neutral"
            size="md"
            onClick={handleProceed}
            className="gap-1 rounded-lg text-xs font-medium shadow-2xs active:scale-[0.98]"
          >
            <span>Ouvrir</span>
            <ArrowUpRight className="size-3 opacity-70" />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── 2. CONTEXTE & HOOK POUR USAGE PROGRAMMATIQUE ──────────────────────

interface ExitInterstitialContextValue {
  openExitWarning: (url: string, sourceName?: string) => void;
  closeExitWarning: () => void;
}

const ExitInterstitialContext = createContext<ExitInterstitialContextValue | null>(null);

export function useExitInterstitial() {
  const ctx = useContext(ExitInterstitialContext);
  if (!ctx) {
    return {
      // Hors provider, on ouvre directement — mais jamais une URL que
      // `parseExternalUrl` refuse (`javascript:`, `data:`, `blob:`). Sinon un
      // appelant pouvait exécuter un schéma arbitraire sans passer par le
      // dialogue de sortie.
      openExitWarning: (url: string) => {
        if (typeof window === 'undefined') return;
        const parsed = parseExternalUrl(url);
        if (!parsed.isValid) return;
        window.open(parsed.displayUrl, '_blank', 'noopener,noreferrer');
      },
      closeExitWarning: () => {},
    };
  }
  return ctx;
}

export interface ExitInterstitialProviderProps {
  sourceName?: string;
  children: React.ReactNode;
}

export function ExitInterstitialProvider({
  sourceName: defaultSourceName,
  children,
}: ExitInterstitialProviderProps) {
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    url: string | null;
    sourceName?: string;
  }>({
    isOpen: false,
    url: null,
    sourceName: defaultSourceName,
  });

  const openExitWarning = useCallback(
    (url: string, sourceName?: string) => {
      setModalState({
        isOpen: true,
        url,
        sourceName: sourceName ?? defaultSourceName,
      });
    },
    [defaultSourceName]
  );

  const closeExitWarning = useCallback(() => {
    setModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const value = useMemo(
    () => ({ openExitWarning, closeExitWarning }),
    [openExitWarning, closeExitWarning]
  );

  return (
    <ExitInterstitialContext.Provider value={value}>
      {children}
      <ExitInterstitialModal
        isOpen={modalState.isOpen}
        targetUrl={modalState.url}
        sourceName={modalState.sourceName}
        onClose={closeExitWarning}
      />
    </ExitInterstitialContext.Provider>
  );
}

// ── 3. INTERCEPTEUR DÉCLARATIF DE CLICS SUR LIENS EXTERNES ───────────

export interface ExternalLinkInterceptorProps {
  sourceName?: string;
  className?: string;
  children: React.ReactNode;
}

export function ExternalLinkInterceptor({
  sourceName,
  className,
  children,
}: ExternalLinkInterceptorProps) {
  const { openExitWarning } = useExitInterstitial();

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Clic modifié (Cmd/Ctrl/Shift/Alt) ou clic du milieu : le navigateur doit
    // ouvrir un onglet, pas un dialogue. L'interception ne concerne que le
    // clic gauche simple.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

    const anchor = target.closest('a');
    if (!anchor) return;

    // Ne pas intercepter les liens d'articles, les liens internes ou marqués explicitement
    if (
      anchor.hasAttribute('data-article-link') ||
      anchor.hasAttribute('data-internal') ||
      anchor.hasAttribute('data-no-exit-interstitial')
    ) {
      return;
    }

    const href = anchor.getAttribute('href');
    if (!href) return;

    // Liens relatifs, ancres locales, protocoles spéciaux : navigation interne immédiate
    if (
      href.startsWith('/') ||
      href.startsWith('#') ||
      href.startsWith('?') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:')
    ) {
      return;
    }

    try {
      const urlObj = new URL(
        href,
        typeof window !== 'undefined' ? window.location.href : 'http://localhost'
      );
      // Même origine : lien interne
      if (typeof window !== 'undefined' && urlObj.origin === window.location.origin) {
        return;
      }

      // Domaines de l'écosystème Qoefi (tenants, plateformes, dev local)
      const hostname = urlObj.hostname.toLowerCase();
      if (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === 'qoe.fi' ||
        hostname.endsWith('.qoe.fi') ||
        hostname === 'lvh.me' ||
        hostname.endsWith('.lvh.me') ||
        hostname === 'qoe.test' ||
        hostname.endsWith('.qoe.test')
      ) {
        return;
      }

      // Lien externe authentique : interception et ouverture du dialogue
      e.preventDefault();
      e.stopPropagation();
      openExitWarning(urlObj.href, sourceName);
    } catch {
      // URL malformée : laisser le comportement natif
    }
  };

  return (
    <div onClickCapture={handleClickCapture} className={className}>
      {children}
    </div>
  );
}

// ── 4. CARTE DE SORTIE ÉDITORIALE POUR PAGE STANDALONE (/exit) ───────

export interface ExitCardProps {
  targetUrl?: string | null;
  publisherName?: string;
  onBackUrl?: string;
}

export function ExitCard({ targetUrl, publisherName, onBackUrl = '/' }: ExitCardProps) {
  const parsed = parseExternalUrl(targetUrl);

  return (
    <div className="mx-auto w-full max-w-lg py-16 sm:py-24 select-none text-left">
      <div className="space-y-6">
        {/* Kicker typographique */}
        <div className="flex items-center gap-2 type-size-xs font-medium tracking-wider uppercase text-muted-foreground">
          <ArrowUpRight className="w-3.5 h-3.5 text-foreground" />
          <span>Redirection externe</span>
        </div>

        {/* Titre & Sous-titre éditoriaux */}
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
            {parsed.isValid ? `Ouvrir ${parsed.hostname}` : 'Redirection introuvable'}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-md">
            {publisherName ? (
              <>
                Ce lien vous redirige vers un site tiers hors de{' '}
                <span className="font-medium text-foreground">{publisherName}</span>.
              </>
            ) : (
              'Ce lien ouvre une ressource extérieure.'
            )}
          </p>
        </div>

        {/* Ligne d'URL épurée */}
        {parsed.isValid ? (
          <div className="p-3.5 rounded-xl bg-muted/20 border border-border/40 text-xs text-foreground/90 select-all break-all">
            {parsed.displayUrl}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-muted/20 border border-border/40 text-xs text-muted-foreground">
            L’adresse fournie est incomplète ou utilise un protocole non reconnu.
          </div>
        )}

        {/* Actions horizontales Apple */}
        <div className="flex items-center gap-3 pt-2">
          {parsed.isValid && (
            <a
              href={parsed.displayUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-medium bg-foreground text-background hover:opacity-90 active:scale-[0.98] transition-all shadow-2xs"
            >
              <span>Continuer vers le site</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
            </a>
          )}

          <a
            href={onBackUrl}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Retourner</span>
          </a>
        </div>
      </div>
    </div>
  );
}
