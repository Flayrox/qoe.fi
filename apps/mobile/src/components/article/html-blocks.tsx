import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import {
  NATIVE_RADII,
  NATIVE_SPACING,
  NativeText,
  useNativeTheme,
  type NativeTextVariant,
} from '@/components/ui';
import { playHaptic } from '@/lib/haptics';
import { scaleFontSize } from '@/lib/typography';
import type { CanonicalDocument } from '@qoe/sdk/mobile';

import { resolveEditorialFontFamily } from './native/highlight-hit';
import { resolveHighlightTint, type HighlightInk } from '@/features/article/highlight-colors';

import {
  absoluteTokenRect,
  buildBlockIndex,
  canonicalDocumentToBlocks,
  computeHighlightTokenMap,
  computeSpotlightTokenSet,
  htmlToBlocks,
  mergeRectsToBands,
  selectionToInfo,
  type Block,
  type HighlightLike,
  type Rect,
  type RectsBundle,
  type SegmentInfo,
  type SelectionInfo,
} from './html-blocks-core';

export type { SelectionInfo };

// =====================================================================
// 📄 html-blocks.tsx — Rendu + sélection mot-à-mot de l'article (mobile)
// =====================================================================
// Couche « vue » du moteur (logique pure dans html-blocks-core.ts) :
//   - Le contenu est rendu en TOKENS (mots) mesurables individuellement
//     (onLayout) — même typographie que le rendu mono-Text, donc même
//     mise en page ; chaque <li> est son propre flux.
//   - Gesture.Pan activé après appui long (~340 ms, tolérant au bougé :
//     activateAfterLongPress) : sélection d'un mot puis extension par
//     glissement sur tout l'article. Le surlignage live est peint en
//     OVERLAY (les tokens ne re-rendent jamais pendant le geste).
//   - Au relâchement : onSelect(SelectionInfo) → popover web-like
//     (Surligner / Citer / Annoter / Copier). La sélection reste peinte
//     tant que le popover est ouvert (prop `selection`).
//   - Les surlignages persistés (`highlights`) sont rendus INLINE dans le
//     texte (équivalent du <mark> web) via computeHighlightTokenSets.
// ⚠️ Sécurité : aucune exécution — on ne rend que des Text/Image React
//    Native, jamais de HTML brut (équivalent natif de sanitizeHtml).
// =====================================================================

const HIGHLIGHT_ALPHA = '33'; // surlignages persistés (inline <mark>)
const SELECTION_ALPHA = '5C'; // sélection live / popover ouvert
const SPOTLIGHT_ALPHA = '59'; // 🔦 passage deep-link (6-d) : plus soutenu
const HIT_SLOP = 40 * 40; // repli « token le plus proche » (rayon 40 px)

interface KindStyles {
  wrap?: StyleProp<ViewStyle>;
  tokenExtra?: TextStyle;
  textVariant?: NativeTextVariant;
}

