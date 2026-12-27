import { describe, expect, it, vi } from 'vitest';

import {
  countHighlightsByLayer,
  filterHighlightsByLayer,
  isAuthorExplanation,
  isValidAnnotationLayer,
  type LayerHighlightLike,
} from './annotation-layers';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('annotation-layers', () => {
  const sample: (LayerHighlightLike & { id: string })[] = [
    { id: 'official', isOfficial: true, isPublic: true, readerId: 'author-1', note: 'Contexte' },
    {
      id: 'author-pub',
      isOfficial: false,
      isPublic: true,
      readerId: 'author-1',
      note: 'Précision',
    },
    { id: 'author-bare', isOfficial: false, isPublic: true, readerId: 'author-1', note: null },
    { id: 'mine-priv', isOfficial: false, isPublic: false, readerId: 'me', note: 'À creuser' },
    { id: 'mine-pend', isOfficial: false, isPublic: false, pending: true, note: null },
    { id: 'other-pub', isOfficial: false, isPublic: true, readerId: 'reader-2', note: 'Bravo' },
    { id: 'other-priv', isOfficial: false, isPublic: false, readerId: 'reader-2', note: 'Secret' },
  ];

  it('validates layer identifiers', () => {
    expect(isValidAnnotationLayer('all')).toBe(true);
    expect(isValidAnnotationLayer('author')).toBe(true);
    expect(isValidAnnotationLayer('mine')).toBe(true);
    expect(isValidAnnotationLayer('public')).toBe(true);
    expect(isValidAnnotationLayer('off')).toBe(true);
    expect(isValidAnnotationLayer('bogus')).toBe(false);
  });

  it('identifies author explanations accurately', () => {
    expect(isAuthorExplanation(sample[0], 'author-1')).toBe(true);
    expect(isAuthorExplanation(sample[1], 'author-1')).toBe(true);
    expect(isAuthorExplanation(sample[2], 'author-1')).toBe(false);
    expect(isAuthorExplanation(sample[5], 'author-1')).toBe(false);
  });

  it('filters highlights by layer', () => {
    expect(filterHighlightsByLayer(sample, 'off', 'me', 'author-1')).toEqual([]);
    expect(filterHighlightsByLayer(sample, 'author', 'me', 'author-1').map((h) => h.id)).toEqual([
      'official',
      'author-pub',
    ]);
    expect(filterHighlightsByLayer(sample, 'mine', 'me', 'author-1').map((h) => h.id)).toEqual([
      'mine-priv',
      'mine-pend',
    ]);
    expect(filterHighlightsByLayer(sample, 'public', 'me', 'author-1').map((h) => h.id)).toEqual([
      'author-bare',
      'other-pub',
    ]);
    expect(filterHighlightsByLayer(sample, 'all', 'me', 'author-1').map((h) => h.id)).toEqual([
      'official',
      'author-pub',
      'author-bare',
      'mine-priv',
      'mine-pend',
      'other-pub',
    ]);
  });

  it('counts highlights per layer excluding invisible private notes from others', () => {
    expect(countHighlightsByLayer(sample, 'me', 'author-1')).toEqual({
      all: 6,
      author: 2,
      mine: 2,
      public: 2,
    });
  });
});
