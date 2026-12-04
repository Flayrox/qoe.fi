export interface ArticleWithCategory {
  id: string;
  title: string;
  slug: string;
  content: string;
  published: boolean;
  hasUnpublishedChanges?: boolean;
  status?: string;
  /** Date de publication automatique (IS0 8601) quand `status = 'SCHEDULED'`. */
  scheduledAt?: Date | string | null;
  isPremium: boolean;
  readingTime: number;
  categoryId: string | null;
  /** Auteur réel de l'article (le cross-post personnel ne lui appartient qu'à lui). */
  authorId?: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  category: {
    id: string;
    name: string;
    slug: string;
  } | null;
  _count?: {
    bookmarks: number;
    highlights: number;
    letters: number;
  };
  views?: number;
  viewsUnique?: number;
  commentsCount?: number;
  likesCount?: number;
  repostsCount?: number;
  allowPublicAnnotations?: boolean;
  allowComments?: boolean;
  allowDownload?: boolean;
  showOnPersonalProfile?: boolean;
  canEdit?: boolean;
  /** Article épinglé à la une du studio (renvoyé par l'API Go). */
  isPinned?: boolean;
  isAuthorSovereignCopy?: boolean;
  originArticleId?: string | null;
  sovereignCopyId?: string | null;
  originPublisher?: {
    id: string;
    name: string;
    slug: string;
    type?: string;
  } | null;
  publisherId?: string;
  publisher?: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
    type?: 'PERSONAL' | 'MEDIA' | string;
  } | null;
}

export interface CategoryWithCount {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  isDefault?: boolean;
  _count: {
    articles: number;
  };
}

export type SortField =
  'updatedAt' | 'createdAt' | 'title' | 'readingTime' | 'likes' | 'reposts' | 'engagement';
export type SortDirection = 'desc' | 'asc';
export type AccessFilter = 'all' | 'free' | 'premium';
export type StatusFilter = 'all' | 'published' | 'scheduled' | 'draft' | 'review';
export type Density = 'comfortable' | 'compact';

export interface ListColumnPrefs {
  category: boolean;
  status: boolean;
  premium: boolean;
  updatedAt: boolean;
  views: boolean;
  comments: boolean;
}

export interface SavedListView {
  sortField: SortField;
  sortDirection: SortDirection;
  selectedCategory: string;
  accessFilter: AccessFilter;
  statusFilter: StatusFilter;
  density: Density;
  columns: ListColumnPrefs;
}
