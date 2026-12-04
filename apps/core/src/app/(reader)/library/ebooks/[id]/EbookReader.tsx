'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  Headphones,
  Loader2,
  Lock,
  NotebookPen,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import {
  getEbookOfflinePackAction,
  setEbookProgressAction,
  type EbookDetail,
  type EbookNote,
} from '@qoe/sdk';
import { TextToSpeechProvider, useTextToSpeech } from '@qoe/ui/reader';
import { toast } from '@qoe/ui/toast';
import { sanitizeArticleHtml } from '@qoe/ui/security';
import { Progress } from '@qoe/ui/progress';
import { Select } from '@qoe/ui/select';
import { useFeatureAnnouncement } from '@qoe/ui';
import { cn } from '@qoe/utils';
import { t } from '@lingui/core/macro';
import {
  browserOfflineStorage,
  hasOfflinePackAsync,
  removeOfflinePackAsync,
  saveOfflinePackAsync,
} from '@/lib/offline-store';
import { clampChapter, clampPct } from '../ebooks-helpers';
import { searchEbookChapters, type EbookSearchHit } from '../ebook-search';
import { EbookNotes } from './EbookNotes';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { Tooltip } from '@qoe/ui/tooltip';

/** Sélecteur du conteneur de chapitre : la synthèse vocale y lit ses paragraphes. */
const CHAPTER_SELECTOR = '#ebook-chapter';

/** Paragraphes reconnus (indexation locale ET lecture vocale). */
const PARAGRAPH_SELECTOR = 'p, h2, h3, blockquote, li';

// =====================================================================
// 📖 Lecteur EPUB — un chapitre à la fois, progression synchronisée
// =====================================================================
// La progression est poussée au serveur (debounce 900 ms + à la sortie) :
// elle suit le lecteur d'un appareil à l'autre (last-write-wins assumé).
// L'échec d'enregistrement ne bloque JAMAIS la lecture : on le signale
// discrètement et on continue (la lecture est locale, le confort est en
// plus).
// =====================================================================

// Occurrence surlignée dans un extrait de recherche (jamais de HTML : le
// texte est rendu en JSX, la requête ne peut donc pas injecter de balise).
function Snippet({ hit }: { hit: EbookSearchHit }) {
  const before = hit.snippet.slice(0, hit.matchStart);
  const match = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength);
  const after = hit.snippet.slice(hit.matchStart + hit.matchLength);
  return (
    <span className="text-[11px] text-muted-foreground leading-snug">
      {before}
      <mark className="bg-primary/20 text-foreground rounded px-0.5">{match}</mark>
      {after}
    </span>
  );
}

export interface EbookReaderProps {
  book: EbookDetail;
  initialNotes?: EbookNote[];
  /** Plus : débloque l'écoute (TTS) et l'emport hors-ligne. */
  plus?: boolean;
  /** Chapitre demandé explicitement (clic depuis « mes notes »). */
  initialChapter?: number;
}

/**
 * Enveloppe : la synthèse vocale du lecteur est fournie ici, avec le
 * chapitre comme source de paragraphes — le lecteur de livres réutilise
 * donc EXACTEMENT le moteur TTS des articles (mêmes commandes, même
 * lecteur flottant, même gating Plus).
 */
export function EbookReader(props: EbookReaderProps) {
  return (
    <TextToSpeechProvider
      initialMetadata={{
        title: props.book.title,
        coverUrl: null,
        authorName: props.book.author || null,
        contentSelector: CHAPTER_SELECTOR,
      }}
    >
      <EbookReaderInner {...props} />
    </TextToSpeechProvider>
  );
}