function kindStylesFor(
  block: Block,
  palette: { textSecondary: string; borderStrong: string; surfaceElevated: string },
  fontScale: number,
  fontFamily: 'serif' | 'sans' = 'serif',
  lineHeightMultiplier = 1.65,
  textColorOverride?: string
): KindStyles {
  const fs = (n: number) => scaleFontSize(n, fontScale);
  const sansFont = Platform.OS === 'ios' ? 'System' : 'sans-serif';
  const bodyFont = fontFamily === 'sans' ? sansFont : resolveEditorialFontFamily({}, Platform.OS);
  const bodyLineHeight = Math.round(fs(17.5) * lineHeightMultiplier);
  const serifBold = resolveEditorialFontFamily({ bold: true }, Platform.OS);
  const serifItalic = resolveEditorialFontFamily({ italic: true }, Platform.OS);
  const monoFont = resolveEditorialFontFamily({ mono: true }, Platform.OS);
  const textColor = textColorOverride ? { color: textColorOverride } : undefined;
  switch (block.type) {
    case 'h1':
      return {
        wrap: { marginTop: NATIVE_SPACING.sm },
        textVariant: 'editorialHero',
        tokenExtra: { fontFamily: serifBold, fontSize: fs(26), lineHeight: fs(32), ...textColor },
      };
    case 'h2':
      return {
        wrap: { marginTop: NATIVE_SPACING.sm },
        textVariant: 'editorialTitle',
        tokenExtra: { fontFamily: serifBold, fontSize: fs(22), lineHeight: fs(28), ...textColor },
      };
    case 'h3':
      return {
        wrap: { marginTop: NATIVE_SPACING.sm },
        textVariant: 'editorialTitle',
        tokenExtra: { fontFamily: serifBold, fontSize: fs(19), lineHeight: fs(25), ...textColor },
      };
    case 'h4':
      return {
        wrap: { marginTop: NATIVE_SPACING.sm },
        textVariant: 'editorialSubtitle',
        tokenExtra: { fontFamily: serifBold, fontSize: fs(17), lineHeight: fs(23), ...textColor },
      };
    case 'blockquote':
      return {
        wrap: [styles.quote, { borderLeftColor: palette.borderStrong }],
        textVariant: 'editorialQuote',
        tokenExtra: {
          fontFamily: serifItalic,
          fontSize: fs(17),
          lineHeight: Math.round(fs(17) * Math.max(1.45, lineHeightMultiplier - 0.1)),
          color: textColorOverride ?? palette.textSecondary,
        },
      };
    case 'code':
      return {
        wrap: [styles.codeBlock, { backgroundColor: palette.surfaceElevated }],
        tokenExtra: { ...styles.codeText, fontFamily: monoFont, lineHeight: fs(19), ...textColor },
        textVariant: 'code',
      };
    default:
      return {
        textVariant: fontFamily === 'sans' ? 'body' : 'editorialBody',
        tokenExtra: {
          fontFamily: bodyFont,
          fontSize: fs(17.5),
          lineHeight: bodyLineHeight,
          ...textColor,
        },
      };
  }
}

function blockIsList(block: Block): block is { type: 'ul' | 'ol'; items: string[] } {
  return block.type === 'ul' || block.type === 'ol';
}

export interface ArticleHtmlProps {
  html: string;
  /** Échelle de lecture (préférence fontScale, 1 = standard). */
  fontScale?: number;
  /** Police de lecture du corps (`serif` Newsreader ou `sans`). */
  fontFamily?: 'serif' | 'sans';
  /** Multiplicateur d'interligne (1.48 / 1.65 / 1.88). */
  lineHeightMultiplier?: number;
  /** Couleur de texte forcée (mode papier Sépia / OLED). */
  textColorOverride?: string;
  /** Tap sur la pastille d'annotations de marge d'un paragraphe. */
  onBlockAnnotationsPress?: () => void;
  /** Couleurs d'encre locales par id/localId de surlignage. */
  highlightInks?: Record<string, HighlightInk>;
  /**
   * Surlignages (publics + les miens) à rendre inline dans le texte —
   * mêmes entrées que GET /v1/articles/{id}/highlights.
   */
  highlights?: (HighlightLike | null | undefined)[];
  /**
   * Document canonique (tranche 1-d) : les blocs viennent du serveur (fini
   * le re-parse HTML) et les marques sont peintes PAR OFFSETS. Absent →
   * moteur hérité (htmlToBlocks + recherche de texte).
   */
  document?: CanonicalDocument | null;
  /** Sélection en cours (popover ouvert) — maintient le surlignage live. */
  selection?: SelectionInfo | null;
  /** Relâchement d'une sélection → le passage choisi (texte brut + ordinal).
   *  `null` = tap en dehors de la sélection → fermer le popover. */
  onSelect?: (info: SelectionInfo | null) => void;
  /** Tap court sur un <mark> → le surlignage touché + sa position (menu
   *  d'actions : annoter / citer / supprimer). */
  onHighlightPress?: (highlight: HighlightLike, point: { x: number; y: number }) => void;
  /** Verrouille le scroll de la ScrollView pendant le geste de sélection. */
  onScrollLock?: (locked: boolean) => void;
  /** 🔦 Passage à mettre en avant (deep-link citation → article, 6-d) :
   *  offsets en code points dans le texte canonique + empreinte. Peint une
   *  fois si le sha correspond, puis signale sa position window à l'écran
   *  (qui scrolle dessus). */
  spotlight?: { start: number; end: number; sha: string } | null;
  /** Position window (Y) du passage peint — l'écran scrolle au passage. */
  onSpotlightMeasured?: (windowY: number) => void;
}

