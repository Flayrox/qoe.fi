'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { getMarkRange } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import Collaboration from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import { NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { MarkType, Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  scheduleArticleAction,
  setArticleAllowDownloadAction,
  submitRevisionToOriginAction,
  unpublishArticleAction,
} from '@qoe/sdk/actions/articles';
import { Button } from '@qoe/ui/button';
import { toast } from '@qoe/ui/toast';
import { resolveAppUrl } from '@qoe/config';
import { useAutoSaveArticle, type AutoSavePayload } from '@qoe/sdk';
import type { EditorCapabilities, ArticleReviewFeedback } from '@qoe/sdk/actions/articles';
import { GitFork, Loader2, MessageSquare, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { ArticleInspectorDrawer } from '@/app/(creator)/analytics/components/ArticleInspectorModal';
import { compressImage } from '@/lib/image-compressor';
import { uploadImageToRoute, IMAGE_FOLDERS } from '@qoe/supabase/storage';
import {
  ImageEditorDialog,
  type ImageEditorPreset,
  type ImageEditorResult,
} from '@qoe/ui/ui/ImageEditorDialog';
import { PaywallDivider } from '../extensions/PaywallDivider';
import { ArticleImage } from '../extensions/ArticleImage';
import { AnnotationMark } from '../extensions/AnnotationMark';
import { ParagraphFormatting } from '../extensions/ParagraphFormatting';
import { NavigableListKeymap, NavigableListItem } from '../extensions/NavigableLists';
import { ImageGallery, GalleryImage } from '../extensions/ImageGallery';
import { AltCoverage, ALT_DETAILS_EVENT } from '../extensions/AltCoverage';
import { useCollaborationSession } from '../hooks/useCollaborationSession';
import { useTransientMessage } from '../hooks/useTransientMessage';
import { computePayloadHash } from '../lib/payload-hash';
import {
  computeAutoSeoDescription,
  parseFutureScheduleDraft,
  resolveArticleCategoryPath,
} from '../lib/article-settings';
import { currentTimeZoneLabel, toDateTimeLocalValue } from '../lib/datetime';
import { normalizeLinkUrl } from '../lib/link';
import { countImagesWithoutAlt } from '../lib/accessibility';
import { missingAltPositions } from '../lib/alt-coverage';
import { handleEditorKeyDown } from '../lib/editor-keydown';
import type { ArticleAttributionDraft } from './ArticleAttributionEditor';
import { EditorHeader } from './EditorHeader';
import { EditorStatusBar } from './EditorStatusBar';
import { SelectionToolbar } from './SelectionToolbar';
import { EditorToolbar } from './EditorToolbar';
import { EditorSettingsDrawer } from './EditorSettingsDrawer';
import { CoverUploader } from './CoverUploader';
import { AnnotationNotePanel } from './AnnotationNotePanel';
import { LinkEditorPanel } from './LinkEditorPanel';
import { ImageDetailsPanel, type ImageDetails } from './ImageDetailsPanel';
import { PublishModal, type PublishOptions } from './PublishModal';
import { PublishReadinessDialog } from './PublishReadinessDialog';
import { MediaAssetPickerDialog } from './MediaAssetPickerDialog';
import { AiSuggestionDialog } from './AiSuggestionDialog';
import { ReaderPreviewDialog } from './ReaderPreviewDialog';
import { SourcesDialog } from './SourcesDialog';
import { generateEditorAssistAction, type EditorAssistTask } from '../actions/ai-assist';
import { ArticleDiffModal } from './ArticleDiffModal';
import { ArticleHistoryModal } from './ArticleHistoryModal';
import { RecoverArticleModal } from './RecoverArticleModal';
import { PastedAnnotationsDialog, type DetectedBracketAnnotation } from './PastedAnnotationsDialog';
import { EditorShortcutsPanel } from './EditorShortcutsPanel';
import { Input } from '@qoe/ui/input';

const BRACKET_ANNOTATION_TEST_REGEX = /\{([^{}\n]+?)\}\s*\(([^()\n]+?)\)/;
const BRACKET_ANNOTATION_GLOBAL_REGEX = /\{([^{}\n]+?)\}\s*\(([^()\n]+?)\)/g;

type EditorImageBatch = {
  files: File[];
  index: number;
  mode: 'single' | 'gallery' | 'edit-existing';
  results: File[];
  src: string;
};

/**
 * Parcourt les blocs de texte du document ProseMirror à partir de `minPos`
 * pour détecter les motifs `{Texte annoté}(Contenu de l'annotation)` et
 * calculer leurs positions exactes `[from, to]` dans le document.
 */
function findBracketAnnotations(doc: ProseMirrorNode, minPos = 0): DetectedBracketAnnotation[] {
  const results: DetectedBracketAnnotation[] = [];

  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name === 'codeBlock') return false;

    // Chaque caractère de blockText correspond exactement à `pos + 1 + index`
    // dans le document ProseMirror (les feuilles inline comme <br> valent '\n').
    let blockText = '';
    node.forEach((child) => {
      if (child.isText && child.text) {
        blockText += child.text;
      } else {
        blockText += '\n'.repeat(child.nodeSize);
      }
    });

    BRACKET_ANNOTATION_GLOBAL_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = BRACKET_ANNOTATION_GLOBAL_REGEX.exec(blockText)) !== null) {
      const matchStart = match.index;
      const matchEnd = matchStart + match[0].length;
      const from = pos + 1 + matchStart;
      const to = pos + 1 + matchEnd;
      if (from < minPos) continue;

      const targetText = match[1];
      const noteText = match[2].trim();
      if (!targetText.trim() || !noteText) continue;

      const beforeStart = Math.max(0, matchStart - 45);
      const afterEnd = Math.min(blockText.length, matchEnd + 45);
      const contextBefore =
        (beforeStart > 0 ? '…' : '') +
        blockText.slice(beforeStart, matchStart).replace(/\n+/g, ' ');
      const contextAfter =
        blockText.slice(matchEnd, afterEnd).replace(/\n+/g, ' ') +
        (afterEnd < blockText.length ? '…' : '');

      results.push({
        from,
        to,
        targetText,
        noteText,
        contextBefore,
        contextAfter,
      });
    }

    return false;
  });

  return results;
}

/**
 * Convertit une occurrence `{Texte}(Note)` à `[match.from, match.to]` en
 * texte `Texte` porteur de `annotationMark`, tout en préservant les marques
 * inline existantes (gras, italique, souligné, liens) à l'intérieur de `{...}`.
 */
function convertBracketMatchInTr(
  tr: Transaction,
  markType: MarkType,
  match: DetectedBracketAnnotation,
  noteOverride?: string
) {
  const note = (noteOverride ?? match.noteText).trim() || match.noteText;
  const targetEndInMatch = match.from + 1 + match.targetText.length;
  // 1. Supprimer le suffixe `}(Note)`
  tr.delete(targetEndInMatch, match.to);
  // 2. Supprimer l'accolade ouvrante `{`
  tr.delete(match.from, match.from + 1);
  // 3. Poser la marque d'annotation officielle sur `Texte`
  tr.addMark(match.from, match.from + match.targetText.length, markType.create({ note }));
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return fallback;
}

/** Tolérance horizontale élargie autour du début d'une ligne visuelle. */
const LINE_START_SNAP_PX = 48;

/**
 * Si le clic tombe près du début d'une ligne visuelle (marge gauche ou début de mot),
 * renvoie la position exacte de ce début.
 */
function snapToVisualLineStart(view: EditorView, pos: number, event: MouseEvent): number | null {
  if (event.button !== 0 || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) {
    return null;
  }

  try {
    const $pos = view.state.doc.resolve(pos);
    if (!$pos.parent.isTextblock || $pos.parent.type.name === 'codeBlock') return null;

    // Détection directe du début de ligne visuelle à la même hauteur clientY
    const domRect = view.dom.getBoundingClientRect();
    const lineStartCoords = view.posAtCoords({
      left: domRect.left + 6,
      top: event.clientY,
    });

    if (lineStartCoords && lineStartCoords.pos !== undefined) {
      const startCoords = view.coordsAtPos(lineStartCoords.pos, 1);
      const distance = event.clientX - startCoords.left;
      if (distance >= -LINE_START_SNAP_PX && distance <= LINE_START_SNAP_PX) {
        return lineStartCoords.pos;
      }
    }

    return null;
  } catch {
    return null;
  }
}

const EMPTY_ATTRIBUTIONS: ArticleAttributionDraft[] = [];

export interface EditorProps {
  initialTitle?: string;
  initialSlug?: string;
  initialContent?: string;
  initialLiveContent?: string | null;
  initialHasUnpublishedChanges?: boolean;
  initialReviewFeedback?: ArticleReviewFeedback | null;
  initialImageUrl?: string | null;
  initialCoverAlt?: string;
  initialCoverDecorative?: boolean;
  initialPublished?: boolean;
  initialScheduledAt?: string | null;
  initialStatus?: string;
  initialIsPremium?: boolean;
  initialCategoryId?: string | null;
  initialSeoTitle?: string | null;
  initialSeoDescription?: string | null;
  initialLanguage?: string;
  initialAllowPublicAnnotations?: boolean;
  initialAllowComments?: boolean;
  initialAllowDownload?: boolean;
  initialEmailStatus?: 'NOT_SENT' | 'SENDING' | 'SENT' | 'FAILED' | null;
  initialEmailSentAt?: string | null;
  initialEmailSentCount?: number;
  initialAuthorId?: string;
  initialCanEdit?: boolean;
  initialIsAuthorSovereignCopy?: boolean;
  initialOriginArticleId?: string | null;
  initialOriginPublisherName?: string | null;
  initialSovereignCopyId?: string | null;
  initialAttributions?: ArticleAttributionDraft[];
  collaborationRoomId?: string;
  collaborationEnabled?: boolean;
  subdomain?: string;
  categories?: { id: string; name: string; parentId?: string | null; slug?: string }[];
  isSaving?: boolean;
  capabilities?: EditorCapabilities;
  onSave: (data: {
    title: string;
    content: string;
    imageUrl: string | null;
    coverAlt?: string;
    coverDecorative?: boolean;
    slug: string;
    published: boolean;
    scheduledAt?: string | null;
    status?: string;
    isPremium: boolean;
    categoryId: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    language?: string;
    allowPublicAnnotations?: boolean;
    allowComments?: boolean;
    allowDownload?: boolean;
    attributions?: ArticleAttributionDraft[];
    sendEmail?: boolean;
    emailSubject?: string;
    emailPreviewText?: string;
  }) => Promise<{ id?: string } | void>;
  onDiscardDraft?: () => Promise<void> | void;
  onReview?: (approve: boolean, comment?: string) => Promise<void> | void;
  onBack?: () => void;
}

