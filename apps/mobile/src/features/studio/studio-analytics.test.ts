import { describe, expect, it, vi } from 'vitest';

import {
  buildDailySeriesBars,
  computeAudienceBreakdown,
  computeBarWidthPercent,
  computeBreakdownRows,
  computeReadingQuality,
  formatDurationCompact,
  normalizeAnalyticsPeriod,
  normalizePercent,
} from './studio-analytics-screen';
import { buildSingleArticleQuality } from './studio-article-analytics-screen';
import {
  collaborationRoleLabel,
  mapCollaborationRoleBadge,
  normalizeInviteParam,
  resolveInviteErrorMessage,
} from '@/features/join/join-helpers';

vi.mock('react-native', () => ({
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: <T>(styles: T) => styles, hairlineWidth: 0.5 },
  View: 'View',
  findNodeHandle: vi.fn(),
}));
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'GestureDetector',
  Gesture: {
    Pan: () => ({
      activeOffsetX: () => ({
        failOffsetY: () => ({
          onBegin: () => ({ onUpdate: () => ({ onFinalize: () => ({}) }) }),
        }),
      }),
    }),
    Tap: () => ({ onEnd: () => ({}) }),
    Race: () => ({}),
  },
}));
vi.mock('react-native-reanimated', () => ({
  runOnJS: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(),
  useQueryClient: vi.fn(),
}));
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: vi.fn() },
}));
vi.mock('lucide-react-native', () => ({
  ArrowUpRight: 'ArrowUpRight',
  BarChart3: 'BarChart3',
  Bookmark: 'Bookmark',
  ChevronRight: 'ChevronRight',
  ExternalLink: 'ExternalLink',
  Eye: 'Eye',
  FileText: 'FileText',
  Gauge: 'Gauge',
  Globe: 'Globe',
  Heart: 'Heart',
  Highlighter: 'Highlighter',
  MessageSquare: 'MessageSquare',
  PenLine: 'PenLine',
  RefreshCw: 'RefreshCw',
  Repeat2: 'Repeat2',
  ShieldAlert: 'ShieldAlert',
  Users: 'Users',
  Wallet: 'Wallet',
}));
vi.mock('./studio-shell', () => ({
  StudioScreenShell: 'StudioScreenShell',
}));
vi.mock('./studio-context', () => ({
  useStudioWorkspace: vi.fn(),
}));
vi.mock('@/features/studio/studio-context', () => ({
  useStudioWorkspace: vi.fn(),
}));
vi.mock('./studio-format', () => ({
  formatStudioCount: (n: number) => String(n ?? 0),
  formatStudioCurrency: (n: number) => `${n}c`,
  formatStudioDay: (s: string) => s,
  formatStudioDateTime: (s: string) => s,
  getActiveLocale: () => 'fr',
}));
vi.mock('@/features/studio/studio-format', () => ({
  formatStudioCount: (n: number) => String(n ?? 0),
  formatStudioCurrency: (n: number) => `${n}c`,
  formatStudioDay: (s: string) => s,
  formatStudioDateTime: (s: string) => s,
  getActiveLocale: () => 'fr',
}));
vi.mock('@/components/ui', () => ({
  NATIVE_RADII: { sm: 10, md: 14, lg: 18, xl: 28, pill: 999 },
  NativeBadge: 'NativeBadge',
  NativeButton: 'NativeButton',
  NativeEmptyState: 'NativeEmptyState',
  NativeErrorState: 'NativeErrorState',
  NativeFilterChip: 'NativeFilterChip',
  NativeIconButton: 'NativeIconButton',
  NativeListRow: 'NativeListRow',
  NativeListSection: 'NativeListSection',
  NativeListSeparator: 'NativeListSeparator',
  NativeLoadingState: 'NativeLoadingState',
  NativeStickyTabs: 'NativeStickyTabs',
  NativeText: 'NativeText',
  useNativeTheme: () => ({ palette: {} }),
}));
vi.mock('@/constants/theme', () => ({ Spacing: { sm: 8, md: 16 } }));
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@/lib/haptics', () => ({ playHaptic: vi.fn() }));
vi.mock('@/lib/i18n', () => ({
  t: (_key: string, fallback: string) => fallback,
}));

