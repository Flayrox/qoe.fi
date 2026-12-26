import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { rnElement } = vi.hoisted(() => ({
  rnElement:
    (name: string) =>
    ({ children, testID, recyclingKey }: Record<string, unknown>) =>
      React.createElement(
        'div',
        {
          'data-rn': name,
          'data-testid': testID ? String(testID) : undefined,
          'data-recycling-key': recyclingKey ? String(recyclingKey) : undefined,
        },
        children as React.ReactNode
      ),
}));

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceTransparencyEnabled: vi.fn().mockResolvedValue(false),
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  ActivityIndicator: rnElement('ActivityIndicator'),
  Animated: {
    Value: class {
      constructor(public value: number) {}
      setValue(v: number) {
        this.value = v;
      }
      interpolate() {
        return 0;
      }
    },
    View: rnElement('Animated.View'),
    timing: () => ({
      start: (cb?: (res: { finished: boolean }) => void) => cb?.({ finished: true }),
    }),
    parallel: () => ({
      start: (cb?: (res: { finished: boolean }) => void) => cb?.({ finished: true }),
    }),
    sequence: () => ({ start: () => {} }),
    loop: () => ({ start: () => {}, stop: () => {} }),
  },
  Easing: {
    out: () => () => 0,
    in: () => () => 0,
    inOut: () => () => 0,
    cubic: () => 0,
    ease: () => 0,
  },
  Modal: rnElement('Modal'),
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'web', Version: 0 },
  Pressable: ({ children, testID }: Record<string, unknown>) =>
    React.createElement(
      'button',
      { 'data-rn': 'Pressable', 'data-testid': testID ? String(testID) : undefined },
      children as React.ReactNode
    ),
  ScrollView: rnElement('ScrollView'),
  StyleSheet: {
    hairlineWidth: 0.5,
    absoluteFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
    create: <T,>(value: T) => value,
  },
  Switch: rnElement('Switch'),
  Text: rnElement('Text'),
  TextInput: rnElement('TextInput'),
  View: rnElement('View'),
  useColorScheme: () => 'dark',
}));

vi.mock('expo-blur', () => ({ BlurView: rnElement('BlurView') }));
vi.mock('expo-glass-effect', () => ({
  GlassView: rnElement('GlassView'),
  GlassContainer: rnElement('GlassContainer'),
  isLiquidGlassAvailable: () => false,
  isGlassEffectAPIAvailable: () => false,
}));
vi.mock('expo-image', () => ({ Image: rnElement('ExpoImage') }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: rnElement('SafeAreaView') }));
vi.mock('@qoe/brand/native', () => ({
  CertifiedBadge: rnElement('CertifiedBadge'),
  MediaEmblem: rnElement('MediaEmblem'),
  UserSilhouette: rnElement('UserSilhouette'),
}));
vi.mock('lucide-react-native', () => {
  const icon =
    (name: string) =>
    ({ color, fill }: Record<string, unknown>) =>
      React.createElement('span', {
        'data-lucide': name,
        'data-color': color ? String(color) : undefined,
        'data-fill': fill ? String(fill) : undefined,
      });
  return {
    Bookmark: icon('Bookmark'),
    Building2: icon('Building2'),
    Camera: icon('Camera'),
    Check: icon('Check'),
    ChevronRight: icon('ChevronRight'),
    ChevronsUpDown: icon('ChevronsUpDown'),
    Clock: icon('Clock'),
    Crown: icon('Crown'),
    Eye: icon('Eye'),
    Heart: icon('Heart'),
    Languages: icon('Languages'),
    MessageCircle: icon('MessageCircle'),
    PenLine: icon('PenLine'),
    PenTool: icon('PenTool'),
    Repeat2: icon('Repeat2'),
    Search: icon('Search'),
    Share: icon('Share'),
    Shield: icon('Shield'),
    ShieldCheck: icon('ShieldCheck'),
    Trash2: icon('Trash2'),
    UserPlus: icon('UserPlus'),
    UserRound: icon('UserRound'),
    Users: icon('Users'),
    X: icon('X'),
  };
});

