'use client';

// =====================================================================
// 🪟 ArticleOverlayProvider — une seule surcouche pour toute l'app
// =====================================================================
// 📖 Pourquoi ici et pas dans une page : un article doit pouvoir s'ouvrir
//    PAR-DESSUS n'importe quelle page (feed, profil, recherche, historique,
//    bibliothèque) sans la démonter. Tant que le drawer appartenait au feed,
//    ouvrir un article depuis un profil était une navigation complète — donc
//    un feed rechargé au retour.
//
// 🎯 Le contrat tient en trois idées :
//    1. UN propriétaire. Ce provider rend le drawer une seule fois, dans le
//       layout `(reader)`. Les pages déclarent qu'elles ouvrent un article,
//       elles ne possèdent pas la surcouche.
//    2. L'URL reste la vérité. On pousse l'URL canonique de l'article dans
//       l'historique : partage, retour navigateur et rechargement continuent
//       de fonctionner. `popstate` referme la surcouche.
//    3. On ne restaure pas le scroll, on le préserve. La page dessous n'est
//       jamais démontée : `window.scrollY` ne bouge pas. On capture malgré
//       tout une ancre (l'élément marqué `data-overlay-anchor` en haut de
//       viewport) pour rattraper les cas où le verrou de scroll du drawer ou
//       une revalidation décalent le contenu.
// =====================================================================

import React from 'react';
import { t } from '@lingui/core/macro';
import { getArticleThreadAction as getArticleThread } from '@qoe/sdk/actions/feed';