function EbookReaderInner({
  book,
  initialNotes = [],
  plus = false,
  initialChapter,
}: EbookReaderProps) {
  const chapters = book.chapters ?? [];
  const [index, setIndex] = useState(() =>
    clampChapter(
      initialChapter !== undefined ? initialChapter : book.progressChapter,
      chapters.length || 1
    )
  );
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState<EbookNote[]>(initialNotes);
  const [notesOpen, setNotesOpen] = useState(false);
  const [selection, setSelection] = useState<string | null>(null);
  const [draftExcerpt, setDraftExcerpt] = useState<string | null>(null);
  // Reprise « au paragraphe près » : index du premier paragraphe visible.
  const [paragraph, setParagraph] = useState(() => Math.max(0, book.progressParagraph ?? 0));
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const articleRef = useRef<HTMLDivElement>(null);
  const paragraphRef = useRef(paragraph);
  paragraphRef.current = paragraph;
  const previousChapterRef = useRef(index);
  const tts = useTextToSpeech();
  // Le livre est-il déjà emporté ? Résolu de manière asynchrone (IndexedDB + fallback).
  useEffect(() => {
    let mounted = true;
    hasOfflinePackAsync(book.id)
      .then((isSaved) => {
        if (mounted) setOffline(isSaved);
      })
      // IndexedDB peut refuser l'accès (navigation privée, quota) : l'absence de
      // pack est l'état par défaut, pas une raison de rejeter dans le vide.
      .catch(() => {
        if (mounted) setOffline(false);
      });
    return () => {
      mounted = false;
    };
  }, [book.id]);
  // Les chapitres sont déjà dans le client : la recherche est locale (aucun
  // aller-retour par frappe) et bornée (40 extraits max).
  const hits = useMemo(() => searchEbookChapters(chapters, query), [chapters, query]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedAt = useRef(clampChapter(book.progressChapter, chapters.length || 1));
  const latestIndex = useRef(index);
  latestIndex.current = index;

  const pct = chapters.length > 0 ? clampPct(Math.round(((index + 1) / chapters.length) * 100)) : 0;

  const save = useCallback(
    async (chapter: number, para: number) => {
      setState('saving');
      const res = await setEbookProgressAction({ id: book.id, chapter, pct, paragraph: para });
      setState(res.ok ? 'saved' : 'error');
    },
    [book.id, pct]
  );

  // Debounce : une lecture feuilletée ne doit pas générer 30 écritures. On
  // n'écrit rien à l'ouverture (le chapitre n'a pas bougé).
  useEffect(() => {
    if (index === openedAt.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(index, paragraphRef.current), 900);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [index, save]);

  // Le paragraphe visible est suivi au scroll (throttlé) : c'est lui qui
  // permet de rouvrir le livre exactement où on l'a laissé. L'écoute vocale
  // fait autorité quand elle tourne (c'est elle qui « lit »).
  useEffect(() => {
    const container = articleRef.current;
    if (!container) return;
    let frame: number | null = null;
    const onScroll = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const nodes = container.querySelectorAll(PARAGRAPH_SELECTOR);
        let first = 0;
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].getBoundingClientRect().top <= 140) first = i;
          else break;
        }
        setParagraph(first);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [index]);

  // Reprise à l'ouverture : on se replace sur le paragraphe mémorisé, une
  // seule fois (jamais pendant qu'on lit — sinon la page se battrait avec
  // l'utilisateur). Un chapitre demandé explicitement repart du début.
  useEffect(() => {
    if (initialChapter !== undefined || paragraph <= 0) return;
    const nodes = articleRef.current?.querySelectorAll(PARAGRAPH_SELECTOR);
    const target = nodes?.[paragraph] as HTMLElement | undefined;
    target?.scrollIntoView({ block: 'start' });
    // Volontairement au montage uniquement : on se replace UNE fois, jamais
    // pendant la lecture (sinon la page se battrait avec l'utilisateur).
  }, []);

  // Sortie de page (onglet fermé, navigation) : on pousse le dernier
  // chapitre lu — jamais perdu, même sans attendre le debounce.
  useEffect(() => {
    const flush = () => {
      if (latestIndex.current === openedAt.current) return;
      if (timer.current) clearTimeout(timer.current);
      void save(latestIndex.current, paragraphRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [save]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((i) => clampChapter(i + 1, chapters.length));
      if (e.key === 'ArrowLeft') setIndex((i) => clampChapter(i - 1, chapters.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chapters.length]);

  // Changer de chapitre arrête l'écoute : le moteur TTS lit le chapitre
  // affiché, pas la suite d'un autre (un livre ne se lit pas tout seul).
  // Au premier rendu on ne fait RIEN : c'est là qu'on restaure la position.
  // Comparaison avec le chapitre PRÉCÉDENT, pas avec un drapeau de montage :
  // les effets rejoués (StrictMode, Fast Refresh) ne doivent pas remettre le
  // lecteur en haut ni écraser la reprise au paragraphe.
  useEffect(() => {
    if (previousChapterRef.current === index) return;
    previousChapterRef.current = index;
    tts?.stopPlayback();
    setParagraph(0);
    window.scrollTo({ top: 0 });
  }, [index]);

  // Pendant l'écoute, la progression suit la voix (le paragraphe lu est la
  // vérité, même si l'utilisateur ne touche plus au scroll).
  useEffect(() => {
    if (tts?.currentParagraphIndex != null && tts.isPlaying) {
      setParagraph(tts.currentParagraphIndex);
    }
  }, [tts?.currentParagraphIndex, tts?.isPlaying]);

  const chapter = chapters[index];
  // Le HTML du chapitre vient d'un EPUB importé : il traverse la même liste
  // blanche que le corps d'article avant d'être injecté. Un chapitre piégé
  // (script, iframe, ressource distante) est neutralisé, pas exécuté dans la
  // session du lecteur.
  const chapterHtml = useMemo(() => sanitizeArticleHtml(chapter?.html), [chapter?.html]);
  const chapterNotes = notes.filter((n) => n.chapterIndex === index);
  const featureAnnouncement = useFeatureAnnouncement();
  const listen = () => {
    if (!plus) {
      featureAnnouncement.open('audio-tts');
      return;
    }
    tts?.openAndPlay();
  };

  const takeOffline = async () => {
    if (typeof window === 'undefined' || (!window.indexedDB && !browserOfflineStorage())) {
      toast.error(t`Ce navigateur ne permet pas de garder des livres hors-ligne.`);
      return;
    }
    if (!plus) {
      featureAnnouncement.open('offline-reading');
      return;
    }
    if (offline) {
      try {
        await removeOfflinePackAsync(book.id);
        setOffline(false);
        toast.success(t`Livre retiré du hors-ligne.`);
      } catch {
        toast.error(t`Retrait du hors-ligne impossible pour le moment.`);
      }
      return;
    }
    // `busy` est rendu dans un `finally` : une panne Go ou un quota IndexedDB
    // plein ne doit pas laisser le bouton d'emport désactivé à vie.
    setBusy(true);
    try {
      const res = await getEbookOfflinePackAction({ id: book.id });
      if (!res.ok) {
        toast.error(res.error.message || t`Emport impossible pour le moment.`);
        return;
      }
      const saved = await saveOfflinePackAsync(book.id, {
        version: res.data.version,
        kind: 'ebook',
        payload: res.data.book,
      });
      setOffline(saved);
      toast[saved ? 'success' : 'error'](
        saved ? t`Livre emporté (lisible sans réseau).` : t`Stockage plein : livre non emporté.`
      );
    } catch {
      toast.error(t`Emport impossible pour le moment.`);
    } finally {
      setBusy(false);
    }
  };

  // Sélection de texte → on propose de la garder (jamais d'action imposée :
  // le bouton est flottant, la sélection reste utilisable normalement).
  const captureSelection = () => {
    const text = window.getSelection()?.toString().trim() ?? '';
    setSelection(text.length >= 2 ? text.slice(0, 500) : null);
  };

  const keepNotesSorted = (list: EbookNote[]) =>
    [...list].sort(
      (a, b) => a.chapterIndex - b.chapterIndex || a.createdAt.localeCompare(b.createdAt)
    );

  if (!chapter) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-2">
        <p className="text-sm font-semibold">{t`Ce livre ne contient aucun chapitre lisible.`}</p>
        <Link href="/library/ebooks" className="text-xs font-semibold text-primary hover:underline">
          {t`Retour à mes livres`}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* ─── Header ─── */}
      <div className="border-b border-border/40 pb-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Tooltip content={t`Retour à mes livres`}>
              <Link
                href="/library/ebooks"
                className="mt-0.5 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={t`Retour à mes livres`}
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
            </Tooltip>
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-foreground truncate">
                {book.title}
              </h1>
              <p className="text-xs text-muted-foreground truncate">
                {book.author || t`Auteur inconnu`} · {t`chapitre ${index + 1}/${chapters.length}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 mt-1">
            <span className="text-[10px] font-medium text-muted-foreground flex items-center gap-1">
              {state === 'saving' && (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" /> {t`Enregistrement…`}
                </>
              )}
              {state === 'saved' && (
                <>
                  <Check className="w-3 h-3 text-primary" /> {t`Progression enregistrée`}
                </>
              )}
              {state === 'error' && (
                <span className="text-destructive-text">{t`Hors ligne — non enregistré`}</span>
              )}
            </span>
            <Tooltip content={t`Toutes mes notes de lecture`}>
              <Link
                href="/library/ebooks/notes"
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label={t`Toutes mes notes de lecture`}
              >
                <NotebookPen className="w-4 h-4" />
              </Link>
            </Tooltip>
            <Tooltip
              content={
                plus
                  ? t`Écouter ce chapitre (synthèse vocale)`
                  : t`Écoute réservée aux abonnés Plus`
              }
            >
              <Button
                variant="ghost"
                onClick={listen}
                className={cn(
                  'items-center gap-1 p-0 hover:bg-transparent h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! ',
                  tts?.isPlaying
                    ? 'text-primary hover:text-primary'
                    : 'text-muted-foreground hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal '
                )}
                aria-label={
                  plus
                    ? t`Écouter ce chapitre (synthèse vocale)`
                    : t`Écoute réservée aux abonnés Plus`
                }
              >
                <Headphones className="w-4! h-4!" />
                {!plus && <Lock className="w-2.5! h-2.5!" />}
              </Button>
            </Tooltip>
            <Button
              variant="ghost"
              onClick={() => void takeOffline()}
              loading={busy}
              className={cn(
                'items-center gap-1 p-0 hover:bg-transparent h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! ',
                offline
                  ? 'text-primary hover:text-primary'
                  : 'text-muted-foreground hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal '
              )}
              title={
                offline
                  ? t`Retirer du hors-ligne`
                  : plus
                    ? t`Emporter ce livre (lisible sans réseau)`
                    : t`Le hors-ligne est réservé aux abonnés Plus`
              }
            >
              {!busy && <Download className="w-4! h-4!" />}
              {!plus && <Lock className="w-2.5! h-2.5!" />}
            </Button>
            <Tooltip content={t`Mes notes sur ce chapitre`}>
              <Button
                variant="ghost"
                onClick={() => setNotesOpen((v) => !v)}
                className={cn(
                  'items-center gap-1 p-0 hover:bg-transparent h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! ',
                  notesOpen
                    ? 'text-primary hover:text-primary'
                    : 'text-muted-foreground hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal '
                )}
                aria-label={t`Mes notes sur ce chapitre`}
              >
                <StickyNote className="w-4! h-4!" />
                {chapterNotes.length > 0 && (
                  <span className="text-[10px] font-semibold">{chapterNotes.length}</span>
                )}
              </Button>
            </Tooltip>
            <Tooltip content={t`Rechercher dans ce livre`}>
              <Button
                variant="ghost"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  setQuery('');
                }}
                className="p-0 text-muted-foreground hover:bg-transparent hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
                aria-label={t`Rechercher dans ce livre`}
              >
                {searchOpen ? <X className="w-4! h-4!" /> : <Search className="w-4! h-4!" />}
              </Button>
            </Tooltip>
          </div>
        </div>
        {/* Recherche dans le livre (locale, instantanée) */}
        {searchOpen && (
          <div className="space-y-2">
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t`Rechercher dans ce livre…`}
              className="w-full! text-xs! px-3 py-2 rounded-xl bg-muted/50 border border-border/50 focus:outline-none focus:ring-1 focus:ring-primary/40 leading-[16px]! h-auto! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
            />
            {query.trim().length >= 2 && (
              <div className="rounded-xl border border-border/50 bg-card max-h-64 overflow-y-auto divide-y divide-border/40">
                {hits.length === 0 ? (
                  <p className="text-xs text-muted-foreground px-3 py-3">
                    {t`Aucun résultat dans ce livre.`}
                  </p>
                ) : (
                  hits.map((hit, i) => (
                    <Button
                      key={`${hit.chapterIndex}-${i}`}
                      variant="ghost"
                      block
                      onClick={() => setIndex(hit.chapterIndex)}
                      className={cn(
                        'w-full! flex-col items-start justify-start gap-0 rounded-none px-3 py-2 text-left hover:bg-muted/40 h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! ',
                        hit.chapterIndex === index &&
                          'bg-muted/30 h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal '
                      )}
                    >
                      <span className="block text-[10px] font-semibold text-primary mb-0.5">
                        {hit.chapterTitle}
                      </span>
                      <Snippet hit={hit} />
                    </Button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Barre de progression */}
        <Progress value={pct} size="sm" />
      </div>

      {/* ─── Notes du chapitre (table dédiée, privée) ─── */}
      {notesOpen && (
        <EbookNotes
          ebookId={book.id}
          chapterIndex={index}
          chapterTitle={chapter.title || t`Chapitre ${index + 1}`}
          notes={chapterNotes}
          totalCount={notes.length}
          onAdd={(n) => setNotes((prev) => keepNotesSorted([...prev, n]))}
          onUpdate={(n) =>
            setNotes((prev) => keepNotesSorted(prev.map((x) => (x.id === n.id ? n : x))))
          }
          onDelete={(id) => setNotes((prev) => prev.filter((x) => x.id !== id))}
          draftExcerpt={draftExcerpt}
          onDraftConsumed={() => setDraftExcerpt(null)}
        />
      )}

      {/* ─── Chapitre : HTML assaini par liste blanche (sanitizeArticleHtml),
            quel que soit le parseur en amont. Le conteneur porte l'id que lit
            la synthèse vocale. ─── */}
      <div id={CHAPTER_SELECTOR.slice(1)} ref={articleRef} onMouseUp={captureSelection}>
        <article
          className="prose prose-zinc dark:prose-invert max-w-none text-base md:text-lg leading-relaxed text-foreground/90 antialiased"
          dangerouslySetInnerHTML={{ __html: chapterHtml }}
        />
      </div>

      {/* ─── Navigation ─── */}
      <div className="flex items-center justify-between gap-3 border-t border-border/40 pt-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIndex((i) => clampChapter(i - 1, chapters.length))}
          disabled={index === 0}
          className="items-center gap-1.5 rounded-xl border-border/50 bg-muted/60 px-3 py-1.5 text-xs! font-semibold! text-foreground hover:bg-muted leading-[16px]! h-auto! whitespace-normal! justify-normal "
        >
          <ChevronLeft className="w-3.5! h-3.5!" />
          <span>{t`Précédent`}</span>
        </Button>

        <Select
          label={t`Choisir un chapitre`}
          hideLabel
          size="xs"
          className="w-56"
          value={String(index)}
          onValueChange={(value) => setIndex(Number(value))}
          options={chapters.map((chapter, chapterIndex) => ({
            id: String(chapterIndex),
            label: `${chapterIndex + 1}. ${chapter.title || t`Chapitre ${chapterIndex + 1}`}`,
          }))}
        />

        <Button
          variant="solid"
          tone="brand"
          size="sm"
          onClick={() => setIndex((i) => clampChapter(i + 1, chapters.length))}
          disabled={index >= chapters.length - 1}
          className="items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs! font-semibold! leading-[16px]! h-auto! whitespace-normal! justify-normal "
        >
          <span>{t`Suivant`}</span>
          <ChevronRight className="w-3.5! h-3.5!" />
        </Button>
      </div>

      {/* ─── Passage sélectionné : on propose de le garder (aucune action
            imposée, la sélection reste utilisable normalement) ─── */}
      {selection && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-lg w-[calc(100%-2rem)]"
        >
          <div className="rounded-2xl border border-border/60 bg-card shadow-lg px-3 py-2 flex items-center gap-3">
            <p className="text-[11px] italic text-muted-foreground line-clamp-2 flex-1">
              « {selection} »
            </p>
            <Button
              variant="solid"
              tone="brand"
              size="sm"
              onClick={() => {
                setDraftExcerpt(selection);
                setNotesOpen(true);
                setSelection(null);
              }}
              className="shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px]! font-semibold! h-auto! leading-[inherit]! whitespace-normal! justify-normal "
            >
              <StickyNote className="w-3.5! h-3.5!" />
              <span>{t`Noter ce passage`}</span>
            </Button>
            <Button
              variant="ghost"
              shape="icon"
              onClick={() => setSelection(null)}
              className="shrink-0 p-0 text-muted-foreground hover:bg-transparent hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
              title={t`Ignorer`}
              aria-label={t`Ignorer`}
            >
              <X className="w-3.5! h-3.5!" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
