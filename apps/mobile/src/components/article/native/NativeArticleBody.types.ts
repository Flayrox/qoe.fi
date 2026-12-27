import type { CanonicalDocument } from '@qoe/sdk/mobile';
import type { HighlightInk } from '@/features/article/highlight-colors';
import type { HighlightLike, SelectionInfo } from '../html-blocks-core';

export interface NativeArticleBodyProps {
  /** Document canonique (source de vérité unique du texte et des ancres). */
  document: CanonicalDocument;
  /** Échelle de lecture (préférence fontScale, 1 = standard). */
  fontScale?: number;
  /** Famille typographique (serif Newsreader par défaut, sans système). */
  fontFamily?: 'serif' | 'sans';
  /** Multiplicateur de hauteur de ligne (défaut 1.65). */
  lineHeightMultiplier?: number;
  /** Surcharge de couleur du texte (ex. thème papier sépia ou OLED pur). */
  textColorOverride?: string;
  /** Couleurs d'encre locales par identifiant de surlignage. */
  highlightInks?: Record<string, HighlightInk>;
  /** Inclure les marques officielles embarquées dans le document canonique. */
  includeDocumentOfficialMarks?: boolean;
  /** Surlignages de l'article (publics, privés, officiels). */
  highlights?: (HighlightLike | null | undefined)[];
  /** Sélection courante affichée. */
  selection?: SelectionInfo | null;
  /** Callback lors d'une sélection de texte (ou dé-sélection si null). */
  onSelect: (info: SelectionInfo | null) => void;
  /** Tap sur un <mark> → le surlignage + sa position (menu d'actions). */
  onHighlightPress?: (highlight: HighlightLike, point: { x: number; y: number }) => void;
  /** Verrouillage du scroll parent (si nécessaire). */
  onScrollLock?: (locked: boolean) => void;
  /** 🔦 Passage à mettre en avant (deep-link citation → article). */
  spotlight?: { start: number; end: number; sha: string } | null;
  /** Notification quand la position du spotlight a été mesurée (pour scrollTo). */
  onSpotlightMeasured?: (tokenWindowY: number) => void;
}