export function Editor({
  initialTitle = '',
  initialSlug = '',
  initialContent = '',
  initialLiveContent = null,
  initialHasUnpublishedChanges = false,
  initialReviewFeedback = null,
  initialImageUrl = null,
  initialCoverAlt = '',
  initialCoverDecorative = false,
  initialPublished = false,
  initialStatus = 'DRAFT',
  initialScheduledAt = null,
  initialIsPremium = false,
  initialCategoryId = null,
  initialSeoTitle = '',
  initialSeoDescription = '',
  initialLanguage = '',
  initialAllowPublicAnnotations = true,
  initialAllowComments = true,
  initialAllowDownload = true,
  initialEmailStatus = null,
  initialEmailSentAt = null,
  initialEmailSentCount = 0,
  initialAuthorId,
  initialCanEdit = true,
  initialIsAuthorSovereignCopy = false,
  initialOriginArticleId = null,
  initialOriginPublisherName = null,
  initialSovereignCopyId = null,
  initialAttributions = EMPTY_ATTRIBUTIONS,
  collaborationRoomId,
  // ⚠️ Désactivé par défaut tant que l'échange de jeton avec le serveur de
  // collaboration n'est pas fiable : avec Yjs actif, le corps de l'article
  // venait du document partagé — vide quand la connexion était refusée — et
  // l'éditeur s'ouvrait donc sur une page blanche malgré un contenu en base.
  // Une fois l'auth temps réel validée, repasser ce défaut à `true`.
  collaborationEnabled = false,
  subdomain,
  categories = [],
  isSaving = false,
  capabilities,
  onSave,
  onDiscardDraft,
  onReview,
  onBack,
}: EditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [slug, setSlug] = useState(initialSlug);
  const [imageUrl, setImageUrl] = useState<string | null>(initialImageUrl);
  const [coverAlt, setCoverAlt] = useState(initialCoverAlt);
  const [coverDecorative, setCoverDecorative] = useState(initialCoverDecorative);
  const [published, setPublished] = useState(initialPublished);
  const [liveContent, setLiveContent] = useState<string | null>(initialLiveContent);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState<boolean>(
    initialHasUnpublishedChanges
  );
  const [reviewFeedback, setReviewFeedback] = useState<ArticleReviewFeedback | null>(
    initialReviewFeedback
  );
  const [showDiffModal, setShowDiffModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showRecoverModal, setShowRecoverModal] = useState(false);
  const [revisionPending, setRevisionPending] = useState(false);
  const [status, setStatus] = useState<string>(initialStatus || 'DRAFT');
  const [scheduledAt, setScheduledAt] = useState<string | null>(initialScheduledAt ?? null);
  const [scheduleDraft, setScheduleDraft] = useState(() =>
    toDateTimeLocalValue(initialScheduledAt)
  );
  const [schedulePending, setSchedulePending] = useState(false);
  const [isPremium, setIsPremium] = useState(initialIsPremium);
  const [categoryId, setCategoryId] = useState<string | null>(initialCategoryId);
  const [seoTitle, setSeoTitle] = useState(initialSeoTitle || '');
  const [seoDescription, setSeoDescription] = useState(initialSeoDescription || '');
  const [language, setLanguage] = useState(initialLanguage || '');
  const [allowPublicAnnotations, setAllowPublicAnnotations] = useState(
    initialAllowPublicAnnotations
  );
  const [allowComments, setAllowComments] = useState(initialAllowComments);
  const [allowDownload, setAllowDownload] = useState(initialAllowDownload);
  const [downloadSaving, setDownloadSaving] = useState(false);
  const [attributions, setAttributions] = useState<ArticleAttributionDraft[]>(initialAttributions);

  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadCount, setUploadCount] = useState(0);
  // Progression par fichier : le compteur global ne disait pas quel fichier
  // bloquait une galerie lourde, ni combien restaient à envoyer.
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [imageBatch, setImageBatch] = useState<EditorImageBatch | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [showPreflight, setShowPreflight] = useState(false);
  const [showBodyLibrary, setShowBodyLibrary] = useState(false);
  const [showReaderPreview, setShowReaderPreview] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [aiDialog, setAiDialog] = useState<{
    task: EditorAssistTask;
    loading: boolean;
    error: string | null;
    suggestions: string[];
  } | null>(null);
  const [publishWarnings, setPublishWarnings] = useState<string[]>([]);
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showAuthorAnnotationModal, setShowAuthorAnnotationModal] = useState(false);
  const [linkPopover, setLinkPopover] = useState<{ top: number; left: number } | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [imageDetailsPosition, setImageDetailsPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [imageDetails, setImageDetails] = useState<ImageDetails>({
    alt: '',
    caption: '',
    credit: '',
  });
  const [imageDetailsTarget, setImageDetailsTarget] = useState<'image' | 'galleryImage'>('image');
  // Position du nœud au moment où le panneau s'ouvre : une pièce jointe peut
  // arriver après un clic ailleurs, et `updateAttributes` suivrait alors la
  // nouvelle sélection au lieu de l'image d'origine.
  const imageDetailsNodePosRef = useRef<number | null>(null);
  const imageDetailsNodeSrcRef = useRef<string | null>(null);
  const [authorNoteInput, setAuthorNoteInput] = useState('');
  const [selectedQuoteForAnnotation, setSelectedQuoteForAnnotation] = useState('');
  // Un message d'annotation vit 3 s, avec un seul minuteur (cf. le hook).
  const annotationNotice = useTransientMessage();
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number } | null>(
    null
  );
  const [pastedAnnotationQueue, setPastedAnnotationQueue] = useState<{
    matches: DetectedBracketAnnotation[];
    currentIndex: number;
    totalCount: number;
    convertedCount: number;
  } | null>(null);
  const [isDocked, setIsDocked] = useState(false);
  // Garde-fou de chargement. Tant que le document de l'article n'est pas
  // réellement dans l'éditeur, aucune sauvegarde ne doit partir : un éditeur
  // encore vide renvoyait un corps vide au serveur et écrasait le brouillon
  // (l'indicateur annonçait « enregistré » alors que le contenu était perdu).
  const [contentReady, setContentReady] = useState(false);
  const contentReadyRef = useRef(false);
  const lastSavedHashRef = useRef<string>('');
  const persistedIdRef = useRef<string | undefined>(collaborationRoomId);

  const uploadAbortRef = useRef<AbortController | null>(null);
  const bodyImageInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const toolbarSentinelRef = useRef<HTMLDivElement>(null);
  const openAnnotationPopoverRef = useRef<(text?: string, existingNote?: string) => void>(() => {});
  const openLinkPopoverRef = useRef<() => void>(() => {});
  const openImageDetailsRef = useRef<() => void>(() => {});
  // Position du dernier mousedown : distingue un clic simple d'un glisser.
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  // Type du dernier pointeur réel (`mouse`, `touch`, `pen`). Une media query
  // globale ne suffit pas : les appareils hybrides alternent les deux.
  const lastPointerTypeRef = useRef<string | null>(null);
  // Sélection capturée à l'ouverture du panneau : le focus passe au textarea,
  // mais la note doit s'appliquer au passage d'origine, pas au curseur perdu.
  const annotationRangeRef = useRef<{ from: number; to: number } | null>(null);
  const scanPastedAnnotationsRef = useRef<(minPos: number) => void>(() => {});

  const timeZoneLabel = useMemo(() => currentTimeZoneLabel(), []);

  const bodyImagePresets = useMemo<ImageEditorPreset[]>(
    () => [
      {
        id: 'article-body',
        label: t`Article`,
        aspect: 16 / 9,
        width: 1600,
        height: 900,
      },
    ],
    []
  );

  const galleryImagePresets = useMemo<ImageEditorPreset[]>(
    () => [
      {
        id: 'article-gallery',
        label: t`Galerie`,
        aspect: 4 / 3,
        width: 1200,
        height: 900,
      },
    ],
    []
  );

  // Un import multipart est découpé en une passe de recadrage par fichier.
  // Le batch ne touche au document qu'une fois toutes les images validées.
  const openImageBatch = useCallback((files: File[], mode: 'single' | 'gallery') => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (images.length !== files.length) {
      setError(t`Certains fichiers ne sont pas des images valides.`);
    } else {
      setError(null);
    }
    if (images.length === 0) return;

    setImageBatch({
      files: images,
      index: 0,
      mode,
      results: [],
      src: URL.createObjectURL(images[0]),
    });
  }, []);

  const imageBatchSrc = imageBatch?.src;
  useEffect(() => {
    if (!imageBatchSrc) return;
    return () => URL.revokeObjectURL(imageBatchSrc);
  }, [imageBatchSrc]);

  const {
    collaborationDoc,
    collaborationProvider,
    collabUser,
    peerCount,
    connected: collaborationConnected,
    status: collaborationStatus,
    synced: collaborationSynced,
    unsyncedChanges: collaborationUnsyncedChanges,
    lastError: collaborationError,
    reconnect: retryCollaboration,
  } = useCollaborationSession({
    enabled: collaborationEnabled,
    roomId: collaborationRoomId,
  });

  // Détection de l'amarrage de la barre d'outils sous le header (56px).
  useEffect(() => {
    const sentinel = toolbarSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(([entry]) => setIsDocked(!entry.isIntersecting), {
      rootMargin: '-56px 0px 0px 0px',
      threshold: 0,
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // ─── Refs d'état frais pour l'auto-save ────────────────────────────────
  const editorStateRef = useRef({
    title,
    slug,
    published,
    status,
    scheduledAt,
    isPremium,
    categoryId,
    seoTitle,
    seoDescription,
    language,
    imageUrl,
    coverAlt,
    coverDecorative,
    allowPublicAnnotations,
    allowComments,
    allowDownload,
    attributions,
  });
  editorStateRef.current = {
    title,
    slug,
    published,
    status,
    scheduledAt,
    isPremium,
    categoryId,
    seoTitle,
    seoDescription,
    language,
    imageUrl,
    coverAlt,
    coverDecorative,
    allowPublicAnnotations,
    allowComments,
    allowDownload,
    attributions,
  };
  const scheduleAutoSaveRef = useRef<(p: AutoSavePayload) => void>(() => {});

  const editor = useEditor({
    // Éditeur monté côté client uniquement (contenu chargé depuis les props) :
    // l'option explicite coupe l'avertissement SSR de Tiptap et évite une
    // double construction du document.
    immediatelyRender: false,
    editable: initialCanEdit,
    extensions: [
      // StarterKit v3 fournit déjà Underline : l'importer en plus créait un
      // doublon d'extension (« Duplicate extension names found: ['underline'] »).
      // Son UndoRedo est incompatible avec l'historique Yjs : on le désactive
      // dès que la collaboration est active (c'est Collaboration qui fournit
      // alors undo/redo).
      StarterKit.configure({
        undoRedo: collaborationDoc ? false : undefined,
        // `Tab` doit rester une touche de navigation. Les variantes ci-dessous
        // retirent les raccourcis de tabulation des listes ; l'imbrication
        // passe par la barre d'outils. `CodeBlock` est déjà sans capture par
        // défaut, on le fige explicitement pour éviter une régression.
        listItem: false,
        listKeymap: false,
        codeBlock: { enableTabIndentation: false },
        // Liens fournis par StarterKit v3 : jamais ouverts au clic dans
        // l'éditeur (on veut pouvoir éditer le texte), et uniquement des
        // schémas sûrs en sortie HTML.
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          defaultProtocol: 'https',
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
          isAllowedUri: (url) => normalizeLinkUrl(url) !== null,
        },
      }),
      // Invite affichée dans un corps vide : sans elle, le document neuf
      // s'ouvrait sur un rectangle blanc sans aucune indication.
      Placeholder.configure({
        placeholder: () => t`Commencez à écrire votre article…`,
        emptyEditorClass: 'is-editor-empty',
      }),
      // Compteurs officiels Tiptap : ils suivent les transactions sans
      // reparcourir tout le document à chaque frappe.
      CharacterCount,
      NavigableListItem,
      NavigableListKeymap,
      ParagraphFormatting,
      TableKit.configure({ table: { resizable: false } }),
      PaywallDivider,
      AnnotationMark,
      ArticleImage.configure({
        HTMLAttributes: {
          class: 'rounded-2xl border border-border/40 my-10 max-w-full h-auto shadow-sm',
        },
      }),
      ImageGallery,
      GalleryImage,
      AltCoverage,
      ...(collaborationDoc
        ? [
            Collaboration.configure({ document: collaborationDoc, field: 'default' }),
            ...(collaborationProvider && collabUser
              ? [
                  CollaborationCaret.configure({
                    provider: collaborationProvider,
                    user: collabUser,
                  }),
                ]
              : []),
          ]
        : []),
    ],
    content: collaborationDoc ? '' : initialContent,
    editorProps: {
      attributes: {
        // `.article-prose` = la feuille de la page publiée. L'éditeur perdait
        // ses puces et ses numéros (le reset Tailwind les supprime) : les
        // listes apparaissaient comme des lignes de texte sans repère.
        class: t`qoe-editor article-prose max-w-none text-foreground font-sans`,
      },
      handleDOMEvents: {
        pointerdown: (_view, event) => {
          lastPointerTypeRef.current = event.pointerType || null;
          return false;
        },
        mousedown: (_view, event) => {
          pointerDownRef.current = { x: event.clientX, y: event.clientY };
          return false;
        },
      },
      handleClickOn: (_view, _pos, node) => {
        if (node.type.name === 'image' || node.type.name === 'galleryImage') {
          openImageDetailsRef.current();
          return true;
        }
        return false;
      },
      handleClick: (view, pos, event) => {
        // Un glisser, un double-clic ou un Shift+clic construit une sélection :
        // on ne la remplace pas. Un simple clic, même après une sélection
        // existante, doit pouvoir viser le début de ligne. L'ouverture de la
        // note reste réservée au modificateur ou au tap.
        const down = pointerDownRef.current;
        const moved = down ? Math.hypot(event.clientX - down.x, event.clientY - down.y) : 0;
        if (event.detail !== 1 || event.shiftKey || moved > 4) return false;

        // Sur un écran tactile, Alt+clic n'existe pas : un tap sur une
        // annotation ouvre directement sa note. On garde le snap de début de
        // ligne pour la souris, où il est réellement utile.
        // Le type vient de l'événement (`pointerdown`), pas d'une media query
        // globale : sur un appareil hybride, une souris doit conserver le snap
        // de début de ligne même si l'écran est tactile.
        const lastPointerType = lastPointerTypeRef.current;
        const coarsePointer =
          lastPointerType !== null
            ? lastPointerType === 'touch' || lastPointerType === 'pen'
            : typeof window !== 'undefined' &&
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(pointer: coarse)').matches;

        if (!coarsePointer) {
          // Marge de manœuvre au début d'une ligne visuelle.
          const lineStart = snapToVisualLineStart(view, pos, event);
          if (lineStart !== null) {
            view.dispatch(
              view.state.tr.setSelection(TextSelection.create(view.state.doc, lineStart))
            );
            return true;
          }
        }

        if (!(coarsePointer || event.altKey || event.metaKey || event.ctrlKey)) return false;

        const $pos = view.state.doc.resolve(pos);
        const markType = view.state.schema.marks.annotationMark;
        if (!markType) return false;

        let foundMark: { note: string; text: string; from: number; to: number } | null = null;
        $pos.parent.nodesBetween(0, $pos.parent.content.size, (node, offset) => {
          const mark = node.marks.find((m) => m.type === markType);
          if (mark) {
            const abs = $pos.start() + offset;
            if (abs <= $pos.pos && abs + node.nodeSize >= $pos.pos) {
              const note = (mark.attrs.note as string) || '';
              // Une marque peut être découpée en plusieurs nœuds texte par
              // le gras ou l'italique : on sélectionne toute l'annotation,
              // pas seulement le fragment cliqué.
              const range = getMarkRange($pos, markType, note ? { note } : undefined);
              foundMark = {
                note,
                text: range
                  ? view.state.doc.textBetween(range.from, range.to, '\n')
                  : node.text || '',
                from: range?.from ?? abs,
                to: range?.to ?? abs + node.nodeSize,
              };
            }
          }
        });

        if (foundMark) {
          const { note, text, from, to } = foundMark;
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
          openAnnotationPopoverRef.current(text, note);
          return true;
        }
        return false;
      },
      handleKeyDown: (view, event) =>
        handleEditorKeyDown(view, event, {
          openImageDetails: () => openImageDetailsRef.current(),
          openLink: () => openLinkPopoverRef.current(),
          openAnnotation: () => openAnnotationPopoverRef.current(),
        }),
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length > 0) {
          event.preventDefault();
          openImageBatch(files, files.length > 1 ? 'gallery' : 'single');
          return true;
        }
        return false;
      },
      handlePaste: (view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((file) =>
          file.type.startsWith('image/')
        );
        if (files.length > 0) {
          event.preventDefault();
          openImageBatch(files, files.length > 1 ? 'gallery' : 'single');
          return true;
        }
        const pastedText = event.clipboardData?.getData('text/plain') ?? '';
        const pastedHtml = event.clipboardData?.getData('text/html') ?? '';
        if (
          BRACKET_ANNOTATION_TEST_REGEX.test(pastedText) ||
          BRACKET_ANNOTATION_TEST_REGEX.test(pastedHtml)
        ) {
          const startScanPos = Math.max(0, view.state.selection.from - 2);
          setTimeout(() => {
            scanPastedAnnotationsRef.current(startScanPos);
          }, 0);
        }
        return false;
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      // Un `setContent` de chargement ou de seed ne doit jamais déclencher
      // d'auto-save : le contenu n'est pas encore celui de l'auteur.
      if (!contentReadyRef.current) return;
      setHasUnsavedChanges(true);
      const s = editorStateRef.current;
      if (!s.title.trim()) return;
      // Même forme de payload que `draftSnapshot()` côté rendu : la
      // déduplication du hook compare des objets équivalents.
      scheduleAutoSaveRef.current({ ...s, content: currentEditor.getHTML() });
    },
  });

  const insertUploadedImages = useCallback(
    (urls: string[], mode: 'single' | 'gallery') => {
      if (!editor || urls.length === 0) return;
      if (mode === 'gallery' || urls.length > 1) {
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'imageGallery',
            content: urls.map((url) => ({
              type: 'galleryImage',
              attrs: { src: url, alt: '' },
            })),
          })
          .run();
      } else {
        editor.chain().focus().setImage({ src: urls[0] }).run();
      }
      setHasUnsavedChanges(true);
    },
    [editor]
  );

  const cancelUpload = useCallback(() => {
    uploadAbortRef.current?.abort();
  }, []);

  const uploadCroppedImages = useCallback(
    async (files: File[], mode: 'single' | 'gallery') => {
      if (!editor || files.length === 0) return;

      const controller = new AbortController();
      uploadAbortRef.current = controller;
      const urls: string[] = [];

      try {
        setIsUploading(true);
        setUploadCount(files.length);
        setError(null);
        setUploadProgress({ current: 0, total: files.length, fileName: files[0].name });

        for (let index = 0; index < files.length; index += 1) {
          if (controller.signal.aborted) break;
          const file = files[index];
          setUploadProgress({
            current: index + 1,
            total: files.length,
            fileName: file.name,
          });
          const url = await uploadImageToRoute(
            file,
            '/api/articles/upload',
            IMAGE_FOLDERS.articles,
            { signal: controller.signal }
          );
          urls.push(url);
          setUploadCount((count) => Math.max(0, count - 1));
        }

        // Une annulation ne jette pas le travail déjà envoyé : les images
        // terminées sont insérées, les suivantes sont simplement abandonnées.
        insertUploadedImages(urls, mode);
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          insertUploadedImages(urls, mode);
        } else {
          setError(getErrorMessage(err, t`Échec de l'upload de l'image.`));
        }
      } finally {
        if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
        setIsUploading(false);
        setUploadCount(0);
        setUploadProgress(null);
      }
    },
    [editor, insertUploadedImages]
  );

  const handleImageBatchApply = useCallback(
    async ({ file }: ImageEditorResult) => {
      if (!imageBatch) return;

      if (imageBatch.mode === 'edit-existing') {
        setImageBatch(null);
        setIsUploading(true);
        try {
          const url = await uploadImageToRoute(
            file,
            '/api/articles/upload',
            IMAGE_FOLDERS.articles
          );
          if (editor && imageDetailsTarget) {
            editor.chain().focus().updateAttributes(imageDetailsTarget, { src: url }).run();
            setHasUnsavedChanges(true);
          }
        } catch (err: unknown) {
          setError(getErrorMessage(err, t`Échec de l'upload de l'image.`));
        } finally {
          setIsUploading(false);
        }
        return;
      }

      const results = [...imageBatch.results, file];
      const nextIndex = imageBatch.index + 1;

      if (nextIndex < imageBatch.files.length) {
        setImageBatch({
          ...imageBatch,
          index: nextIndex,
          results,
          src: URL.createObjectURL(imageBatch.files[nextIndex]),
        });
        return;
      }

      const mode = imageBatch.mode;
      setImageBatch(null);
      await uploadCroppedImages(results, mode);
    },
    [imageBatch, uploadCroppedImages]
  );

  // ─── Annotation d'auteur ───────────────────────────────────────────────
  const openAnnotationPopover = useCallback(
    (text?: string, existingNote?: string) => {
      if (!editor) return;

      const selection = editor.state.selection;
      const editingExisting = editor.isActive('annotationMark');
      if (selection.empty && !editingExisting && text === undefined) {
        annotationNotice.show(t`Sélectionnez d'abord un passage de texte à annoter.`);
        return;
      }

      const markType = editor.state.schema.marks.annotationMark;
      const existingRange =
        editingExisting && markType
          ? getMarkRange(
              selection.$from,
              markType,
              existingNote ? { note: existingNote } : undefined
            )
          : undefined;
      annotationRangeRef.current =
        existingRange ??
        (selection.from < selection.to ? { from: selection.from, to: selection.to } : null);

      let quote = text;
      if (quote === undefined) {
        const from = existingRange?.from ?? selection.from;
        const to = existingRange?.to ?? selection.to;
        quote = editor.state.doc.textBetween(from, to, '\n');
        if (!quote && selection.$from.parent.isTextblock) {
          quote = selection.$from.parent.textBetween(0, selection.$from.parent.content.size, '\n');
        }
      }
      setSelectedQuoteForAnnotation(quote || '');
      setAuthorNoteInput(
        existingNote !== undefined
          ? existingNote
          : editor.getAttributes('annotationMark').note || ''
      );

      // Ancrer le panneau sur la sélection ProseMirror, pas sur la sélection
      // DOM : cette dernière est perdue dès qu'on clique dans la barre
      // flottante, et le panneau partait alors en haut de l'écran.
      let anchor: { top: number; left: number } | null = null;
      try {
        const start = editor.view.coordsAtPos(selection.from);
        const end = selection.empty ? start : editor.view.coordsAtPos(selection.to);
        const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
        const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 900;
        anchor = {
          top: Math.max(70, Math.min(viewportHeight - 280, end.bottom + 4)),
          left: Math.max(16, Math.min(viewportWidth - 400, start.left)),
        };
      } catch {
        anchor = null;
      }

      setPopoverPosition(
        anchor ?? {
          top: 100,
          left: typeof window !== 'undefined' ? Math.max(20, (window.innerWidth - 380) / 2) : 100,
        }
      );
      setShowAuthorAnnotationModal(true);
    },
    [editor]
  );

  useEffect(() => {
    openAnnotationPopoverRef.current = openAnnotationPopover;
  }, [openAnnotationPopover]);

  // ─── Détection des annotations au collage `{Texte}(Note)` ──────────────
  const focusBracketMatch = useCallback(
    (match: DetectedBracketAnnotation) => {
      if (!editor) return;
      try {
        const tr = editor.state.tr.setSelection(
          TextSelection.create(editor.state.doc, match.from, match.to)
        );
        editor.view.dispatch(tr.scrollIntoView());
      } catch {
        // Ignorer si la position est hors bornes
      }
    },
    [editor]
  );

  const scanPastedAnnotations = useCallback(
    (minPos: number) => {
      if (!editor) return;
      const matches = findBracketAnnotations(editor.state.doc, minPos);
      if (matches.length === 0) return;
      setPastedAnnotationQueue({
        matches,
        currentIndex: 1,
        totalCount: matches.length,
        convertedCount: 0,
      });
      focusBracketMatch(matches[0]);
    },
    [editor, focusBracketMatch]
  );

  useEffect(() => {
    scanPastedAnnotationsRef.current = scanPastedAnnotations;
  }, [scanPastedAnnotations]);

  const handleConfirmCurrentPastedAnnotation = useCallback(
    (note: string) => {
      if (!editor || !pastedAnnotationQueue || pastedAnnotationQueue.matches.length === 0) return;
      const current = pastedAnnotationQueue.matches[0];
      const markType = editor.state.schema.marks.annotationMark;
      if (!markType) return;

      const freshMatches = findBracketAnnotations(editor.state.doc, current.from);
      const target = freshMatches[0] ?? current;

      const tr = editor.state.tr;
      convertBracketMatchInTr(tr, markType, target, note);
      editor.view.dispatch(tr);
      setHasUnsavedChanges(true);

      const nextMinPos = target.from + target.targetText.length;
      const remaining = findBracketAnnotations(editor.state.doc, nextMinPos);
      const newConverted = pastedAnnotationQueue.convertedCount + 1;

      if (remaining.length === 0) {
        setPastedAnnotationQueue(null);
        toast.success(
          newConverted > 1
            ? t`${newConverted} annotations officielles créées.`
            : t`Annotation officielle créée.`
        );
      } else {
        setPastedAnnotationQueue({
          matches: remaining,
          currentIndex: pastedAnnotationQueue.currentIndex + 1,
          totalCount: pastedAnnotationQueue.totalCount,
          convertedCount: newConverted,
        });
        focusBracketMatch(remaining[0]);
      }
    },
    [editor, pastedAnnotationQueue, focusBracketMatch]
  );

  const handleSkipCurrentPastedAnnotation = useCallback(() => {
    if (!editor || !pastedAnnotationQueue || pastedAnnotationQueue.matches.length === 0) return;
    const current = pastedAnnotationQueue.matches[0];
    const remaining = findBracketAnnotations(editor.state.doc, current.to);

    if (remaining.length === 0) {
      const converted = pastedAnnotationQueue.convertedCount;
      setPastedAnnotationQueue(null);
      if (converted > 0) {
        toast.success(
          converted > 1
            ? t`${converted} annotations officielles créées.`
            : t`Annotation officielle créée.`
        );
      }
    } else {
      setPastedAnnotationQueue({
        matches: remaining,
        currentIndex: pastedAnnotationQueue.currentIndex + 1,
        totalCount: pastedAnnotationQueue.totalCount,
        convertedCount: pastedAnnotationQueue.convertedCount,
      });
      focusBracketMatch(remaining[0]);
    }
  }, [editor, pastedAnnotationQueue, focusBracketMatch]);

  const handleConfirmAllPastedAnnotations = useCallback(
    (currentNote: string) => {
      if (!editor || !pastedAnnotationQueue || pastedAnnotationQueue.matches.length === 0) return;
      const current = pastedAnnotationQueue.matches[0];
      const markType = editor.state.schema.marks.annotationMark;
      if (!markType) return;

      const remaining = findBracketAnnotations(editor.state.doc, current.from);
      if (remaining.length === 0) {
        setPastedAnnotationQueue(null);
        return;
      }

      const tr = editor.state.tr;
      // Application de la fin vers le début pour préserver tous les offsets.
      for (let i = remaining.length - 1; i >= 0; i--) {
        const m = remaining[i];
        convertBracketMatchInTr(tr, markType, m, i === 0 ? currentNote : m.noteText);
      }
      editor.view.dispatch(tr);
      setHasUnsavedChanges(true);

      const totalConverted = pastedAnnotationQueue.convertedCount + remaining.length;
      setPastedAnnotationQueue(null);
      toast.success(
        totalConverted > 1
          ? t`${totalConverted} annotations officielles créées.`
          : t`Annotation officielle créée.`
      );
    },
    [editor, pastedAnnotationQueue]
  );

  const handleSkipAllPastedAnnotations = useCallback(() => {
    if (!pastedAnnotationQueue) return;
    const converted = pastedAnnotationQueue.convertedCount;
    setPastedAnnotationQueue(null);
    if (converted > 0) {
      toast.success(
        converted > 1
          ? t`${converted} annotations officielles créées.`
          : t`Annotation officielle créée.`
      );
    }
  }, [pastedAnnotationQueue]);

  // ─── Liens ─────────────────────────────────────────────────────────────
  const openLinkPopover = useCallback(() => {
    if (!editor) return;
    setLinkUrl((editor.getAttributes('link').href as string) || '');
    setLinkError(null);

    const { from } = editor.state.selection;
    const coords = editor.view.coordsAtPos(from);
    const width = 380;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 900;
    setLinkPopover({
      top: Math.min(coords.bottom + 10, viewportHeight - 240),
      left: Math.max(16, Math.min(viewportWidth - width - 16, coords.left)),
    });
  }, [editor]);

  useEffect(() => {
    openLinkPopoverRef.current = openLinkPopover;
  }, [openLinkPopover]);

  const applyLink = useCallback(() => {
    if (!editor) return;
    const href = normalizeLinkUrl(linkUrl);
    if (!href) {
      setLinkError(t`Lien invalide. Utilisez https://…, /chemin ou une adresse e-mail.`);
      return;
    }

    // Sans sélection, on insère l'URL comme texte cliquable ; sur un texte
    // (ou un lien existant), on applique simplement le mark.
    if (editor.state.selection.empty && !editor.isActive('link')) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: linkUrl.trim(),
          marks: [{ type: 'link', attrs: { href } }],
        })
        .run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }

    setLinkPopover(null);
    setLinkError(null);
  }, [editor, linkUrl]);

  const removeLink = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkPopover(null);
    setLinkError(null);
  }, [editor]);

  // ─── Détails d'image (alt, légende, crédit) ────────────────────────────
  const openImageDetails = useCallback(() => {
    if (!editor) return;
    // Une image sélectionnée au clavier ou par le badge est un `NodeSelection` :
    // lire son type directement évite de dépendre de `isActive` sur une
    // sélection non vide.
    const selectedNode =
      editor.state.selection instanceof NodeSelection ? editor.state.selection.node : null;
    const selectedType = selectedNode?.type.name;
    const target: 'image' | 'galleryImage' | null =
      selectedType === 'galleryImage'
        ? 'galleryImage'
        : selectedType === 'image'
          ? 'image'
          : editor.isActive('galleryImage')
            ? 'galleryImage'
            : editor.isActive('image')
              ? 'image'
              : null;
    if (!target) {
      annotationNotice.show(t`Sélectionnez une image pour renseigner sa légende.`);
      return;
    }

    const attributes = selectedNode?.attrs ?? editor.getAttributes(target);
    imageDetailsNodePosRef.current = editor.state.selection.from;
    imageDetailsNodeSrcRef.current = String(attributes.src ?? '');
    setImageDetailsTarget(target);
    setImageDetails({
      alt: (attributes.alt as string) || '',
      caption: target === 'image' ? (attributes.caption as string) || '' : '',
      credit: target === 'image' ? (attributes.credit as string) || '' : '',
    });

    const lineCoords = editor.view.coordsAtPos(editor.state.selection.from);
    const width = 380;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 900;
    // La barre d'outils est sticky : sans cette borne, le panneau s'ouvrait
    // par-dessus ses boutons quand l'image était en haut de la fenêtre.
    const toolbar =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[role="toolbar"]')
        : null;
    const maxTop = Math.max(16, viewportHeight - 420);
    const anchorTop = Math.min(Math.max(16, lineCoords.top), maxTop);
    const belowToolbar = (toolbar?.getBoundingClientRect().bottom ?? 0) + 8;
    setImageDetailsPosition({
      top: belowToolbar <= maxTop ? Math.max(anchorTop, belowToolbar) : anchorTop,
      left: Math.max(16, Math.min(viewportWidth - width - 16, lineCoords.left)),
    });
  }, [editor]);

  useEffect(() => {
    openImageDetailsRef.current = openImageDetails;
  }, [openImageDetails]);

  const handleCropExistingImage = useCallback(async () => {
    if (!editor || !imageDetailsTarget) return;
    const attributes = editor.getAttributes(imageDetailsTarget);
    const src = attributes.src as string | undefined;
    if (!src) return;

    setImageDetailsPosition(null);
    try {
      const response = await fetch(src);
      const blob = await response.blob();
      const filename = src.split('/').pop()?.split('?')[0] || 'article-image.jpg';
      const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
      setImageBatch({
        files: [file],
        index: 0,
        mode: 'edit-existing',
        results: [],
        src: URL.createObjectURL(file),
      });
    } catch {
      setImageBatch({
        files: [new File([], 'image.jpg', { type: 'image/jpeg' })],
        index: 0,
        mode: 'edit-existing',
        results: [],
        src,
      });
    }
  }, [editor, imageDetailsTarget]);

  const handleReplaceImage = useCallback(
    async (file: File) => {
      if (!editor) return;
      const target = imageDetailsTarget;
      const pos = imageDetailsNodePosRef.current;
      const originalSrc = imageDetailsNodeSrcRef.current;

      try {
        setIsUploading(true);
        setError(null);
        const compressed = await compressImage(file);
        const url = await uploadImageToRoute(
          compressed,
          '/api/articles/upload',
          IMAGE_FOLDERS.articles
        );

        // La position capturée à l'ouverture évite de modifier une autre
        // image si la sélection a bougé pendant l'upload. On vérifie aussi que
        // le nœud est toujours celui d'origine : dans un document partagé,
        // une position peut glisser et désigner une autre image.
        const node = pos !== null ? editor.state.doc.nodeAt(pos) : null;
        if (
          pos === null ||
          originalSrc === null ||
          !node ||
          node.type.name !== target ||
          String(node.attrs.src ?? '') !== originalSrc
        ) {
          toast.error(t`L'image d'origine a changé. Rouvrez ses détails pour la remplacer.`);
          return;
        }

        // Le remplacement conserve les champs affichés : si l'auteur a corrigé
        // l'alt juste avant de choisir le fichier, sa correction part avec.
        const attributes =
          target === 'image'
            ? {
                src: url,
                alt: imageDetails.alt.trim(),
                caption: imageDetails.caption.trim(),
                credit: imageDetails.credit.trim(),
              }
            : { src: url, alt: imageDetails.alt.trim() };
        editor.chain().focus().setNodeSelection(pos).updateAttributes(target, attributes).run();

        setHasUnsavedChanges(true);
        setImageDetailsPosition(null);
        toast.success(t`Image remplacée`);
      } catch (err: unknown) {
        setError(getErrorMessage(err, t`Échec du remplacement de l'image.`));
      } finally {
        setIsUploading(false);
      }
    },
    [editor, imageDetails, imageDetailsTarget]
  );

  const saveImageDetails = useCallback(() => {
    if (!editor) return;
    const attributes =
      imageDetailsTarget === 'image'
        ? {
            alt: imageDetails.alt.trim(),
            caption: imageDetails.caption.trim(),
            credit: imageDetails.credit.trim(),
          }
        : { alt: imageDetails.alt.trim() };
    editor.chain().focus().updateAttributes(imageDetailsTarget, attributes).run();
    setImageDetailsPosition(null);
  }, [editor, imageDetails, imageDetailsTarget]);

  const runEditorAssist = useCallback(
    async (task: EditorAssistTask) => {
      setAiDialog({ task, loading: true, error: null, suggestions: [] });
      const result = await generateEditorAssistAction({
        task,
        text: title.trim() || t`Nouvel article`,
        context: editor?.getText() ?? '',
      });
      setAiDialog(
        result.ok
          ? { task, loading: false, error: null, suggestions: result.suggestions }
          : { task, loading: false, error: result.error, suggestions: [] }
      );
    },
    [editor, title]
  );

  const applyAiSuggestion = useCallback(
    (suggestion: string) => {
      if (!aiDialog) return;
      if (aiDialog.task === 'title') {
        setTitle(suggestion);
      } else {
        setSeoDescription(suggestion.slice(0, 160));
      }
      setHasUnsavedChanges(true);
      toast.success(t`Suggestion appliquée.`);
    },
    [aiDialog]
  );

  const handleFocusTitle = useCallback(() => {
    document.getElementById('article-title')?.focus();
  }, []);

  const handleFocusContent = useCallback(() => {
    editor?.chain().focus().run();
  }, [editor]);

  const handleFocusCoverAlt = useCallback(() => {
    document.getElementById('cover-alt')?.focus();
  }, []);

  // B2 : la première image sans alt, pour le compteur de la barre de statut.
  const handleFixAltMissing = useCallback(() => {
    if (!editor) return;
    const [targetPos] = missingAltPositions(editor.state.doc);
    if (targetPos === undefined) return;
    editor.chain().focus().setNodeSelection(targetPos).run();
    openImageDetails();
  }, [editor, openImageDetails]);

  const closeAnnotationPanel = useCallback(() => {
    setShowAuthorAnnotationModal(false);
    annotationRangeRef.current = null;
  }, []);

  // Le panneau déplace le focus dans son textarea ; on replace la sélection
  // d'origine avant d'appliquer ou de retirer la marque.
  const restoreAnnotationSelection = useCallback(() => {
    if (!editor) return;
    const range = annotationRangeRef.current;
    if (!range) return;
    const { doc } = editor.state;
    const from = Math.max(0, Math.min(range.from, doc.content.size));
    const to = Math.max(from, Math.min(range.to, doc.content.size));
    if (from >= to) return;
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, from, to)));
  }, [editor]);

  const handleSaveAnnotation = () => {
    if (!authorNoteInput.trim() || !editor) return;
    restoreAnnotationSelection();
    const chain = editor.chain().focus();
    // Curseur simplement posé dans une annotation existante : on étend la
    // sélection à toute la marque avant de remplacer sa note.
    if (editor.state.selection.empty && editor.isActive('annotationMark')) {
      chain.extendMarkRange('annotationMark');
    }
    chain.setAnnotationMark({ note: authorNoteInput.trim() }).run();
    setHasUnsavedChanges(true);
    setAuthorNoteInput('');
    closeAnnotationPanel();
  };

  const handleDeleteAnnotation = () => {
    if (!editor) return;
    restoreAnnotationSelection();
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && editor.isActive('annotationMark')) {
      chain.extendMarkRange('annotationMark');
    }
    chain.unsetAnnotationMark().run();
    setHasUnsavedChanges(true);
    setAuthorNoteInput('');
    closeAnnotationPanel();
  };

  // C2 : referme la note et replace la sélection sur le passage annoté, pour
  // que le texte redevienne immédiatement modifiable au clavier.
  const handleEditAnnotatedText = useCallback(() => {
    if (!editor) return;
    const range = annotationRangeRef.current;
    closeAnnotationPanel();
    setAuthorNoteInput('');
    if (range) {
      const { doc } = editor.state;
      const from = Math.max(0, Math.min(range.from, doc.content.size));
      const to = Math.max(from, Math.min(range.to, doc.content.size));
      if (from < to) {
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, from, to)));
      }
    }
    editor.view.focus();
  }, [editor, closeAnnotationPanel]);

  // ─── Chargement du document (local ou partagé) ─────────────────────────
  // Sans collaboration, le contenu initial est déjà dans l'éditeur. Avec
  // collaboration, il vient du document Yjs : vide au premier chargement, il
  // faut y injecter l'article — et si le serveur ne répond pas (auth, réseau),
  // ne pas laisser l'auteur devant une page blanche en attendant.
  useEffect(() => {
    if (!editor) return;

    const settle = () => {
      if (contentReadyRef.current) return;
      lastSavedHashRef.current = computePayloadHash({
        ...editorStateRef.current,
        content: editor.getHTML(),
      });
      contentReadyRef.current = true;
      setContentReady(true);
    };

    if (!collaborationDoc) {
      settle();
      return;
    }

    const fragment = collaborationDoc.getXmlFragment('default');
    const seedIfEmpty = () => {
      if (fragment.length === 0 && initialContent) {
        editor.commands.setContent(initialContent, { emitUpdate: false });
      }
      settle();
    };

    const provider = collaborationProvider;
    if (!provider) {
      seedIfEmpty();
      return;
    }
    if (provider.isSynced) {
      seedIfEmpty();
      return;
    }

    let settled = false;
    const onSynced = () => {
      if (settled) return;
      settled = true;
      seedIfEmpty();
    };
    provider.on('synced', onSynced);
    // Filet de sécurité : au-delà de 4 s sans synchro, on charge le contenu
    // local. Le serveur ne pourra plus le remplacer (risque de doublons
    // uniquement si une synchro tardive arrive sur une salle déjà remplie).
    const fallback = setTimeout(() => {
      if (settled) return;
      settled = true;
      seedIfEmpty();
    }, 4000);

    return () => {
      provider.off('synced', onSynced);
      clearTimeout(fallback);
    };
  }, [collaborationProvider, editor, collaborationDoc, initialContent]);

  // 🧭 Snapshot unique du brouillon : source de vérité partagée par l'auto-save
  // et par le calcul d'empreinte. Une seule description des champs ⇒ plus de
  // divergence entre le payload envoyé et le hash mémorisé (la cause de la
  // sauvegarde en boucle : `allowDownload` manquait d'un côté).
  const draftSnapshot = useCallback(
    (overrides: { title?: string; content?: string; slug?: string } = {}) => ({
      title: overrides.title ?? title,
      content: overrides.content ?? editor?.getHTML() ?? '',
      slug: overrides.slug ?? slug,
      published,
      status,
      scheduledAt,
      isPremium,
      categoryId,
      seoTitle,
      seoDescription,
      language,
      imageUrl,
      coverAlt,
      coverDecorative,
      allowComments,
      allowPublicAnnotations,
      allowDownload,
      attributions,
    }),
    [
      editor,
      title,
      slug,
      published,
      status,
      scheduledAt,
      isPremium,
      categoryId,
      seoTitle,
      seoDescription,
      language,
      imageUrl,
      coverAlt,
      coverDecorative,
      allowComments,
      allowPublicAnnotations,
      allowDownload,
      attributions,
    ]
  );

  // Hash initial calculé UNE seule fois : ne dépend plus de l'identité des
  // tableaux de props (l'ancien effet réinitialisait le hash à chaque render).
  const initialHash = useMemo(
    () =>
      computePayloadHash({
        title: initialTitle,
        content: initialContent || '',
        slug: initialSlug,
        published: initialPublished,
        status: initialStatus,
        scheduledAt: initialScheduledAt ?? null,
        isPremium: initialIsPremium,
        categoryId: initialCategoryId,
        seoTitle: initialSeoTitle,
        seoDescription: initialSeoDescription,
        language: initialLanguage,
        imageUrl: initialImageUrl,
        coverAlt: initialCoverAlt,
        coverDecorative: initialCoverDecorative,
        allowComments: initialAllowComments,
        allowPublicAnnotations: initialAllowPublicAnnotations,
        allowDownload: initialAllowDownload,
        attributions: initialAttributions,
      }),
    // Volontairement monté une fois : la page d'édition ne change pas d'article
    // sans remonter le composant (navigation Next).
    []
  );
  if (lastSavedHashRef.current === '') {
    lastSavedHashRef.current = initialHash;
  }

  const {
    scheduleAutoSave,
    status: autoSaveStatus,
    errorMessage: autoSaveError,
    saveNow,
  } = useAutoSaveArticle({
    delay: 2500,
    // Rien ne part tant que le contenu n'est pas chargé ou si l'article est archivé en lecture seule.
    enabled: contentReady && initialCanEdit,
    onSave: async (payload: AutoSavePayload) => {
      const s = editorStateRef.current;
      const request = {
        title: payload.title,
        content: payload.content,
        imageUrl: s.imageUrl,
        coverAlt: s.coverAlt,
        coverDecorative: s.coverDecorative,
        slug: payload.slug || s.slug,
        // 🔒 L'auto-save ne publie jamais : le Go isole les modifications
        // dans draftContent dès que published=false, même si status=PUBLISHED.
        published: false,
        scheduledAt: s.scheduledAt,
        status: s.status,
        isPremium: payload.isPremium ?? s.isPremium,
        categoryId: payload.categoryId ?? s.categoryId,
        seoTitle: payload.seoTitle ?? s.seoTitle,
        seoDescription: payload.seoDescription ?? s.seoDescription,
        language: s.language,
        allowPublicAnnotations: s.allowPublicAnnotations,
        allowComments: s.allowComments,
        allowDownload: s.allowDownload,
        attributions: s.attributions,
      };
      // L'empreinte mémorisée décrit exactement l'état envoyé au serveur :
      // toute divergence (même un champ oublié) relançait l'auto-save.
      const savedHash = computePayloadHash({ ...request, published: s.published });

      const res = (await onSave(request)) as { id?: string } | void;
      if (res?.id) persistedIdRef.current = res.id;
      lastSavedHashRef.current = savedHash;
      setLastSaved(new Date());
      setHasUnsavedChanges(false);
      if (s.published) {
        setHasUnpublishedChanges(true);
      }
      return { id: persistedIdRef.current, updatedAt: new Date() };
    },
  });

  scheduleAutoSaveRef.current = scheduleAutoSave;

  const retryAutoSave = () => {
    if (!editor) return;
    const snapshot = draftSnapshot();
    if (!snapshot.title.trim()) return;
    void saveNow(snapshot);
  };

  // Déclenche l'auto-save sur les changements de métadonnées. La comparaison
  // se fait sur l'empreinte du snapshot : aucune sauvegarde si l'état est
  // identique à la dernière sauvegarde réussie. `scheduleAutoSave` est lu via
  // une ref pour ne pas relancer le debounce à chaque rendu.
  useEffect(() => {
    if (!editor || !contentReady) return;
    const snapshot = draftSnapshot();

    if (computePayloadHash(snapshot) === lastSavedHashRef.current) {
      setHasUnsavedChanges(false);
      return;
    }

    setHasUnsavedChanges(true);
    if (snapshot.title.trim()) {
      scheduleAutoSaveRef.current(snapshot);
    }
  }, [editor, draftSnapshot, contentReady]);

  // Slug auto uniquement tant que l'auteur ne l'a jamais personnalisé.
  useEffect(() => {
    if (!initialSlug && title && !slug) {
      const generated = title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      setSlug(generated);
    }
  }, [title, initialSlug, slug]);

  const buildSlug = useCallback(() => {
    if (slug) return slug;
    return title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
  }, [slug, title]);

  const baseSavePayload = useCallback(
    (overrides: {
      published: boolean;
      status: string;
      scheduledAt: string | null;
      isPremium?: boolean;
      sendEmail?: boolean;
      emailSubject?: string;
      emailPreviewText?: string;
    }) => ({
      title,
      content: editor?.getHTML() || '',
      imageUrl,
      coverAlt,
      coverDecorative,
      slug: buildSlug(),
      published: overrides.published,
      status: overrides.status,
      scheduledAt: overrides.scheduledAt,
      isPremium: overrides.isPremium ?? isPremium,
      sendEmail: overrides.sendEmail,
      emailSubject: overrides.emailSubject,
      emailPreviewText: overrides.emailPreviewText,
      categoryId,
      seoTitle: seoTitle || null,
      seoDescription: seoDescription || null,
      language,
      allowPublicAnnotations,
      allowComments,
      allowDownload,
      attributions,
    }),
    [
      title,
      editor,
      imageUrl,
      coverAlt,
      coverDecorative,
      buildSlug,
      isPremium,
      categoryId,
      seoTitle,
      seoDescription,
      language,
      allowPublicAnnotations,
      allowComments,
      allowDownload,
      attributions,
    ]
  );

  const handleManualSave = useCallback(async () => {
    if (!title.trim()) {
      setError(t`Le titre de l'article est requis avant d'enregistrer.`);
      return;
    }

    try {
      setError(null);
      const finalSlug = buildSlug();
      if (!slug && finalSlug) setSlug(finalSlug);
      // Sur un article publié, « Enregistrer » ne doit pas publier en direct :
      // published=false isole la version de travail dans draftContent.
      const payload = baseSavePayload({ published: false, status, scheduledAt });
      const localPayload = baseSavePayload({ published, status, scheduledAt });
      const res = (await onSave(payload)) as { id?: string } | void;
      if (res?.id) persistedIdRef.current = res.id;
      lastSavedHashRef.current = computePayloadHash(localPayload);
      setLastSaved(new Date());
      setHasUnsavedChanges(false);
      if (published) {
        setHasUnpublishedChanges(true);
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, t`Échec de la sauvegarde.`));
    }
  }, [title, buildSlug, slug, baseSavePayload, status, scheduledAt, published, onSave]);

  const handleSubmitForReview = useCallback(() => {
    void (async () => {
      try {
        setError(null);
        const payload = baseSavePayload({
          published: published,
          status: 'SUBMITTED',
          scheduledAt: null,
        });
        const res = (await onSave(payload)) as { id?: string } | void;
        if (res?.id) persistedIdRef.current = res.id;
        setStatus('SUBMITTED');
        setScheduledAt(null);
        if (published) {
          setHasUnpublishedChanges(true);
        } else {
          setPublished(false);
        }
        lastSavedHashRef.current = computePayloadHash(payload);
        setLastSaved(new Date());
        setHasUnsavedChanges(false);
      } catch (err: unknown) {
        setError(getErrorMessage(err, t`Échec de la soumission.`));
      }
    })();
  }, [baseSavePayload, onSave, published]);

  // Contrôles non bloquants affichés dans la modale de publication.
  const openPublishModal = useCallback(() => {
    const { missing } = countImagesWithoutAlt(editor?.getHTML() ?? '');
    setPublishWarnings(
      missing > 0
        ? [
            `${missing} image${missing > 1 ? 's' : ''} sans description alternative (alt) : elles resteront invisibles pour les lecteurs d'écran et les moteurs de recherche.`,
          ]
        : []
    );
    setIsPublishModalOpen(true);
  }, [editor]);

  const handleConfirmPublish = useCallback(
    async (options: PublishOptions) => {
      const previous = { published, status, scheduledAt, isPremium };
      setIsPremium(options.isPremium);
      setPublished(true);
      setStatus('PUBLISHED');
      setScheduledAt(null);

      try {
        setError(null);
        const payload = baseSavePayload({
          published: true,
          status: 'PUBLISHED',
          scheduledAt: null,
          isPremium: options.isPremium,
          sendEmail: options.sendEmail,
          emailSubject: options.emailSubject,
          emailPreviewText: options.emailPreviewText,
        });
        const res = (await onSave(payload)) as { id?: string } | void;
        if (res?.id) persistedIdRef.current = res.id;
        lastSavedHashRef.current = computePayloadHash(payload);
        setLastSaved(new Date());
        setHasUnsavedChanges(false);
        setHasUnpublishedChanges(false);
        if (editor) {
          setLiveContent(editor.getHTML());
        }
        setReviewFeedback(null);
      } catch (err: unknown) {
        setError(getErrorMessage(err, t`Échec de la publication.`));
        setPublished(previous.published);
        setStatus(previous.status);
        setScheduledAt(previous.scheduledAt);
        setIsPremium(previous.isPremium);
      }
    },
    [baseSavePayload, onSave, published, status, scheduledAt, isPremium, editor]
  );

  const handleUpdateLive = useCallback(async () => {
    try {
      setError(null);
      const payload = baseSavePayload({ published: true, status: 'PUBLISHED', scheduledAt: null });
      const res = (await onSave(payload)) as { id?: string } | void;
      if (res?.id) persistedIdRef.current = res.id;
      lastSavedHashRef.current = computePayloadHash(payload);
      setLastSaved(new Date());
      setHasUnsavedChanges(false);
      setHasUnpublishedChanges(false);
      if (editor) {
        setLiveContent(editor.getHTML());
      }
      setReviewFeedback(null);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t`Échec de la mise à jour.`));
    }
  }, [baseSavePayload, onSave, editor]);

  const handleDiscardDraft = useCallback(async () => {
    if (!onDiscardDraft) return;
    try {
      await onDiscardDraft();
      if (liveContent && editor) {
        editor.commands.setContent(liveContent);
      }
      setHasUnpublishedChanges(false);
      setShowDiffModal(false);
      toast.success(t`Brouillon abandonné, version en ligne restaurée.`);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, t`Échec de l'abandon du brouillon.`));
    }
  }, [onDiscardDraft, liveContent, editor]);

  const handleDiffApprove = useCallback(
    async (comment?: string) => {
      if (!onReview) return;
      try {
        await onReview(true, comment);
        setHasUnpublishedChanges(false);
        if (editor) {
          setLiveContent(editor.getHTML());
        }
        setShowDiffModal(false);
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, t`Échec de l'approbation.`));
      }
    },
    [onReview, editor]
  );

  const handleDiffReject = useCallback(
    async (comment: string) => {
      if (!onReview) return;
      try {
        await onReview(false, comment);
        setShowDiffModal(false);
      } catch (err: unknown) {
        toast.error(getErrorMessage(err, t`Échec de la demande de retouches.`));
      }
    },
    [onReview]
  );

  const handleUnpublish = useCallback(async () => {
    const id = persistedIdRef.current;
    if (!id) {
      setPublished(false);
      setStatus('DRAFT');
      setScheduledAt(null);
      return;
    }
    try {
      setError(null);
      const res = await unpublishArticleAction(id);
      if (!res.ok) throw new Error(res.error.message);
      setPublished(false);
      setStatus('DRAFT');
      setScheduledAt(null);
      lastSavedHashRef.current = computePayloadHash(
        baseSavePayload({ published: false, status: 'DRAFT', scheduledAt: null })
      );
      setLastSaved(new Date());
      setHasUnsavedChanges(false);
      toast.success(t`Article dépublié`);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t`Échec de la dépublication.`));
    }
  }, [baseSavePayload]);

  const handleSchedule = useCallback(async () => {
    if (schedulePending) return;
    const { date, reason } = parseFutureScheduleDraft(scheduleDraft);
    if (!date) {
      setError(
        reason === 'past'
          ? t`La date de programmation doit être dans le futur.`
          : t`Choisissez une date de programmation.`
      );
      return;
    }

    setSchedulePending(true);
    try {
      setError(null);
      let id = persistedIdRef.current;
      if (!id) {
        const res = (await onSave(
          baseSavePayload({ published: false, status, scheduledAt: null })
        )) as { id?: string } | void;
        id = res?.id;
        if (!id) throw new Error(t`Enregistrez d'abord l'article avant de le programmer.`);
        persistedIdRef.current = id;
      }

      const iso = date.toISOString();
      const res = await scheduleArticleAction({ id, scheduledAt: iso });
      if (!res.ok) throw new Error(res.error.message);

      setScheduledAt(iso);
      setScheduleDraft(toDateTimeLocalValue(iso));
      setStatus('SCHEDULED');
      setPublished(false);
      // Évite qu'un auto-save immédiat ne réécrive le statut SCHEDULED.
      lastSavedHashRef.current = computePayloadHash(
        baseSavePayload({ published: false, status: 'SCHEDULED', scheduledAt: iso })
      );
      setLastSaved(new Date());
      setHasUnsavedChanges(false);
      setShowSettings(false);
      toast.success(t`Publisher programmée`);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t`Échec de la programmation.`));
    } finally {
      setSchedulePending(false);
    }
  }, [schedulePending, scheduleDraft, baseSavePayload, status, onSave]);

  const handleClearSchedule = useCallback(async () => {
    if (schedulePending) return;
    const id = persistedIdRef.current;
    setSchedulePending(true);
    try {
      if (id) {
        const res = await scheduleArticleAction({ id, scheduledAt: null });
        if (!res.ok) throw new Error(res.error.message);
      }
      setScheduledAt(null);
      setStatus('DRAFT');
      setPublished(false);
      setScheduleDraft('');
      lastSavedHashRef.current = computePayloadHash(
        baseSavePayload({ published: false, status: 'DRAFT', scheduledAt: null })
      );
      setHasUnsavedChanges(false);
      toast.success(t`Programmation annulée`);
    } catch (err: unknown) {
      setError(getErrorMessage(err, t`Échec de l'annulation.`));
    } finally {
      setSchedulePending(false);
    }
  }, [schedulePending, baseSavePayload]);

  const handleToggleDownload = useCallback((next: boolean) => {
    const id = persistedIdRef.current;
    if (!id) return;
    setDownloadSaving(true);
    void setArticleAllowDownloadAction({ articleId: id, allowDownload: next }).then((res) => {
      setDownloadSaving(false);
      if (res.ok) {
        setAllowDownload(res.data.allowDownload);
        toast.success(next ? t`Téléchargement autorisé` : t`Téléchargement refusé`);
      } else {
        toast.error(res.error.message || t`Action impossible`);
      }
    });
  }, []);

  // Cmd/Ctrl+S : ref stable → plus de closure périmée sur les métadonnées.
  const manualSaveRef = useRef(handleManualSave);
  manualSaveRef.current = handleManualSave;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void manualSaveRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // C1 : l'infobulle d'une annotation dépend du pointeur réel et de la locale
  // active. Le HTML enregistré garde, lui, un titre neutre.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const handlePointerOver = (event: PointerEvent) => {
      const mark = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        'mark[data-annotation-note]'
      );
      if (!mark) return;
      const note = mark.getAttribute('data-annotation-note') || '';
      const hint =
        event.pointerType === 'touch' || event.pointerType === 'pen'
          ? t`Touchez pour ouvrir la note`
          : t`Option/Alt+clic pour modifier`;
      mark.title = note ? t`Annotation d'auteur : ${note} — ${hint}` : hint;
    };
    dom.addEventListener('pointerover', handlePointerOver);
    return () => dom.removeEventListener('pointerover', handlePointerOver);
  }, [editor]);

  // B2 : le badge « Alt manquant » est une décoration, pas un nœud du document.
  // Il demande l'ouverture du panneau de détails par un événement DOM.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const handleAltDetails = (event: Event) => {
      const detail = (event as CustomEvent<{ pos?: number }>).detail;
      if (typeof detail?.pos !== 'number') return;
      editor.chain().focus().setNodeSelection(detail.pos).run();
      openImageDetailsRef.current();
    };
    dom.addEventListener(ALT_DETAILS_EVENT, handleAltDetails as EventListener);
    return () => dom.removeEventListener(ALT_DETAILS_EVENT, handleAltDetails as EventListener);
  }, [editor]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const articlePath = useMemo(
    () => resolveArticleCategoryPath(categories, categoryId),
    [categories, categoryId]
  );

  const previewHref = useMemo(() => {
    if (!slug) return undefined;
    const sub = subdomain || 'preview';
    const path = `${articlePath}/${slug}`;
    const host = typeof window !== 'undefined' ? window.location.host : undefined;
    return resolveAppUrl('tenant', host, {
      subdomain: sub,
      path,
    });
  }, [slug, subdomain, articlePath]);

  const resolveInternalArticleUrl = useCallback(
    (hit: { slug: string; categoryId: string | null }) => {
      const path = `${resolveArticleCategoryPath(categories, hit.categoryId)}/${hit.slug}`;
      if (!subdomain) return path;
      const host = typeof window !== 'undefined' ? window.location.host : undefined;
      return resolveAppUrl('tenant', host, { subdomain, path });
    },
    [categories, subdomain]
  );

  const handleAnnotationButton = () => {
    if (!editor) return;
    if (editor.isActive('annotationMark')) {
      const attrs = editor.getAttributes('annotationMark');
      openAnnotationPopover(undefined, attrs.note || '');
      return;
    }
    openAnnotationPopover();
  };

  const handleEditorGutterPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!editor || !editor.view) return;
    lastPointerTypeRef.current = event.pointerType || null;
    if (event.button !== 0 || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'button, input, select, textarea, [role="button"], [role="toolbar"], a, .image-details-panel'
      )
    ) {
      return;
    }

    const view = editor.view;
    const dom = view.dom;
    const domRect = dom.getBoundingClientRect();

    // Clic sous la zone de texte (fond vide de la feuille)
    if (event.clientY > domRect.bottom) {
      const endPos = view.state.doc.content.size;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, endPos)));
      view.focus();
      return;
    }

    // Toute la gouttière gauche, pas seulement les 32 px : sur desktop le
    // padding `md:p-14` laisse 56 px entre la carte et le texte. Un clic dans
    // cette marge doit poser le curseur au début de la ligne correspondante.
    if (
      event.clientX < domRect.left &&
      event.clientY >= domRect.top &&
      event.clientY <= domRect.bottom
    ) {
      const coordsPos = view.posAtCoords({
        left: domRect.left + 2,
        top: event.clientY,
      });

      if (coordsPos && coordsPos.pos !== undefined) {
        view.dispatch(
          view.state.tr.setSelection(TextSelection.create(view.state.doc, coordsPos.pos))
        );
        view.focus();
      }
    }
  };

  if (!editor) {
    return null;
  }

  return (
    <div className="w-full space-y-8 pb-32 font-sans text-foreground">
      <EditorHeader
        isNew={!initialTitle}
        isPremium={isPremium}
        published={published}
        status={status}
        scheduledAt={scheduledAt}
        previewHref={previewHref}
        capabilities={capabilities}
        collaborationConnected={collaborationConnected}
        collaborationPeerCount={peerCount}
        collaborationStatus={collaborationStatus}
        collaborationSynced={collaborationSynced}
        collaborationUnsyncedChanges={collaborationUnsyncedChanges}
        collaborationError={collaborationError}
        onRetryCollaboration={retryCollaboration}
        showCollaboration={Boolean(collaborationProvider)}
        isSaving={isSaving}
        autoSaveStatus={autoSaveStatus}
        autoSaveError={autoSaveError}
        hasUnsavedChanges={hasUnsavedChanges}
        hasUnpublishedChanges={hasUnpublishedChanges}
        lastSaved={lastSaved}
        settingsOpen={showSettings}
        onBack={onBack}
        onOpenAnalytics={() => setShowAnalyticsModal(true)}
        onOpenHistory={() => setShowHistoryModal(true)}
        onOpenReaderPreview={() => setShowReaderPreview(true)}
        onToggleSettings={() =>
          setShowSettings((open) => {
            if (!open && !scheduleDraft && scheduledAt) {
              setScheduleDraft(toDateTimeLocalValue(scheduledAt));
            }
            return !open;
          })
        }
        onOpenSchedule={() => {
          setScheduleDraft(toDateTimeLocalValue(scheduledAt));
          setShowSettings(true);
        }}
        onTogglePremium={() => {
          setIsPremium((value) => !value);
          setHasUnsavedChanges(true);
        }}
        onPublish={openPublishModal}
        onUpdateLive={() => void handleUpdateLive()}
        onSubmitReview={handleSubmitForReview}
        onOpenDiff={() => setShowDiffModal(true)}
        onSave={() => void handleManualSave()}
        onRetryAutoSave={retryAutoSave}
      />

      {error && (
        <div className="bg-destructive/10 border border-destructive/20 text-destructive-text p-4 font-sans text-xs rounded-xl">
          {error}
        </div>
      )}

      <div className="max-w-4xl mx-auto w-full px-2 sm:px-4 md:px-6">
        <div
          onPointerDown={handleEditorGutterPointerDown}
          className="relative bg-card text-card-foreground border border-border/70 rounded-2xl md:rounded-3xl shadow-xs md:shadow-sm p-6 sm:p-10 md:p-14 space-y-6 transition-all ring-1 ring-border/20"
        >
          {!initialCanEdit && (persistedIdRef.current || collaborationRoomId) && (
            <div className="rounded-xl border border-highlight/30 bg-highlight/10 p-4 text-xs font-sans text-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold text-highlight flex items-center gap-2">
                  <GitFork className="w-4 h-4 shrink-0" />
                  {t`Archive média en lecture seule`}
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  {t`Cet exemplaire appartient à une publication en lecture seule. Vous pouvez importer et éditer votre version personnelle en toute indépendance.`}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="solid"
                tone="brand"
                onClick={() => {
                  if (initialSovereignCopyId) {
                    window.location.href = `/articles/${initialSovereignCopyId}`;
                    return;
                  }
                  setShowRecoverModal(true);
                }}
                className="shrink-0 h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
              >
                <GitFork className="w-3.5! h-3.5!" />
                {initialSovereignCopyId
                  ? t`Ouvrir ma version personnelle`
                  : t`Récupérer ma version`}
              </Button>
            </div>
          )}

          {initialIsAuthorSovereignCopy && initialOriginArticleId && (
            <div className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-xs font-sans text-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-primary font-medium">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {initialOriginPublisherName
                    ? t`Version personnelle • Écrit pour « ${initialOriginPublisherName} »`
                    : t`Version personnelle`}
                </span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={revisionPending}
                onClick={async () => {
                  const targetId = persistedIdRef.current || collaborationRoomId;
                  if (!targetId) return;
                  setRevisionPending(true);
                  const res = await submitRevisionToOriginAction({ articleId: targetId });
                  setRevisionPending(false);
                  if (res.ok) {
                    toast.success(t`Révision soumise au comité éditorial du média pour relecture.`);
                  } else {
                    toast.error(res.error.message);
                  }
                }}
                className="shrink-0 gap-1.5 h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal "
              >
                <Send className="w-3! h-3!" />
                {revisionPending ? t`Envoi...` : t`Proposer cette révision au média`}
              </Button>
            </div>
          )}

          {reviewFeedback && reviewFeedback.action === 'REJECTED' && (
            <div className="rounded-xl border border-highlight/30 bg-highlight/5 p-4 text-xs font-sans text-foreground space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-highlight flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  {t`Retouches demandées par le comité éditorial`}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {reviewFeedback.reviewerName || reviewFeedback.reviewerUsername
                    ? `${reviewFeedback.reviewerName || reviewFeedback.reviewerUsername} • `
                    : ''}
                  {new Date(reviewFeedback.createdAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              {reviewFeedback.comment && (
                <blockquote className="border-l-2 border-highlight/40 pl-3 py-0.5 text-muted-foreground italic text-xs leading-relaxed">
                  « {reviewFeedback.comment} »
                </blockquote>
              )}
              <p className="text-[11px] text-muted-foreground">
                {t`Effectuez les ajustements demandés ci-dessous, puis soumettez à nouveau votre article.`}
              </p>
            </div>
          )}
          <div className="space-y-3">
            <Input
              id="article-title"
              type="text"
              value={title}
              readOnly={!initialCanEdit}
              onChange={(event) => {
                if (initialCanEdit) setTitle(event.target.value);
              }}
              placeholder={t`Titre de votre article...`}
              className="w-full! bg-transparent border-0 text-3xl! md:text-4xl font-bold! tracking-tight text-foreground focus:outline-none placeholder:text-muted-foreground/30 font-sans leading-tight! h-auto! whitespace-normal! justify-normal inline-block "
            />
            {initialCanEdit ? (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => void runEditorAssist('title')}
                  disabled={aiDialog?.loading}
                  className="text-muted-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
                >
                  {aiDialog?.loading && aiDialog.task === 'title' ? (
                    <Loader2 className="size-3! animate-spin" />
                  ) : (
                    <Sparkles className="size-3! text-primary" />
                  )}
                  {t`Proposer des titres`}
                </Button>
              </div>
            ) : null}

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-sans flex-nowrap">
              <span className="text-muted-foreground/60 font-medium whitespace-nowrap shrink-0 select-none">
                slug:
              </span>
              <Input
                type="text"
                value={slug}
                onChange={(event) =>
                  setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'))
                }
                placeholder="slug-url"
                className="bg-transparent border-0 p-0 text-xs! font-sans font-medium! text-muted-foreground focus:outline-none flex-1 min-w-0 leading-[16px]! h-auto! whitespace-normal! justify-normal inline-block "
              />
            </div>
          </div>

          <CoverUploader
            imageUrl={imageUrl}
            title={title}
            coverAlt={coverAlt}
            coverDecorative={coverDecorative}
            onCoverAltChange={(value) => {
              setCoverAlt(value);
              setHasUnsavedChanges(true);
            }}
            onCoverDecorativeChange={(value) => {
              setCoverDecorative(value);
              if (value) setCoverAlt('');
              setHasUnsavedChanges(true);
            }}
            isUploading={isUploading}
            onUpload={(file) => {
              void (async () => {
                try {
                  setIsUploading(true);
                  setError(null);
                  const compressed = await compressImage(file);
                  const url = await uploadImageToRoute(
                    compressed,
                    '/api/articles/upload',
                    IMAGE_FOLDERS.articles
                  );
                  setImageUrl(url);
                  setHasUnsavedChanges(true);
                } catch (err: unknown) {
                  setError(getErrorMessage(err, t`Échec de l'upload de l'image.`));
                } finally {
                  setIsUploading(false);
                }
              })();
            }}
            onSelectImage={(url) => {
              setImageUrl(url);
              setHasUnsavedChanges(true);
            }}
            onRemove={() => {
              setImageUrl(null);
              setHasUnsavedChanges(true);
            }}
          />

          <div className="space-y-3">
            <div
              ref={toolbarSentinelRef}
              className="h-px w-full pointer-events-none opacity-0 -mb-4"
            />

            <Input
              ref={bodyImageInputRef}
              type="file"
              accept="image/*"
              className="hidden h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal "
              aria-label={t`Insérer image`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) openImageBatch([file], 'single');
                event.target.value = '';
              }}
            />
            <Input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal "
              aria-label={t`Insérer une galerie`}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length > 0) openImageBatch(files, 'gallery');
                event.target.value = '';
              }}
            />
            <Input
              ref={replaceImageInputRef}
              type="file"
              accept="image/*"
              className="hidden h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal "
              aria-label={t`Remplacer l'image`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleReplaceImage(file);
                event.target.value = '';
              }}
            />

            <EditorToolbar
              editor={editor}
              docked={isDocked}
              isUploading={isUploading}
              uploadCount={uploadCount}
              uploadProgress={uploadProgress}
              onCancelUpload={cancelUpload}
              onPickImage={() => bodyImageInputRef.current?.click()}
              onPickGallery={() => galleryInputRef.current?.click()}
              onOpenMediaLibrary={() => setShowBodyLibrary(true)}
              onInsertTable={() => {
                // Un clic sur la barre conserve la sélection (mousedown
                // preventDefault). Si elle porte sur une image ou une galerie,
                // `insertTable` remplacerait ce nœud : on se place en fin de
                // document pour toujours ajouter le tableau sans perte.
                editor
                  .chain()
                  .focus()
                  .setTextSelection(editor.state.doc.content.size)
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run();
                setHasUnsavedChanges(true);
              }}
              onOpenSources={() => setShowSources(true)}
              onAnnotation={handleAnnotationButton}
              onLink={openLinkPopover}
              onImageDetails={openImageDetails}
            />

            <div className="py-4">
              <EditorContent editor={editor} />
              <SelectionToolbar
                editor={editor}
                onLink={openLinkPopover}
                onAnnotation={handleAnnotationButton}
              />
              <EditorStatusBar
                editor={editor}
                onOpenAnnotation={handleAnnotationButton}
                onFixAltMissing={handleFixAltMissing}
                onOpenShortcuts={() => setShowShortcuts(true)}
                onOpenPreflight={() => setShowPreflight(true)}
              />
            </div>
          </div>
        </div>
      </div>

      <EditorSettingsDrawer
        open={showSettings}
        onClose={() => setShowSettings(false)}
        published={published}
        status={status}
        scheduledAt={scheduledAt}
        scheduleDraft={scheduleDraft}
        timeZoneLabel={timeZoneLabel}
        onScheduleDraftChange={setScheduleDraft}
        onSchedule={() => void handleSchedule()}
        onClearSchedule={() => void handleClearSchedule()}
        schedulePending={schedulePending}
        isPremium={isPremium}
        onTogglePremium={(value) => {
          setIsPremium(value);
          setHasUnsavedChanges(true);
        }}
        categories={categories}
        categoryId={categoryId}
        onCategoryChange={(value) => {
          setCategoryId(value);
          setHasUnsavedChanges(true);
        }}
        language={language}
        onLanguageChange={(value) => {
          setLanguage(value);
          setHasUnsavedChanges(true);
        }}
        slug={slug}
        onSlugChange={(value) => {
          setSlug(value);
          setHasUnsavedChanges(true);
        }}
        subdomain={subdomain}
        attributions={attributions}
        onAttributionsChange={(value) => {
          setAttributions(value);
          setHasUnsavedChanges(true);
        }}
        articleId={persistedIdRef.current}
        seoTitle={seoTitle}
        seoDescription={seoDescription}
        autoSeoTitle={title ?? ''}
        autoSeoDescription={computeAutoSeoDescription(editor?.getHTML() || '', isPremium)}
        onSeoTitleChange={(value) => {
          setSeoTitle(value);
          setHasUnsavedChanges(true);
        }}
        onSeoDescriptionChange={(value) => {
          setSeoDescription(value);
          setHasUnsavedChanges(true);
        }}
        onGenerateSeo={() => void runEditorAssist('seo')}
        seoAiLoading={aiDialog?.task === 'seo' && aiDialog.loading}
        allowPublicAnnotations={allowPublicAnnotations}
        allowComments={allowComments}
        onTogglePublicAnnotations={(value) => {
          setAllowPublicAnnotations(value);
          setHasUnsavedChanges(true);
        }}
        onToggleComments={(value) => {
          setAllowComments(value);
          setHasUnsavedChanges(true);
        }}
        allowDownload={allowDownload}
        downloadSaving={downloadSaving}
        onToggleDownload={handleToggleDownload}
        canPublish={capabilities?.canPublish ?? true}
        hasUnpublishedChanges={hasUnpublishedChanges}
        onUnpublish={() => void handleUnpublish()}
        onDiscardDraft={onDiscardDraft ? () => void handleDiscardDraft() : undefined}
      />

      {showAnalyticsModal && (
        <ArticleInspectorDrawer
          urlPath={slug ? `${articlePath}/${slug}` : null}
          onClose={() => setShowAnalyticsModal(false)}
          onEdit={() => setShowAnalyticsModal(false)}
        />
      )}

      {annotationNotice.message && (
        <div className="fixed bottom-6 right-6 z-50 bg-highlight text-highlight-foreground font-bold text-xs px-4 py-2.5 rounded-xl shadow-xl animate-in fade-in-50 slide-in-from-bottom-2 duration-200">
          {annotationNotice.message}
        </div>
      )}

      <AnnotationNotePanel
        open={showAuthorAnnotationModal}
        position={popoverPosition}
        quote={selectedQuoteForAnnotation}
        note={authorNoteInput}
        onChangeNote={setAuthorNoteInput}
        onSave={handleSaveAnnotation}
        onDelete={handleDeleteAnnotation}
        onClose={closeAnnotationPanel}
        onEditText={handleEditAnnotatedText}
        canDelete={Boolean(editor?.isActive('annotationMark'))}
      />

      <LinkEditorPanel
        resolveArticleUrl={resolveInternalArticleUrl}
        open={Boolean(linkPopover)}
        position={linkPopover}
        value={linkUrl}
        onChange={setLinkUrl}
        onApply={applyLink}
        onRemove={removeLink}
        onClose={() => setLinkPopover(null)}
        canRemove={Boolean(editor?.isActive('link'))}
        error={linkError}
      />

      <ImageDetailsPanel
        open={Boolean(imageDetailsPosition)}
        position={imageDetailsPosition}
        kind={imageDetailsTarget}
        value={imageDetails}
        onChange={setImageDetails}
        onSave={saveImageDetails}
        onClose={() => setImageDetailsPosition(null)}
        onCrop={handleCropExistingImage}
        onReplace={() => replaceImageInputRef.current?.click()}
      />

      <SourcesDialog
        open={showSources}
        onClose={() => setShowSources(false)}
        onInsert={(html) => {
          if (!editor) return;
          editor.chain().focus().insertContentAt(editor.state.doc.content.size, html).run();
          setHasUnsavedChanges(true);
        }}
      />

      {editor ? (
        <ReaderPreviewDialog
          open={showReaderPreview}
          onClose={() => setShowReaderPreview(false)}
          editor={editor}
          title={title}
          imageUrl={imageUrl}
          coverAlt={coverAlt}
          coverDecorative={coverDecorative}
          isPremium={isPremium}
        />
      ) : null}

      <AiSuggestionDialog
        open={aiDialog !== null}
        onClose={() => setAiDialog(null)}
        title={aiDialog?.task === 'seo' ? t`Proposer une description SEO` : t`Proposer des titres`}
        description={
          aiDialog?.task === 'seo'
            ? t`Une méta description factuelle, à relire avant de l'appliquer.`
            : t`Cinq pistes à partir du titre et du début de l'article. Relisez avant de choisir.`
        }
        loading={aiDialog?.loading ?? false}
        error={aiDialog?.error ?? null}
        suggestions={aiDialog?.suggestions ?? []}
        onApply={applyAiSuggestion}
        onRetry={aiDialog ? () => void runEditorAssist(aiDialog.task) : undefined}
      />

      {editor && (
        <MediaAssetPickerDialog
          open={showBodyLibrary}
          onClose={() => setShowBodyLibrary(false)}
          onSelect={(asset) => {
            editor.chain().focus().setImage({ src: asset.url }).run();
            setHasUnsavedChanges(true);
          }}
          title={t`Insérer une image de la médiathèque`}
        />
      )}

      {editor && (
        <PublishReadinessDialog
          open={showPreflight}
          onClose={() => setShowPreflight(false)}
          editor={editor}
          title={title}
          slug={slug}
          imageUrl={imageUrl}
          coverAlt={coverAlt}
          coverDecorative={coverDecorative}
          seoTitle={seoTitle}
          seoDescription={seoDescription}
          isPremium={isPremium}
          published={published}
          onFixAlt={handleFixAltMissing}
          onFixCoverAlt={handleFocusCoverAlt}
          onFocusTitle={handleFocusTitle}
          onFocusContent={handleFocusContent}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      <EditorShortcutsPanel open={showShortcuts} onClose={() => setShowShortcuts(false)} />

      <PublishModal
        isOpen={isPublishModalOpen}
        onClose={() => setIsPublishModalOpen(false)}
        onConfirm={handleConfirmPublish}
        articleTitle={title}
        articleExcerpt={editor.getText().slice(0, 180)}
        articleId={persistedIdRef.current || collaborationRoomId}
        publisherName={subdomain ? `${subdomain}.qoe.fi` : t`Votre site web`}
        initialIsPremium={isPremium}
        isAlreadyPublished={published}
        emailStatus={initialEmailStatus}
        emailSentAt={initialEmailSentAt}
        emailSentCount={initialEmailSentCount}
        isAuthorSovereignCopy={initialIsAuthorSovereignCopy}
        originPublisherName={initialOriginPublisherName}
        warnings={publishWarnings}
      />

      <ArticleHistoryModal
        open={showHistoryModal}
        articleId={persistedIdRef.current ?? null}
        canEdit={initialCanEdit}
        onClose={() => setShowHistoryModal(false)}
        onRestored={() => {
          window.location.reload();
        }}
      />

      <RecoverArticleModal
        open={showRecoverModal}
        onClose={() => setShowRecoverModal(false)}
        articleId={persistedIdRef.current || collaborationRoomId || ''}
        articleTitle={title}
        publisherName={initialOriginPublisherName}
        currentUserId={initialAuthorId}
        currentLiveContent={liveContent || editor?.getHTML() || ''}
      />

      <ArticleDiffModal
        open={showDiffModal}
        onClose={() => setShowDiffModal(false)}
        articleTitle={title}
        draftTitle={title}
        liveContent={liveContent || ''}
        draftContent={editor.getHTML() || ''}
        isPublished={published}
        canReview={capabilities?.canReview ?? false}
        canPublish={capabilities?.canPublish ?? true}
        status={status}
        onApprove={capabilities?.canReview && onReview ? handleDiffApprove : undefined}
        onReject={capabilities?.canReview && onReview ? handleDiffReject : undefined}
        onDiscardDraft={onDiscardDraft ? handleDiscardDraft : undefined}
      />

      <PastedAnnotationsDialog
        open={Boolean(pastedAnnotationQueue && pastedAnnotationQueue.matches.length > 0)}
        current={pastedAnnotationQueue?.matches[0] ?? null}
        currentIndex={pastedAnnotationQueue?.currentIndex ?? 1}
        totalCount={pastedAnnotationQueue?.totalCount ?? 1}
        remainingCount={pastedAnnotationQueue?.matches.length ?? 0}
        onConfirmCurrent={handleConfirmCurrentPastedAnnotation}
        onSkipCurrent={handleSkipCurrentPastedAnnotation}
        onConfirmAll={handleConfirmAllPastedAnnotations}
        onSkipAll={handleSkipAllPastedAnnotations}
      />

      <ImageEditorDialog
        open={Boolean(imageBatch)}
        onOpenChange={(open) => {
          if (!open) setImageBatch(null);
        }}
        src={imageBatch?.src ?? null}
        fileName={imageBatch?.files[imageBatch.index]?.name ?? null}
        presets={imageBatch?.mode === 'gallery' ? galleryImagePresets : bodyImagePresets}
        onApply={handleImageBatchApply}
      />
    </div>
  );
}