export function ArticleHtml({
  html,
  fontScale = 1,
  fontFamily = 'serif',
  lineHeightMultiplier = 1.65,
  textColorOverride,
  onBlockAnnotationsPress,
  highlightInks,
  highlights = [],
  document,
  selection = null,
  onSelect,
  onHighlightPress,
  onScrollLock,
  spotlight = null,
  onSpotlightMeasured,
}: ArticleHtmlProps) {
  const { palette } = useNativeTheme();
  const blocks = useMemo(
    () => (document ? canonicalDocumentToBlocks(document) : htmlToBlocks(html)),
    [document, html]
  );
  const index = useMemo(() => buildBlockIndex(blocks), [blocks]);
  // Carte token → surlignage : peinture inline + tap sur un <mark>.
  const highlightTokenMap = useMemo(
    () => computeHighlightTokenMap(index, highlights, document),
    [index, highlights, document]
  );
  const highlightedTokens = useMemo(() => new Set(highlightTokenMap.keys()), [highlightTokenMap]);
  // 🔦 Passage deep-link (6-d) : tokens peints par offsets, uniquement si
  // l'empreinte du document chargé correspond (jamais de faux surlignage).
  const spotlightTokens = useMemo(
    () => computeSpotlightTokenSet(index, document, spotlight),
    [index, document, spotlight]
  );

  const blockRects = useRef(new Map<number, Rect>());
  const rowRects = useRef(new Map<string, Rect>());
  const flowRects = useRef(new Map<string, Rect>());
  const tokenRects = useRef(new Map<string, Rect>());

  const hcColor = palette.primary + HIGHLIGHT_ALPHA;
  const selColor = palette.primary + SELECTION_ALPHA;
  const scColor = palette.primary + SPOTLIGHT_ALPHA;

  // Sélection live pendant le geste (peinture overlay, aucun re-render des tokens).
  const [liveSel, setLiveSel] = useState<{ a: string; b: string } | null>(null);
  const activeRef = useRef(false);
  const liveRef = useRef<{ a: string; b: string } | null>(null);

  const containerRef = useRef<ViewInstance>(null);

  const setBlock = (b: number) => (e: LayoutChangeEvent) => {
    blockRects.current.set(b, e.nativeEvent.layout);
  };
  const setRow = (key: string) => (e: LayoutChangeEvent) => {
    rowRects.current.set(key, e.nativeEvent.layout);
  };
  const setFlow = (key: string) => (e: LayoutChangeEvent) => {
    flowRects.current.set(key, e.nativeEvent.layout);
  };
  const setToken = (id: string) => (e: LayoutChangeEvent) => {
    tokenRects.current.set(id, e.nativeEvent.layout);
  };

  // 🔦 Deep-link (6-d) : une fois le passage peint et mesuré, on signale sa
  // position WINDOW à l'écran (qui calcule le scroll). Un seul essai par
  // passage — jamais de re-scroll si l'utilisateur lit ensuite.
  const spotlightScrolledRef = useRef(false);
  const spotlightKey =
    spotlight && spotlightTokens.size > 0
      ? `${spotlight.start}:${spotlight.end}:${spotlight.sha}`
      : null;

  useEffect(() => {
    if (!spotlightKey || spotlightScrolledRef.current) return;
    spotlightScrolledRef.current = true;
    // Premier token du passage dans l'ordre du document.
    let firstId: string | null = null;
    for (const segment of index) {
      for (const t of segment.tokens) {
        if (spotlightTokens.has(t.id)) {
          firstId = t.id;
          break;
        }
      }
      if (firstId) break;
    }
    if (!firstId) return;
    // Le layout des tokens (onLayout) arrive après le premier rendu — on
    // laisse une frame de respiration avant de mesurer.
    const timer = setTimeout(() => {
      const rect = absoluteTokenRect(bundles(), firstId!);
      if (!rect || !containerRef.current) return;
      containerRef.current.measureInWindow((_x: number, y: number) => {
        onSpotlightMeasured?.(y + rect.y);
      });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mesuré une seule fois par passage
  }, [spotlightKey]);

  const bundles = (): RectsBundle => ({
    blockRects: blockRects.current,
    rowRects: rowRects.current,
    flowRects: flowRects.current,
    tokenRects: tokenRects.current,
  });

  // Rects ABSOLUS (conteneur d'article) des tokens, recalculés une fois par
  // geste. ⚠️ Les rects mesurés par onLayout sont RELATIFS à leur flux — les
  // comparer directement aux coordonnées du doigt ne marche que sur le tout
  // premier paragraphe (d'où une sélection « qui ne marche pas » partout
  // ailleurs). On projette donc chaque token en coordonnées du conteneur.
  const absRects = useRef<{ id: string; r: Rect }[] | null>(null);
  const ensureAbsRects = (): { id: string; r: Rect }[] => {
    if (!absRects.current) {
      const out: { id: string; r: Rect }[] = [];
      for (const id of tokenRects.current.keys()) {
        const r = absoluteTokenRect(bundles(), id);
        if (r) out.push({ id, r });
      }
      absRects.current = out;
    }
    return absRects.current;
  };

  /**
   * Token sous le doigt, en coordonnées du conteneur. Repli : le token le
   * plus proche à ≤ 40 px (sélection tolérante dans les inter-paragraphes,
   * les marges et entre les lignes).
   */
  const hitTest = (x: number, y: number): string | null => {
    let best: { id: string; d: number } | null = null;
    for (const { id, r } of ensureAbsRects()) {
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
        return id;
      }
      const dx = x < r.x ? r.x - x : x > r.x + r.width ? x - (r.x + r.width) : 0;
      const dy = y < r.y ? r.y - y : y > r.y + r.height ? y - (r.y + r.height) : 0;
      const d = dx * dx + dy * dy;
      if (d <= HIT_SLOP && (!best || d < best.d)) best = { id, d };
    }
    return best ? best.id : null;
  };

  // Les handlers vivent dans une ref (réassignée à chaque render) : ils
  // ferment sur l'index/layout COURANTS sans recréer la gesture.
  const handlers = useRef({
    begin(_x: number, _y: number) {},
    extend(_x: number, _y: number) {},
    finish() {},
    dismiss() {},
    tap(_x: number, _y: number) {},
  });
  handlers.current.begin = (x, y) => {
    const id = hitTest(x, y);
    if (!id) return;
    activeRef.current = true;
    liveRef.current = { a: id, b: id };
    setLiveSel({ a: id, b: id });
    onScrollLock?.(true);
    playHaptic('Light'); // départ de sélection : petit tick
  };
  handlers.current.extend = (x, y) => {
    if (!activeRef.current) return;
    const id = hitTest(x, y);
    if (!id) return;
    liveRef.current = { a: liveRef.current!.a, b: id };
    setLiveSel({ a: liveRef.current!.a, b: id });
  };
  handlers.current.finish = () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    onScrollLock?.(false);
    playHaptic('Heavy'); // relâchement : impact plus marqué
    const sel = liveRef.current;
    liveRef.current = null;
    absRects.current = null; // prochain geste : re-mesure fraîche
    setLiveSel(null);
    if (!sel) return;
    const info = selectionToInfo(index, sel.a, sel.b, bundles(), document);
    if (info) onSelect?.(info);
  };

  // Tap en dehors de la sélection → ferme le popover (onSelect(null)).
  // Uniquement actif quand une sélection est affichée ; l'appui long qui
  // lance une nouvelle sélection n'est jamais intercepté (maxDuration court).
  handlers.current.dismiss = () => {
    if (selection && !activeRef.current) onSelect?.(null);
  };

  // Tap court : si une sélection est ouverte → on la ferme ; sinon, si le
  // doigt tombe sur un token surligné → menu d'actions du surlignage.
  handlers.current.tap = (x, y) => {
    if (selection && !activeRef.current) {
      onSelect?.(null);
      return;
    }
    if (activeRef.current) return;
    const id = hitTest(x, y);
    if (!id) return;
    const hl = highlightTokenMap.get(id);
    if (!hl) return;
    const rect = absoluteTokenRect(bundles(), id);
    if (!rect) return;
    onHighlightPress?.(hl, { x: rect.x + rect.width / 2, y: rect.y });
  };

  // ⚠️ Les callbacks de Gesture.Pan tournent sur le runtime UI (worklets
  // RNGH + Reanimated) : on ne peut PAS y appeler des fonctions JS du
  // thread React directement — « Tried to synchronously call a Remote
  // Function ». Chaque entrée rebondit via runOnJS vers un wrapper qui lit
  // `handlers.current` AU MOMENT de l'appel (jamais de closure périmée).
  const gesture = useMemo(() => {
    const beginJS = (x: number, y: number) => handlers.current.begin(x, y);
    const extendJS = (x: number, y: number) => handlers.current.extend(x, y);
    const finishJS = () => handlers.current.finish();
    const tapJS = (x: number, y: number) => handlers.current.tap(x, y);
    const pan = Gesture.Pan()
      .activateAfterLongPress(340)
      .shouldCancelWhenOutside(false)
      .onStart((e) => runOnJS(beginJS)(e.x, e.y))
      .onUpdate((e) => runOnJS(extendJS)(e.x, e.y))
      .onEnd(() => runOnJS(finishJS)())
      .onFinalize(() => runOnJS(finishJS)());
    // Race : le tap court (≤ 250 ms) gagne → fermer le popover ou ouvrir le
    // menu d'un surlignage ; l'appui long (> 250 ms) fait échouer le tap →
    // la sélection peut recommencer. Toujours actif (pas de sélection
    // requise pour taper sur un <mark>).
    const tap = Gesture.Tap()
      .maxDuration(250)
      .maxDistance(20)
      .onEnd((e, success) => {
        'worklet';
        if (success) runOnJS(tapJS)(e.x, e.y);
      });
    return Gesture.Race(pan, tap);
    // Tout passe par handlers.current (ref réassignée à chaque render) :
    // aucune dépendance nécessaire dans ce useMemo.
  }, []);

  // Rendu des blocs — mémoïsé : la peinture live ne re-rend que l'overlay.
  const blocksUi = useMemo(() => {
    const byBlock = new Map<number, SegmentInfo[]>();
    for (const segment of index) {
      const list = byBlock.get(segment.blockIdx) ?? [];
      list.push(segment);
      byBlock.set(segment.blockIdx, list);
    }
    return blocks.map((block, b) => {
      const segments = byBlock.get(b);
      if (!segments?.length) {
        return block.type === 'img' || block.type === 'hr' ? (
          <BlockView key={b} block={block} />
        ) : null;
      }
      const list = blockIsList(block);
      const kind = kindStylesFor(
        block,
        palette,
        fontScale,
        fontFamily,
        lineHeightMultiplier,
        textColorOverride
      );
      const blockHighlightIds = new Set<string>();
      for (const seg of segments) {
        for (const tok of seg.tokens) {
          const hl = highlightTokenMap.get(tok.id);
          if (hl?.id) blockHighlightIds.add(hl.id);
        }
      }
      const blockHighlightCount = blockHighlightIds.size;
      return (
        <View
          key={b}
          accessible
          accessibilityRole="text"
          accessibilityLabel={segments.map((s) => s.display).join(' ')}
          style={[kind.wrap, list && styles.list]}
          onLayout={setBlock(b)}
        >
          {blockHighlightCount > 0 && onBlockAnnotationsPress ? (
            <Pressable
              onPress={onBlockAnnotationsPress}
              hitSlop={8}
              accessibilityRole="button"
              style={{
                position: 'absolute',
                right: -6,
                top: 2,
                zIndex: 4,
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 999,
                backgroundColor: palette.primarySoft,
              }}
            >
              <NativeText variant="micro" color={palette.primary} tabularNums>
                +{blockHighlightCount}
              </NativeText>
            </Pressable>
          ) : null}
          {list
            ? segments.map((segment) => (
                <View
                  key={segment.flowId}
                  style={styles.listItem}
                  onLayout={setRow(segment.flowId)}
                >
                  <NativeText
                    variant="editorialBody"
                    tone="secondary"
                    style={[
                      styles.bullet,
                      {
                        fontSize: scaleFontSize(17.5, fontScale),
                        lineHeight: scaleFontSize(28.5, fontScale),
                      },
                    ]}
                  >
                    {block.type === 'ol' ? `${segment.itemIdx + 1}.` : '•'}
                  </NativeText>
                  <TokenFlow
                    segment={segment}
                    kind={kind}
                    listItem
                    highlighted={highlightedTokens}
                    highlightTokenMap={highlightTokenMap}
                    highlightInks={highlightInks}
                    hcColor={hcColor}
                    spotlightTokens={spotlightTokens}
                    scColor={scColor}
                    onLayoutFlow={setFlow(segment.flowId)}
                    onLayoutToken={setToken}
                  />
                </View>
              ))
            : segments.map((segment) => (
                <TokenFlow
                  key={segment.flowId}
                  segment={segment}
                  kind={kind}
                  highlighted={highlightedTokens}
                  highlightTokenMap={highlightTokenMap}
                  highlightInks={highlightInks}
                  hcColor={hcColor}
                  spotlightTokens={spotlightTokens}
                  scColor={scColor}
                  onLayoutFlow={setFlow(segment.flowId)}
                  onLayoutToken={setToken}
                />
              ))}
        </View>
      );
    });
  }, [
    blocks,
    index,
    highlightedTokens,
    highlightTokenMap,
    highlightInks,
    hcColor,
    spotlightTokens,
    scColor,
    palette,
    fontScale,
    fontFamily,
    lineHeightMultiplier,
    textColorOverride,
    onBlockAnnotationsPress,
  ]);

  // Overlay de sélection — BANDES CONTINUES par ligne (comme la sélection
  // native : un seul bloc entre les deux bornes, pas des « pastilles » mot
  // par mot). pointerEvents none : ne bloque ni le scroll ni les gestes.
  const overlayBands = useMemo(() => {
    const paintRange = liveSel ?? (selection ? { a: selection.from, b: selection.to } : null);
    if (!paintRange) return [];
    const rects = bundles();
    const chips: Rect[] = [];
    for (const segment of index) {
      for (const t of segment.tokens) {
        if (!isBetween(t, paintRange.a, paintRange.b)) continue;
        const r = absoluteTokenRect(rects, t.id);
        if (r) chips.push(r);
      }
    }
    return mergeRectsToBands(chips);
  }, [liveSel, selection, index]);

  return (
    <GestureDetector gesture={gesture}>
      <View ref={containerRef} style={styles.container}>
        {blocksUi}
        {overlayBands.length > 0 ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {overlayBands.map((r, i) => (
              <View
                key={i}
                style={[
                  styles.selectionChip,
                  {
                    left: r.x,
                    top: r.y,
                    width: r.width,
                    height: r.height,
                    backgroundColor: selColor,
                  },
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** `t` est-il entre les tokens `a` et `b` (bornes incluses, ordre document) ? */
function isBetween(t: SegmentInfo['tokens'][number], aId: string, bId: string): boolean {
  const p = [t.blockIdx, t.itemIdx, t.tokIdx];
  const pa = aId.split(':').map(Number);
  const pb = bId.split(':').map(Number);
  const lo =
    pa[0] < pb[0] ||
    (pa[0] === pb[0] && pa[1] < pb[1]) ||
    (pa[0] === pb[0] && pa[1] === pb[1] && pa[2] <= pb[2])
      ? pa
      : pb;
  const hi = lo === pa ? pb : pa;
  const atOrAfterLo =
    p[0] > lo[0] ||
    (p[0] === lo[0] && p[1] > lo[1]) ||
    (p[0] === lo[0] && p[1] === lo[1] && p[2] >= lo[2]);
  const atOrBeforeHi =
    p[0] < hi[0] ||
    (p[0] === hi[0] && p[1] < hi[1]) ||
    (p[0] === hi[0] && p[1] === hi[1] && p[2] <= hi[2]);
  return atOrAfterLo && atOrBeforeHi;
}

function TokenFlow({
  segment,
  kind,
  listItem,
  highlighted,
  highlightTokenMap,
  highlightInks,
  hcColor,
  spotlightTokens,
  scColor,
  onLayoutFlow,
  onLayoutToken,
}: {
  segment: SegmentInfo;
  kind: KindStyles;
  listItem?: boolean;
  highlighted: Set<string>;
  highlightTokenMap: Map<string, HighlightLike>;
  highlightInks?: Record<string, HighlightInk>;
  hcColor: string;
  spotlightTokens?: Set<string>;
  scColor?: string;
  onLayoutFlow: (e: LayoutChangeEvent) => void;
  onLayoutToken: (id: string) => (e: LayoutChangeEvent) => void;
}) {
  const variant = kind.textVariant ?? 'editorialBody';
  const colorForToken = (id: string): string => {
    const hl = highlightTokenMap.get(id);
    const key = hl?.id || hl?.localId;
    const customTint = key ? resolveHighlightTint(highlightInks?.[key]) : null;
    return customTint ?? hcColor;
  };
  // Couleur de fond d'un mot : le passage deep-link (6-d) prime sur le
  // surlignage persistant ; ni l'un ni l'autre → transparent.
  const bgFor = (id: string): string | undefined => {
    if (spotlightTokens?.has(id) && scColor) return scColor;
    if (highlighted.has(id)) return colorForToken(id);
    return undefined;
  };
  // L'espace inter-mot porte la couleur quand SES DEUX voisins la portent
  // (bande continue, pas de « pastilles » séparées).
  const spaceBg = (aId: string, bId: string): string | undefined => {
    const bothSpot = spotlightTokens?.has(aId) && spotlightTokens?.has(bId) && scColor;
    if (bothSpot) return scColor;
    if (highlighted.has(aId) && highlighted.has(bId)) return colorForToken(aId);
    return undefined;
  };
  return (
    <View style={[styles.tokenFlow, listItem && styles.tokenFlowItem]} onLayout={onLayoutFlow}>
      {segment.tokens.map((t, i) => (
        // Cluster mot + espace : on mesure le MOT exactement, l'espace suit
        // (une coupure de ligne emporte le mot avec son espace, comme le
        // texte natif consomme l'espace en fin de ligne).
        <View key={t.id} style={styles.tokenCluster} onLayout={onLayoutToken(t.id)}>
          <NativeText
            variant={variant}
            scale={false}
            style={[kind.tokenExtra, { backgroundColor: bgFor(t.id) }]}
          >
            {t.text}
          </NativeText>
          {i < segment.tokens.length - 1 ? (
            // L'espace entre deux mots surlignés porte AUSSI la couleur du
            // <mark> — sinon le surlignage ressemble à des pastilles
            // séparées (« pills ») au lieu d'une bande continue.
            <NativeText
              variant={variant}
              scale={false}
              style={[
                kind.tokenExtra,
                { backgroundColor: spaceBg(t.id, segment.tokens[i + 1].id) },
              ]}
              accessible={false}
            >
              {' '}
            </NativeText>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function BlockView({ block }: { block: Block }) {
  const { palette } = useNativeTheme();
  switch (block.type) {
    case 'img':
      return (
        <Image
          source={{ uri: block.src }}
          style={[styles.image, { backgroundColor: palette.surfaceElevated }]}
          contentFit="cover"
          transition={200}
          accessibilityLabel={block.alt}
        />
      );
    case 'hr':
      return <View style={[styles.hr, { backgroundColor: palette.border }]} />;
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  container: {
    gap: NATIVE_SPACING.gutter,
  },
  /** Flux de mots (flexWrap) — mêmes métriques que le texte mono-Text. */
  tokenFlow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    flexShrink: 1,
  },
  tokenFlowItem: {
    flex: 1,
  },
  /** Cluster mot + espace : géométrie du mot mesurée indépendamment. */
  tokenCluster: {
    flexDirection: 'row',
  },
  selectionChip: {
    position: 'absolute',
    borderRadius: 4,
  },
  quote: {
    borderLeftWidth: 3,
    paddingLeft: NATIVE_SPACING.gutter,
    paddingVertical: NATIVE_SPACING.xs,
  },
  list: {
    gap: NATIVE_SPACING.xs,
  },
  listItem: {
    flexDirection: 'row',
    gap: NATIVE_SPACING.sm,
  },
  bullet: {
    width: 20,
  },
  image: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: NATIVE_RADII.md,
    borderCurve: 'continuous',
  },
  hr: {
    height: StyleSheet.hairlineWidth,
    marginVertical: NATIVE_SPACING.sm,
  },
  codeBlock: {
    padding: NATIVE_SPACING.gutter,
    borderRadius: NATIVE_RADII.sm,
    borderCurve: 'continuous',
  },
  codeText: {
    lineHeight: 19,
  },
});

// Ré-export de compatibilité (tests + appels existants).
export { blockText } from './html-blocks-core';