import { Heart, Trash2 } from 'lucide-react-native';

import {
  NativeAccentProvider,
  NativeActionBar,
  NativeAvatar,
  NativeAvatarStack,
  NativeEditorialCard,
  NativeFeedRow,
  NativeFilterChip,
  NativeRoleBadge,
  NativeSearchPill,
  NativeSheet,
  NativeStickyTabs,
  NativeText,
  NativeTimestamp,
  NativeUIProvider,
  NativeUserHandle,
  useNativeTheme,
} from '../index';

function ThemeProbe() {
  const { palette, surfaceContext } = useNativeTheme();
  return React.createElement('span', {
    'data-primary': palette.primary,
    'data-context': surfaceContext,
  });
}

describe('composants @qoe/ui/native v2', () => {
  it('NativeAccentProvider expose surfaceContext=creator sans modifier primary', () => {
    const html = renderToStaticMarkup(
      <NativeUIProvider mode="dark">
        <NativeAccentProvider accent="studio">
          <ThemeProbe />
        </NativeAccentProvider>
      </NativeUIProvider>
    );
    expect(html).toContain('data-primary="#f25a3c"');
    expect(html).toContain('data-context="creator"');
  });

  it('rend NativeAvatar (9 tailles, ring, cutout, recyclingKey) et NativeAvatarStack (overlap + diagonal)', () => {
    const users = [
      {
        id: 'u1',
        name: 'Camille Martin',
        username: 'camille',
        logoUrl: 'https://cdn.example/1.jpg',
      },
      { id: 'u2', name: 'Le Journal', username: 'journal', type: 'MEDIA' },
      { id: 'u3', name: 'Alex', username: 'alex' },
      { id: 'u4', name: 'Sora', username: 'sora' },
    ];

    const html = renderToStaticMarkup(
      <NativeUIProvider mode="dark">
        <NativeAvatar user={users[0]} size="profile" ring="active" cutoutColor="#000000" />
        <NativeAvatarStack users={users} max={3} layout="overlap" />
        <NativeAvatarStack
          users={users}
          layout="diagonal"
          actionBadge={{ icon: Heart, tone: 'like', filled: true }}
        />
      </NativeUIProvider>
    );

    expect(html).toContain('data-rn="UserSilhouette"');
    expect(html).toContain('data-rn="MediaEmblem"');
    expect(html).toContain('data-recycling-key="u1"');
    expect(html).toContain('+1');
    expect(html).toContain('data-lucide="Heart"');
  });

  it('rend NativeUserHandle 1-ligne (timestamp + publication) et NativeRoleBadge collab', () => {
    const html = renderToStaticMarkup(
      <NativeUIProvider mode="light">
        <NativeUserHandle
          user={{ name: 'Camille Martin', username: 'camille', isCertified: true }}
          timestamp="2h"
          publication={{ name: 'Le Courrier', slug: 'courrier' }}
          onPressPublication={() => {}}
        />
        <NativeRoleBadge role="coAuthor" />
        <NativeRoleBadge role="translator" label="Translator" />
        <NativeRoleBadge role="creator" />
      </NativeUIProvider>
    );

    expect(html).toContain('Camille Martin');
    expect(html).toContain('@camille');
    expect(html).toContain('Le Courrier');
    expect(html).toContain('2h');
    expect(html).toContain('Co-auteur');
    expect(html).toContain('Translator');
    expect(html).toContain('Créateur');
  });

  it('rend les 8 nouveaux composants (Chip, FeedRow, EditorialCard, ActionBar, StickyTabs, Sheet, SearchPill, Timestamp)', () => {
    const now = Date.UTC(2026, 7, 18, 12, 0, 0);
    const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();

    const html = renderToStaticMarkup(
      <NativeUIProvider mode="dark">
        <NativeFilterChip label="Articles" count={12} selected />
        <NativeFeedRow
          avatar={<NativeAvatar user={{ name: 'Camille' }} size="feed" />}
          connectorTop
          connectorBottom
          header={<NativeText variant="footnoteStrong">Camille</NativeText>}
          footer={
            <NativeActionBar
              replyCount={4}
              repostCount={12}
              likeCount={1240}
              liked
              reposted
              bookmarked
              onReply={() => {}}
              onRepost={() => {}}
              onLike={() => {}}
              onBookmark={() => {}}
              onShare={() => {}}
            />
          }
        >
          <NativeText variant="postBody">Une pensée nette sur fond OLED.</NativeText>
        </NativeFeedRow>
        <NativeEditorialCard
          variant="feed"
          title="L'architecture éditoriale"
          excerpt="Un extrait concis."
          coverUrl="https://cdn.example/cover.jpg"
          author={{ name: 'Camille Martin', username: 'camille', isCertified: true }}
          publication={{ name: 'Qoe Mag' }}
          category="Design"
          readingTimeLabel="6 min"
          publishedAtLabel="3j"
          isPremium
        />
        <NativeEditorialCard
          variant="hero"
          title="Enquête à la une"
          coverUrl="https://cdn.example/hero.jpg"
        />
        <NativeEditorialCard
          variant="compact"
          title="Brève compacte"
          coverUrl="https://cdn.example/thumb.jpg"
        />
        <NativeStickyTabs
          items={[
            { key: 'posts', label: 'Pensées' },
            { key: 'articles', label: 'Articles', badge: 3 },
          ]}
          value="posts"
          onChange={() => {}}
        />
        <NativeSheet
          visible
          title="Options"
          onClose={() => {}}
          showCancel
          groups={[
            {
              items: [
                {
                  key: 'delete',
                  label: 'Supprimer',
                  icon: Trash2,
                  destructive: true,
                  onPress: () => {},
                },
              ],
            },
          ]}
        />
        <NativeSearchPill
          value="qoe"
          onChangeText={() => {}}
          placeholder="Rechercher"
          focused
          onCancel={() => {}}
        />
        <NativeTimestamp timestamp={twoHoursAgo} now={now} dot locale="fr" />
      </NativeUIProvider>
    );

    expect(html).toContain('Articles');
    expect(html).toContain('1,2\u202Fk');
    expect(html).toContain('data-lucide="MessageCircle"');
    expect(html).toContain('data-lucide="Repeat2"');
    expect(html).toContain('data-lucide="Heart"');
    expect(html).toContain('data-fill="#ff5a45"');
    expect(html).toContain('data-lucide="Bookmark"');
    expect(html).toContain('data-fill="#fbbf24"');
    expect(html).toContain('data-lucide="Share"');
    expect(html).toContain('data-lucide="Crown"');
    expect(html).toContain('data-lucide="Search"');
    expect(html).toContain('data-lucide="Trash2"');
    expect(html).toContain('2h');
  });

  it('garde @qoe/ui/native libre de hex bruts, SymbolView, @expo/vector-icons, liquid-glassmorphism et fr-FR', () => {
    const dir = resolve(__dirname, '..');
    const files = readdirSync(dir).filter(
      (f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && f !== 'index.ts'
    );

    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(join(dir, file), 'utf8');
      // Retire les commentaires pour ne contrôler que le code exécuté.
      const code = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (/#[0-9a-fA-F]{3,8}\b/.test(code)) offenders.push(`${file}: raw hex`);
      if (/expo-symbols|SymbolView/.test(code)) offenders.push(`${file}: SymbolView`);
      if (/@expo\/vector-icons/.test(code)) offenders.push(`${file}: @expo/vector-icons`);
      if (/react-native-liquid-glassmorphism/.test(code)) {
        offenders.push(`${file}: react-native-liquid-glassmorphism`);
      }
      if (/['"]fr-FR['"]/.test(code)) offenders.push(`${file}: hardcoded fr-FR`);
    }

    expect(offenders).toEqual([]);
  });
});
