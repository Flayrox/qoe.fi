import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ImageEditorPreset } from '@qoe/ui/ui/ImageEditorDialog';
import type { QuotedArticleData } from '@qoe/ui/social';
import type { ThoughtData } from '@/components/social/ThoughtCard';
import type { FeedArticleDTO } from '@/lib/feed-types';

export interface ComposerImage {
  id: string;
  url: string;
  file?: File;
  isUploading?: boolean;
  altText?: string;
}

export type DbUser = {
  id?: string;
  name?: string | null;
  email?: string;
  walletBalanceCents?: number;
  onboardingText?: string | null;
  role?: string;
  logoUrl?: string | null;
  username?: string | null;
  isCertified?: boolean;
  /** Nature du compte : un média garde un carré à coins arrondis. */
  type?: 'PERSONAL' | 'MEDIA' | string | null;
};

export interface ComposedPostAuthor {
  id?: string;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  isCertified?: boolean;
}

export interface ComposedPost extends FeedArticleDTO {
  repost?: {
    id?: string;
    content?: string | null;
    createdAt?: Date | string;
    author?: ComposedPostAuthor | null;
  } | null;
  parent?: {
    id?: string;
    content?: string | null;
    createdAt?: Date | string;
    author?: ComposedPostAuthor | null;
  } | null;
  quotedExcerpt?: string | null;
  articleQuote?: unknown;
}

export interface ThoughtDraft {
  id: string;
  content?: string | null;
  imageUrl?: string | null;
  visibility?: string;
  scheduledAt?: Date | string | null;
  triggerWarning?: string | null;
  updatedAt?: Date | string;
}

export interface CreatedPostAuthor {
  id?: string;
  name?: string | null;
  username?: string | null;
  subdomain?: string | null;
  customDomain?: string | null;
  logoUrl?: string | null;
  heroText?: string | null;
  isCertified?: boolean;
}

export interface CreatedPostRecord {
  id: string;
  content: string;
  imageUrl?: string | null;
  createdAt?: Date | string;
  author?: CreatedPostAuthor | null;
  repost?: CreatedPostRecord | null;
  parent?: CreatedPostRecord | null;
  tags?: string[] | null;
  quotedExcerpt?: string | null;
  quotedArticle?: QuotedArticleData | null;
}

export interface MentionSuggestion {
  id: string;
  name?: string | null;
  _type: 'profile' | 'tag' | 'emoji';
  username?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  isCertified?: boolean;
  value?: string;
  char?: string;
}

export interface ThreadNode {
  id: string;
  text: string;
  images: ComposerImage[];
  isTriggerWarning: boolean;
  triggerWarning: string;
  showPollEditor: boolean;
  pollOptions: string[];
  pollDurationHours: number;
}

export interface PendingImageImport {
  files: File[];
  index: number;
  results: File[];
  replaceId?: string;
  src: string;
}

export interface ThoughtComposerProps {
  dbUser: DbUser | null;
  tagsList: string[];
  quotedThought?: ThoughtData | null;
  replyToThought?: ThoughtData | null;
  quotedArticle?: QuotedArticleData | null;
  quotedExcerpt?: string | null;
  parentId?: string | null;
  initialText?: string;
  placeholder?: string;
  onPostCreated?: (post: ComposedPost) => void;
  onLoginRequired?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const generateComposerUuid = (): string => {
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const createEmptyThreadNode = (initialText = ''): ThreadNode => ({
  id: generateComposerUuid(),
  text: initialText,
  images: [],
  isTriggerWarning: false,
  triggerWarning: '',
  showPollEditor: false,
  pollOptions: ['', ''],
  pollDurationHours: 24,
});

/**
 * Un preset résout ses libellés à l'accès, pendant le rendu : un `t` au
 * niveau module serait figé à l'import et ne suivrait pas la langue.
 */
function createImagePreset(
  id: string,
  label: MessageDescriptor,
  aspect: number,
  width: number,
  height: number,
  hint: MessageDescriptor
): ImageEditorPreset {
  return {
    id,
    aspect,
    width,
    height,
    shape: 'rect',
    get label() {
      return i18n._(label);
    },
    get hint() {
      return i18n._(hint);
    },
  };
}

export const THOUGHT_IMAGE_PRESETS: ImageEditorPreset[] = [
  createImagePreset('thought-4-3', msg`Paysage`, 4 / 3, 1600, 1200, msg`Format de la grille`),
  createImagePreset('thought-1-1', msg`Carré`, 1, 1600, 1600, msg`Format compact`),
  createImagePreset('thought-16-9', msg`Large`, 16 / 9, 1600, 900, msg`Format panoramique`),
];