describe('analytics créateur — helpers purs', () => {
  it('normalise la période analytics avec repli 30d', () => {
    expect(normalizeAnalyticsPeriod('7d')).toBe('7d');
    expect(normalizeAnalyticsPeriod('30d')).toBe('30d');
    expect(normalizeAnalyticsPeriod('90d')).toBe('90d');
    expect(normalizeAnalyticsPeriod('all')).toBe('30d');
    expect(normalizeAnalyticsPeriod(undefined)).toBe('30d');
  });

  it('normalise les pourcentages ratio (0..1) et base 100', () => {
    expect(normalizePercent(0.75)).toBe(75);
    expect(normalizePercent(0.123)).toBe(12);
    expect(normalizePercent(82)).toBe(82);
    expect(normalizePercent(140)).toBe(100);
    expect(normalizePercent(-5)).toBe(0);
    expect(normalizePercent(Number.NaN)).toBe(0);
    expect(normalizePercent(null)).toBe(0);
  });

  it('formate les durées moyennes de session de façon compacte', () => {
    expect(formatDurationCompact(0)).toBe('0 s');
    expect(formatDurationCompact(42.4)).toBe('42 s');
    expect(formatDurationCompact(120)).toBe('2 min');
    expect(formatDurationCompact(185)).toBe('3 min 5 s');
    expect(formatDurationCompact(3600)).toBe('1 h');
    expect(formatDurationCompact(3900)).toBe('1 h 5 min');
  });

  it('calcule des largeurs de barres proportionnelles avec plancher visible', () => {
    expect(computeBarWidthPercent(0, 100)).toBe(0);
    expect(computeBarWidthPercent(50, 0)).toBe(0);
    expect(computeBarWidthPercent(1, 1000)).toBe(4);
    expect(computeBarWidthPercent(50, 100)).toBe(50);
    expect(computeBarWidthPercent(120, 100)).toBe(100);
  });

  it('agrège les taux de complétion en deep/skim/bounce totalisant 100 %', () => {
    expect(computeReadingQuality([])).toEqual({
      deep: 0,
      skim: 0,
      bounce: 0,
      sampleCount: 0,
      avgCompletionPercent: 0,
    });

    const summary = computeReadingQuality([0.9, 0.8, 0.6, 0.3, 0]);
    expect(summary.sampleCount).toBe(4);
    expect(summary.deep).toBe(50);
    expect(summary.skim).toBe(25);
    expect(summary.bounce).toBe(25);
    expect(summary.deep + summary.skim + summary.bounce).toBe(100);
    expect(summary.avgCompletionPercent).toBe(65);
  });

  it('classe un article individuel en deep/skim/bounce ou empty', () => {
    expect(buildSingleArticleQuality(0).bucket).toBe('empty');
    expect(buildSingleArticleQuality(0.84)).toMatchObject({
      bucket: 'deep',
      completionPercent: 84,
      deepPercent: 84,
    });
    expect(buildSingleArticleQuality(0.62)).toMatchObject({
      bucket: 'skim',
      completionPercent: 62,
      skimPercent: 62,
    });
    expect(buildSingleArticleQuality(0.28)).toMatchObject({
      bucket: 'bounce',
      completionPercent: 28,
      bouncePercent: 28,
    });
  });

  it('trie les sources de provenance et calcule part + largeur', () => {
    const rows = computeBreakdownRows([
      { key: 'direct', count: 30 },
      { key: 'social', count: 60 },
      { key: 'empty', count: 0 },
      { key: 'newsletter', count: 10 },
    ]);
    expect(rows.map((r) => r.key)).toEqual(['social', 'direct', 'newsletter']);
    expect(rows[0]).toEqual({ key: 'social', count: 60, sharePercent: 60, widthPercent: 100 });
    expect(rows[1]).toEqual({ key: 'direct', count: 30, sharePercent: 30, widthPercent: 50 });
    expect(rows[2]).toEqual({ key: 'newsletter', count: 10, sharePercent: 10, widthPercent: 17 });
  });

  it('normalise les séries quotidiennes en barres verticales', () => {
    const bars = buildDailySeriesBars(
      [
        { day: '2026-12-01', count: 0 },
        { day: '2026-12-02', count: 50 },
        { day: '2026-12-03', count: 100 },
      ],
      2
    );
    expect(bars).toEqual([
      { day: '2026-12-02', count: 50, heightPercent: 50 },
      { day: '2026-12-03', count: 100, heightPercent: 100 },
    ]);
  });

  it('calcule la répartition audience gratuits / payants et le taux actif', () => {
    expect(computeAudienceBreakdown(0, 0, 0)).toEqual({
      total: 0,
      active: 0,
      premium: 0,
      free: 0,
      premiumSharePercent: 0,
      freeSharePercent: 0,
      activeRatePercent: 0,
    });

    expect(computeAudienceBreakdown(200, 150, 50)).toEqual({
      total: 200,
      active: 150,
      premium: 50,
      free: 150,
      premiumSharePercent: 25,
      freeSharePercent: 75,
      activeRatePercent: 75,
    });
  });

  it('normalise les tokens et rôles des deep links /join', () => {
    expect(normalizeInviteParam('  abc123  ')).toBe('abc123');
    expect(normalizeInviteParam(['tok1', 'tok2'])).toBe('tok1');
    expect(normalizeInviteParam(undefined)).toBe('');
    expect(mapCollaborationRoleBadge('CO_AUTHOR')).toBe('coAuthor');
    expect(mapCollaborationRoleBadge('TRANSLATOR')).toBe('translator');
    expect(mapCollaborationRoleBadge('PHOTOGRAPHER')).toBe('photographer');
    expect(collaborationRoleLabel('CO_AUTHOR')).toBe('Co-auteur');
    expect(resolveInviteErrorMessage('Lien expiré', 'fallback')).toBe(
      'Ce lien d’invitation a expiré.'
    );
  });
});
