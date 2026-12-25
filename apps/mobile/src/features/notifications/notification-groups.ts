// =====================================================================
// 🗂️ notification-groups.ts — Helpers purs du centre d'activité
// =====================================================================
// - Groupement temporel calendaire (`Aujourd'hui`, `Hier`, `7 derniers jours`,
//   `Plus tôt`), robuste aux dates invalides et aux changements de minuit.
// - Grammaire singulier / pluriel FR & EN (`"Jean a aimé"` vs
//   `"Jean et 2 autres ont aimé"`).
// - Résolution typée de la cible de navigation (inclut `FOLLOW` →
//   `/user/[username]` et `MEDIA_INVITE` → `/studio/media-admin`).
// =====================================================================

import type { AppNotification } from '@qoe/sdk/mobile';

export type NotificationGroupKey = 'today' | 'yesterday' | 'last_7_days' | 'earlier';

export interface NotificationSection {
  key: NotificationGroupKey;
  titleKey: string;
  defaultTitle: string;
  items: AppNotification[];
}

export type NotificationListItem =
  | {
      kind: 'header';
      id: string;
      key: NotificationGroupKey;
      titleKey: string;
      defaultTitle: string;
    }
  | {
      kind: 'item';
      id: string;
      notification: AppNotification;
    };

const SECTION_META: readonly {
  key: NotificationGroupKey;
  titleKey: string;
  defaultTitle: string;
}[] = [
  { key: 'today', titleKey: 'notif.group_today', defaultTitle: 'Aujourd’hui' },
  { key: 'yesterday', titleKey: 'notif.group_yesterday', defaultTitle: 'Hier' },
  { key: 'last_7_days', titleKey: 'notif.group_last_7_days', defaultTitle: '7 derniers jours' },
  { key: 'earlier', titleKey: 'notif.group_earlier', defaultTitle: 'Plus tôt' },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function toTimestamp(iso: string | Date): number | null {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.getTime();
}

/**
 * Détermine la tranche temporelle calendaire (fuseau local) d'une notification.
 * Une date illisible retombe dans `'earlier'`.
 */
export function classifyNotificationDate(
  iso: string | Date,
  now: number | Date = Date.now()
): NotificationGroupKey {
  const ts = toTimestamp(iso);
  if (ts === null) return 'earlier';

  const nowDate = typeof now === 'number' ? new Date(now) : now;
  const todayStart = startOfLocalDay(nowDate);
  const itemDayStart = startOfLocalDay(new Date(ts));
  const daysAgo = Math.round((todayStart - itemDayStart) / DAY_MS);

  if (daysAgo <= 0) return 'today';
  if (daysAgo === 1) return 'yesterday';
  if (daysAgo < 7) return 'last_7_days';
  return 'earlier';
}

/**
 * Regroupe les notifications par tranche temporelle en préservant l'ordre
 * d'entrée dans chaque section et en omettant les sections vides.
 */
export function groupNotificationsByDate(
  notifications: readonly AppNotification[],
  now: number | Date = Date.now()
): NotificationSection[] {
  const buckets = new Map<NotificationGroupKey, AppNotification[]>([
    ['today', []],
    ['yesterday', []],
    ['last_7_days', []],
    ['earlier', []],
  ]);

  for (const item of notifications) {
    const key = classifyNotificationDate(item.createdAt, now);
    buckets.get(key)!.push(item);
  }

  const sections: NotificationSection[] = [];
  for (const meta of SECTION_META) {
    const items = buckets.get(meta.key);
    if (items && items.length > 0) {
      sections.push({
        key: meta.key,
        titleKey: meta.titleKey,
        defaultTitle: meta.defaultTitle,
        items,
      });
    }
  }
  return sections;
}

/**
 * Aplatit les sections en une liste homogène pour `FlashList`
 * (séparant les en-têtes temporels des lignes de notification).
 */
export function flattenNotificationSections(
  sections: readonly NotificationSection[]
): NotificationListItem[] {
  const out: NotificationListItem[] = [];
  for (const section of sections) {
    out.push({
      kind: 'header',
      id: `section:${section.key}`,
      key: section.key,
      titleKey: section.titleKey,
      defaultTitle: section.defaultTitle,
    });
    for (const notification of section.items) {
      out.push({
        kind: 'item',
        id: notification.id,
        notification,
      });
    }
  }
  return out;
}

export interface NotificationCopy {
  /** Sujet affiché en gras (ex. `"Jean"`, `"Jean et Marie"`, `"Jean et 2 autres"`). */
  actors: string;
  /** Verbe + complément accordé (ex. `"a aimé votre pensée"`). */
  action: string;
  /** Phrase complète pour l'accessibilité et le repli texte. */
  full: string;
  /** Indique si la tournure est plurielle. */
  isPlural: boolean;
}

function displaySenderName(
  sender: { name?: string | null; username?: string | null } | undefined,
  fallback: string
): string {
  const cleanName = sender?.name?.trim();
  if (cleanName) return cleanName;
  const cleanHandle = sender?.username?.trim();
  if (cleanHandle) return `@${cleanHandle.replace(/^@/, '')}`;
  return fallback;
}

function isEnglish(locale: string | undefined): boolean {
  return Boolean(locale && /^en(?:[-_]|$)/i.test(locale.trim()));
}

/**
 * Formate le texte riche d'une notification avec accord singulier / pluriel :
 * - 1 acteur : `"Jean a aimé votre pensée"`
 * - 2 acteurs nommés : `"Jean et Marie ont aimé votre pensée"`
 * - 1 acteur nommé + `totalCount === 2` : `"Jean et 1 autre ont aimé votre pensée"`
 * - 3+ acteurs : `"Jean et 2 autres ont aimé votre pensée"`
 */
export function formatNotificationCopy(
  notification: Pick<AppNotification, 'senders' | 'totalCount' | 'articleId' | 'thoughtId'> & {
    type: string;
  },
  options: { locale?: string } = {}
): NotificationCopy {
  const en = isEnglish(options.locale);
  const senders = notification.senders ?? [];
  const total = Math.max(senders.length, notification.totalCount ?? 0, senders.length > 0 ? 1 : 0);
  const isPlural = total >= 2;
  const fallbackActor = en ? 'Someone' : 'Quelqu’un';

  let actors = fallbackActor;
  if (senders.length >= 1) {
    const first = displaySenderName(senders[0], fallbackActor);
    if (total <= 1) {
      actors = first;
    } else if (total === 2 && senders.length >= 2) {
      const second = displaySenderName(senders[1], fallbackActor);
      actors = en ? `${first} and ${second}` : `${first} et ${second}`;
    } else {
      const others = total - 1;
      if (en) {
        actors = others === 1 ? `${first} and 1 other` : `${first} and ${others} others`;
      } else {
        actors = others === 1 ? `${first} et 1 autre` : `${first} et ${others} autres`;
      }
    }
  }

  const isArticleTarget = Boolean(notification.articleId) && !notification.thoughtId;
  let action = '';

  if (en) {
    switch (notification.type) {
      case 'LIKE':
        action = isArticleTarget ? 'liked your article' : 'liked your thought';
        break;
      case 'REPLY':
        action = 'replied to your thought';
        break;
      case 'MENTION':
        action = 'mentioned you';
        break;
      case 'REPOST':
        action = 'reposted your thought';
        break;
      case 'FOLLOW':
        action = 'started following you';
        break;
      case 'COMMENT':
        action = 'commented on your article';
        break;
      case 'MEDIA_INVITE':
        action = isPlural
          ? 'invited you to join their publication'
          : 'invited you to join their publication';
        break;
      case 'MEDIA_MEMBER_JOINED':
        action = 'joined your publication';
        break;
      case 'MEDIA_ARTICLE_SUBMITTED':
        action = 'submitted an article for review';
        break;
      case 'MEDIA_ARTICLE_APPROVED':
        action = 'approved your article';
        break;
      case 'MEDIA_ARTICLE_REJECTED':
        action = 'requested changes on your article';
        break;
      case 'MEDIA_ARTICLE_PUBLISHED':
        action = 'published your article';
        break;
      default:
        action = 'interacted with your content';
        break;
    }
  } else {
    switch (notification.type) {
      case 'LIKE':
        if (isArticleTarget) {
          action = isPlural ? 'ont aimé votre article' : 'a aimé votre article';
        } else {
          action = isPlural ? 'ont aimé votre pensée' : 'a aimé votre pensée';
        }
        break;
      case 'REPLY':
        action = isPlural ? 'ont répondu à votre pensée' : 'a répondu à votre pensée';
        break;
      case 'MENTION':
        action = isPlural ? 'vous ont mentionné' : 'vous a mentionné';
        break;
      case 'REPOST':
        action = isPlural ? 'ont repartagé votre pensée' : 'a repartagé votre pensée';
        break;
      case 'FOLLOW':
        action = isPlural ? 'vous suivent' : 'vous suit';
        break;
      case 'COMMENT':
        action = isPlural ? 'ont commenté votre article' : 'a commenté votre article';
        break;
      case 'MEDIA_INVITE':
        action = isPlural
          ? 'vous invitent à rejoindre leur publication'
          : 'vous invite à rejoindre sa publication';
        break;
      case 'MEDIA_MEMBER_JOINED':
        action = isPlural ? 'ont rejoint votre publication' : 'a rejoint votre publication';
        break;
      case 'MEDIA_ARTICLE_SUBMITTED':
        action = isPlural
          ? 'ont soumis un article à validation'
          : 'a soumis un article à validation';
        break;
      case 'MEDIA_ARTICLE_APPROVED':
        action = isPlural ? 'ont approuvé votre article' : 'a approuvé votre article';
        break;
      case 'MEDIA_ARTICLE_REJECTED':
        action = isPlural
          ? 'ont demandé des modifications sur votre article'
          : 'a demandé des modifications sur votre article';
        break;
      case 'MEDIA_ARTICLE_PUBLISHED':
        action = isPlural ? 'ont publié votre article' : 'a publié votre article';
        break;
      default:
        action = isPlural ? 'ont interagi avec votre contenu' : 'a interagi avec votre contenu';
        break;
    }
  }

  return {
    actors,
    action,
    full: `${actors} ${action}`,
    isPlural,
  };
}

export type NotificationNavigationTarget =
  | { pathname: '/thought/[id]'; params: { id: string } }
  | { pathname: '/article/[slug]'; params: { slug: string; publisherId: string } }
  | { pathname: '/user/[username]'; params: { username: string } }
  | { pathname: '/studio/media-admin' };

/**
 * Résout la destination de navigation d'une notification.
 * Corrige les taps auparavant sans effet sur `FOLLOW` et `MEDIA_INVITE`.
 */
export function resolveNotificationTarget(
  notification: Pick<AppNotification, 'thoughtId' | 'article' | 'publisher' | 'senders'> & {
    type: string;
  }
): NotificationNavigationTarget | null {
  const firstUsername = notification.senders?.[0]?.username?.trim().replace(/^@/, '');

  if (notification.type === 'FOLLOW') {
    return firstUsername
      ? { pathname: '/user/[username]', params: { username: firstUsername } }
      : null;
  }

  if (notification.type === 'MEDIA_INVITE') {
    return { pathname: '/studio/media-admin' };
  }

  if (notification.thoughtId) {
    return { pathname: '/thought/[id]', params: { id: notification.thoughtId } };
  }

  if (notification.article?.slug && notification.publisher?.id) {
    return {
      pathname: '/article/[slug]',
      params: { slug: notification.article.slug, publisherId: notification.publisher.id },
    };
  }

  if (notification.type === 'MEDIA_MEMBER_JOINED') {
    return { pathname: '/studio/media-admin' };
  }

  if (firstUsername) {
    return { pathname: '/user/[username]', params: { username: firstUsername } };
  }

  return null;
}

/**
 * Extrait une URL de miniature optionnelle si la charge serveur en fournit
 * une (compatibilité ascendante avec les futurs enrichissements média).
 */
export function resolveNotificationThumbnailUrl(notification: AppNotification): string | null {
  const articleRecord = notification.article as Record<string, unknown> | null | undefined;
  const thoughtRecord = notification.thought as Record<string, unknown> | null | undefined;
  const candidates = [
    articleRecord?.coverImageUrl,
    articleRecord?.coverUrl,
    articleRecord?.imageUrl,
    thoughtRecord?.imageUrl,
    thoughtRecord?.mediaUrl,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return null;
}