async function fetchArticleThread(slug: string, signal?: AbortSignal) {
  try {
    const res = await fetch(`/api/articles/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (res.status === 404) {
      return { ok: false as const, error: 'article-introuvable' };
    }
    if (res.ok) {
      const json = await res.json();
      if (json && json.ok && json.data) {
        return json;
      }
    }
  } catch (err) {
    // Abandon explicite (timeout, démontage, requête remplacée) : on ne
    // relance pas la Server Action, qui attendrait tout autant.
    if (signal?.aborted) throw err;
    // Sinon la route API locale a échoué : on tente la server action.
  }
  return getArticleThread(slug);
}
import type { CanonicalDocument, SpotlightRange } from '@qoe/ui/annotations';
import { ArticleReaderDrawer } from '@/components/social/ArticleReaderDrawer';
import { captureBase, restorePosition, type BasePosition } from '@/components/overlay/position';
import {
  HISTORY_KEY,
  buildArticleUrl,
  buildPlaceholder,
  isOverlayState,
  readCachedArticle,
  rememberArticle,
  type OpenArticleInput,
  type OverlayArticle,
  type OverlayHistoryState,
  type OverlaySource,
  type OverlayUserProfile,
} from './overlay-state';
import { decodeUrlSegment } from '@qoe/config/article-url';

export type {
  OpenArticleInput,
  OverlayArticle,
  OverlayQuoteContext,
  OverlaySource,
  OverlayUserProfile,
} from './overlay-state';

export interface OpenArticleOptions {
  source?: OverlaySource;
  spotlight?: SpotlightRange | null;
  canonicalDocument?: CanonicalDocument | null;
  /** Remplace l'entrée d'historique courante au lieu d'en empiler une. */
  replace?: boolean;
}

export interface ArticleOverlayApi {
  openArticle: (input: OpenArticleInput, options?: OpenArticleOptions) => void;
  closeArticle: () => void;
  isOpen: boolean;
  activeSlug: string | null;
}

/**
 * Au-delà de ce délai, le chargement d'article est considéré comme perdu :
 * sans lui, une requête suspendue (réseau mobile, Go lent) ne rejette jamais
 * et la coquille du drawer restait en squelette indéfiniment.
 */
const ARTICLE_THREAD_TIMEOUT_MS = 10_000;

const ARTICLE_TIMEOUT_MESSAGE = 'article-timeout';

/**
 * Borne une tâche réseau : sans cela, une requête qui ne se résout ni ne
 * rejette (fetch suspendu) laisserait la promesse pendante pour toujours, même
 * si l'`AbortSignal` est levé. `onTimeout` sert à annuler la requête pour de bon.
 */
async function withArticleTimeout<T>(task: Promise<T>, onTimeout: () => void): Promise<T> {
  let timeoutId: number | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      onTimeout();
      reject(new Error(ARTICLE_TIMEOUT_MESSAGE));
    }, ARTICLE_THREAD_TIMEOUT_MS);
  });
  try {
    return await Promise.race([task, timeout]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

const ArticleOverlayContext = React.createContext<ArticleOverlayApi | null>(null);

/**
 * API de la surcouche. `null` hors provider : une carte rendue isolément
 * (test, vitrine) doit pouvoir retomber sur une navigation classique au lieu
 * de planter.
 */
export function useArticleOverlay(): ArticleOverlayApi | null {
  return React.useContext(ArticleOverlayContext);
}

function toOverlayArticle(
  raw: NonNullable<
    Extract<Awaited<ReturnType<typeof getArticleThread>>, { ok: true }>['data']['article']
  >
): OverlayArticle {
  const author = (raw.author ?? {}) as Record<string, unknown>;
  return {
    ...raw,
    author: {
      id: String(author.id ?? ''),
      name: typeof author.name === 'string' ? author.name : null,
      username: typeof author.username === 'string' ? author.username : null,
      logoUrl: typeof author.logoUrl === 'string' ? author.logoUrl : null,
      heroText: typeof author.heroText === 'string' ? author.heroText : null,
      subdomain: typeof author.subdomain === 'string' ? author.subdomain : null,
      customDomain: typeof author.customDomain === 'string' ? author.customDomain : null,
      isCertified: Boolean(author.isCertified),
      type: typeof author.type === 'string' ? author.type : null,
      accentColor: typeof author.accentColor === 'string' ? author.accentColor : null,
      isFollowed: Boolean(author.isFollowed),
      journalist: (author.journalist as OverlayArticle['author']['journalist']) ?? null,
    },
  };
}

export function ArticleOverlayProvider({
  children,
  currentUserProfile,
}: {
  children: React.ReactNode;
  currentUserProfile: OverlayUserProfile;
}) {
  const [article, setArticle] = React.useState<OverlayArticle | null>(null);
  const [canonicalDocument, setCanonicalDocument] = React.useState<CanonicalDocument | null>(null);
  const [spotlight, setSpotlight] = React.useState<SpotlightRange | null>(null);
  const [source, setSource] = React.useState<OverlaySource | undefined>(undefined);
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeSlug, setActiveSlug] = React.useState<string | null>(null);

  const baseRef = React.useRef<BasePosition | null>(null);
  const slugRef = React.useRef<string | null>(null);
  const openRef = React.useRef(false);
  // Vrai seulement si l'entrée d'historique courante est la nôtre. Une
  // ouverture en `replace` (deep-link) n'a rien à dépiler : fermer doit
  // réécrire l'URL de base, pas remonter dans l'historique de l'app.
  const pushedRef = React.useRef(false);
  const requestRef = React.useRef(0);
  const requestAbortRef = React.useRef<AbortController | null>(null);
  const focusRef = React.useRef<HTMLElement | null>(null);
  const prefetchingRef = React.useRef<Set<string>>(new Set());
  // Dernier article ouvert : sert à relancer la requête après un remontage.
  const pendingInputRef = React.useRef<OpenArticleInput | null>(null);
  const teardownTimerRef = React.useRef<number | null>(null);

  /**
   * Précharge un article sans l'ouvrir : le clic suivant n'attend plus le
   * réseau. Dédupliqué par slug, et silencieux en cas d'échec — un prefetch
   * qui rate ne doit jamais produire d'erreur visible.
   */
  const prefetchArticle = React.useCallback((slug: string) => {
    if (!slug || readCachedArticle(slug) || prefetchingRef.current.has(slug)) return;
    prefetchingRef.current.add(slug);
    // Le prefetch est un bonus, mais il ne doit pas rester suspendu pour
    // toujours : même borne de temps que l'ouverture.
    const controller = new AbortController();
    void withArticleTimeout(fetchArticleThread(slug, controller.signal), () => controller.abort())
      .then((res) => {
        if (res.ok && res.data?.article) {
          rememberArticle(slug, toOverlayArticle(res.data.article));
        }
      })
      .catch(() => {
        /* silencieux : le prefetch est un bonus */
      })
      .finally(() => prefetchingRef.current.delete(slug));
  }, []);

  // Démontage : on coupe la requête en cours (aucune écriture dans un arbre
  // démonté) et le timer de sortie différée. Un remontage d'effets (React
  // StrictMode en développement) relance la requête via l'effet de reprise
  // ci-dessous : annuler ici ne condamne donc plus le tiroir au squelette.
  React.useEffect(
    () => () => {
      requestAbortRef.current?.abort();
      requestAbortRef.current = null;
      if (teardownTimerRef.current) {
        window.clearTimeout(teardownTimerRef.current);
        teardownTimerRef.current = null;
      }
    },
    []
  );

  const teardown = React.useCallback(() => {
    if (!openRef.current) return;

    const base = baseRef.current;
    openRef.current = false;
    pushedRef.current = false;
    slugRef.current = null;
    setActiveSlug(null);
    setIsOpen(false);
    setSpotlight(null);
    setCanonicalDocument(null);
    // On garde l'article le temps que l'animation de sortie se joue — sauf
    // si une nouvelle ouverture a eu lieu entre-temps.
    if (teardownTimerRef.current) {
      window.clearTimeout(teardownTimerRef.current);
    }
    teardownTimerRef.current = window.setTimeout(() => {
      if (!openRef.current) setArticle(null);
      teardownTimerRef.current = null;
    }, 320);

    if (base) restorePosition(base);

    const origin = focusRef.current;
    focusRef.current = null;
    if (origin && typeof origin.focus === 'function') {
      origin.focus({ preventScroll: true });
    }
  }, []);

  /**
   * Requête du thread d'article, isolée de l'ouverture pour être rejouable :
   * le démontage d'effets annule la requête en cours (aucune écriture dans un
   * arbre démonté), et un remontage d'effets — React StrictMode en
   * développement — la relance via l'effet de reprise plus bas.
   */
  const requestArticle = React.useCallback((input: OpenArticleInput) => {
    const slug = input.slug;
    const token = ++requestRef.current;
    // Une seule requête d'article à la fois : la nouvelle annule l'ancienne,
    // et un délai borne l'attente (R128).
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    pendingInputRef.current = input;

    void withArticleTimeout(fetchArticleThread(slug, controller.signal), () => controller.abort())
      .then((res) => {
        if (token !== requestRef.current) return;
        if (res.ok && res.data?.article) {
          const article = toOverlayArticle(res.data.article);
          setArticle(article);
          if (res.data.canonicalDocument) {
            setCanonicalDocument(res.data.canonicalDocument);
          }
          rememberArticle(slug, article);

          // 🎯 Synchroniser l'URL avec l'URL canonique résolue une fois l'article chargé
          const canonicalUrl = buildArticleUrl(article, slug);
          if (
            canonicalUrl &&
            typeof window !== 'undefined' &&
            window.location.pathname !== canonicalUrl
          ) {
            window.history.replaceState({ [HISTORY_KEY]: true, slug }, '', canonicalUrl);
          }
          return;
        }
        const errMsg = !res.ok ? res.error : 'article-introuvable';
        throw new Error(typeof errMsg === 'string' ? errMsg : 'article-introuvable');
      })
      .catch((err: unknown) => {
        if (token !== requestRef.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        const timedOut = msg === ARTICLE_TIMEOUT_MESSAGE;
        // Démontage ou requête remplacée : plus personne n'attend ce résultat.
        if (controller.signal.aborted && !timedOut) return;

        // Si l'action a changé après un déploiement ou erreur de chunk client
        if (
          msg.includes('Failed to find Server Action') ||
          msg.includes('older or newer deployment') ||
          msg.includes('ChunkLoadError')
        ) {
          window.location.reload();
          return;
        }

        // Panne, délai dépassé ou article introuvable : on affiche un état propre
        // dans le drawer au lieu de le laisser bloqué en squelette de chargement.
        setArticle((prev) => ({
          ...(prev ?? buildPlaceholder(input)),
          isLoading: false,
          isError: true,
          errorMessage: timedOut
            ? t`Le chargement a pris trop de temps. Vérifiez votre connexion et réessayez.`
            : msg === 'article-introuvable' || msg.toLowerCase().includes('introuvable')
              ? t`Cet article n'est plus accessible ou est en cours de modification.`
              : t`Impossible de charger l'article. Vérifiez votre connexion puis réessayez.`,
        }));
      });
  }, []);

  // ─── Reprise après remontage d'effets ───────────────────────────────
  // Le nettoyage de démontage annule la requête en cours. En développement,
  // React StrictMode démonte puis remonte les effets, et l'ouverture en
  // deep-link (effet one-shot de `FeedDashboard`) ne rejoue pas : sans cette
  // reprise, `/:owner/a/:slug` restait sur son squelette pour de bon
  // (mesuré avant correctif). Une requête déjà en vol n'est jamais doublée.
  React.useEffect(() => {
    const pending = pendingInputRef.current;
    if (!pending || !openRef.current || requestAbortRef.current) return;
    requestArticle(pending);
  }, [requestArticle]);

  const openArticle = React.useCallback(
    (input: OpenArticleInput, options: OpenArticleOptions = {}) => {
      const slug = (input.slug ?? '').trim();
      if (!slug) return;

      // Annuler tout timer de teardown en cours pour ne pas écraser l'article ouvert
      if (teardownTimerRef.current) {
        window.clearTimeout(teardownTimerRef.current);
        teardownTimerRef.current = null;
      }

      // Déjà à l'écran : on ne refetch pas et on n'empile pas une deuxième
      // entrée d'historique (le clic peut venir d'un lien ET de son handler).
      if (openRef.current && slugRef.current === slug) return;

      const wasOpen = openRef.current;
      if (!wasOpen) {
        focusRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        baseRef.current = captureBase();
      }

      const url = buildArticleUrl(input, slug);
      const state: OverlayHistoryState = { [HISTORY_KEY]: true, slug };
      if (options.replace || wasOpen) {
        window.history.replaceState(state, '', url);
      } else {
        window.history.pushState(state, '', url);
        pushedRef.current = true;
      }

      openRef.current = true;
      slugRef.current = slug;
      setActiveSlug(slug);

      const quote = input.quoteContext;
      setSpotlight(
        options.spotlight ?? (quote ? { start: quote.start, end: quote.end, sha: quote.sha } : null)
      );
      setSource(options.source ?? 'feed');
      setCanonicalDocument(options.canonicalDocument ?? null);
      setIsOpen(true);
      // Un article préchargé s'ouvre avec son contenu, pas avec une coquille.
      const cached = readCachedArticle(slug);
      setArticle((prev) =>
        prev && prev.slug === slug && prev.content ? prev : (cached ?? buildPlaceholder(input))
      );

      requestArticle(input);
    },
    [requestArticle]
  );

  const closeArticle = React.useCallback(() => {
    if (pushedRef.current && isOverlayState(window.history.state)) {
      // Notre entrée est courante : on la dépile, `popstate` termine le
      // travail (et gère aussi le bouton retour du navigateur).
      window.history.back();
      return;
    }
    const base = baseRef.current;
    if (base) window.history.replaceState(null, '', base.path);
    teardown();
  }, [teardown]);

  // ─── Retour navigateur / rechargement d'état ───────────────────────
  React.useEffect(() => {
    const onPopState = () => {
      const state = window.history.state;
      if (isOverlayState(state)) {
        if (state.slug !== slugRef.current) {
          openArticle({ slug: state.slug }, { replace: true, source: 'direct' });
        }
        return;
      }
      teardown();
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [openArticle, teardown]);

  // ─── Délégation : les liens qui ne portent pas de handler React ────
  // Les cartes câblées appellent l'API directement ; ceci couvre les liens
  // rendus côté serveur (historique, articles similaires, bibliothèque) et
  // évite d'avoir à réécrire chaque liste.
  React.useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target as Element | null;
      const link = target?.closest?.('a[data-article-link]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.hasAttribute('download')) return;

      const url = new URL(link.href, window.location.origin);
      const isInternal =
        url.origin === window.location.origin ||
        url.hostname === 'localhost' ||
        url.hostname.endsWith('.qoe.fi') ||
        url.hostname.endsWith('.lvh.me') ||
        url.hostname.endsWith('.qoe.test');
      if (!isInternal && !link.dataset.articleSlug) return;

      const slug =
        link.dataset.articleSlug ||
        decodeUrlSegment(url.pathname.split('/').filter(Boolean).pop() ?? '');
      if (!slug) return;

      const owner =
        link.dataset.articleOwner ||
        link.dataset.articleAuthor ||
        link.dataset.articlePublisher ||
        (() => {
          const parts = url.pathname.split('/').filter(Boolean);
          const aIdx = parts.indexOf('a');
          if (aIdx > 0 && parts[aIdx - 1] && parts[aIdx - 1] !== 'article') {
            return decodeUrlSegment(parts[aIdx - 1]);
          }
          const hostParts = url.hostname.split('.');
          if (
            hostParts.length > 2 &&
            hostParts[0] &&
            !['www', 'api', 'studio', 'admin', 'auth'].includes(hostParts[0])
          ) {
            return hostParts[0];
          }
          return undefined;
        })();

      event.preventDefault();
      openArticle({
        slug,
        title: link.dataset.articleTitle || undefined,
        author: owner ? { id: 'loading', username: owner } : undefined,
      });
    };

    // Phase capture : `next/link` appelle `preventDefault` puis `router.push`
    // depuis son propre onClick (phase bulle). En capture, on voit le clic
    // avant lui ; il voit ensuite `defaultPrevented` et renonce à naviguer.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [openArticle]);

  // ─── Prefetch à l'intention ───────────────────────────────────────
  // Survol : on attend 120 ms (survoler en passant ne déclenche rien).
  // Focus clavier : immédiat, l'intention est explicite.
  React.useEffect(() => {
    let timer: number | undefined;

    const slugFrom = (target: EventTarget | null): string | null => {
      const link = (target as Element | null)?.closest?.('a[data-article-link]');
      if (!(link instanceof HTMLAnchorElement)) return null;
      return link.dataset.articleSlug || null;
    };

    const onPointerOver = (event: PointerEvent) => {
      const slug = slugFrom(event.target);
      if (!slug) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => prefetchArticle(slug), 120);
    };

    const onPointerOut = () => window.clearTimeout(timer);

    const onFocusIn = (event: FocusEvent) => {
      const slug = slugFrom(event.target);
      if (slug) prefetchArticle(slug);
    };

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [prefetchArticle]);

  // ─── Focus : on entre dans la surcouche, pas dans la page ─────────
  React.useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="article-drawer"]');
      if (!panel) return;
      if (!panel.hasAttribute('tabindex')) panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const value = React.useMemo<ArticleOverlayApi>(
    () => ({ openArticle, closeArticle, isOpen, activeSlug }),
    [openArticle, closeArticle, isOpen, activeSlug]
  );

  return (
    <ArticleOverlayContext.Provider value={value}>
      {children}
      <ArticleReaderDrawer
        isOpen={isOpen}
        article={article}
        canonicalDocument={canonicalDocument}
        onClose={closeArticle}
        initialSource={source}
        spotlight={spotlight}
        currentUserProfile={currentUserProfile}
      />
    </ArticleOverlayContext.Provider>
  );
}
