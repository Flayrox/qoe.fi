'use client';

import Link from 'next/link';
import {
  Heart,
  Repeat,
  MessageCircle,
  AtSign,
  UserPlus,
  UserCheck,
  Sparkles,
  Newspaper,
  Clock,
  UsersRound,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { cn } from '@qoe/utils';
import { t } from '@lingui/core/macro';
import { SafeAvatar } from '../SafeAvatar';
import { ProfileHoverCard } from '../social/ProfileHoverCard';
import { UserIdentity } from '../ui/UserIdentity';

export type GroupedNotificationLike = {
  id: string;
  notificationIds?: string[];
  type:
    | 'LIKE'
    | 'REPOST'
    | 'REPLY'
    | 'COMMENT'
    | 'MENTION'
    | 'FOLLOW'
    | 'MEDIA_INVITE'
    | 'MEDIA_MEMBER_JOINED'
    | 'MEDIA_ARTICLE_PUBLISHED'
    | 'MEDIA_ARTICLE_SUBMITTED'
    | 'MEDIA_ARTICLE_APPROVED'
    | 'MEDIA_ARTICLE_REJECTED'
    | 'ARTICLE_CONTRIBUTOR_INVITED'
    | 'ARTICLE_CONTRIBUTOR_ACCEPTED'
    | 'ARTICLE_CONTRIBUTOR_DECLINED'
    | 'ARTICLE_CONTRIBUTOR_REMOVED';
  isRead: boolean;
  createdAt: string | Date;
  thoughtId?: string | null;
  articleId?: string | null;
  commentId?: string | null;
  metadata?: Record<string, unknown> | null;
  /** Lien serveur prêt à suivre (avec ?ws=<mediaId> si la cible est un média). */
  url?: string | null;
  thought?: { id: string; content: string; createdAt: string | Date } | null;
  article?: { id: string; title: string; slug: string } | null;
  publisher?: { id: string; name: string | null; slug?: string | null } | null;
  senders: Array<{
    id: string;
    name: string | null;
    username: string | null;
    logoUrl: string | null;
    isCertified: boolean;
    /** Nature publique du compte (PERSONAL | MEDIA) — décide de la forme. */
    type?: 'PERSONAL' | 'MEDIA' | string | null;
  }>;
  totalCount: number;
};

interface NotificationItemProps {
  notification: GroupedNotificationLike;
  /** Marque le groupe complet comme lu (pas seulement sa première ligne). */
  onMarkRead?: (ids: string[]) => void;
  /** Accepte/refuse la demande d'abonnement portée par la notification. */
  onFollowRequestDecision?: (
    requestId: string,
    decision: 'accept' | 'reject'
  ) => void | Promise<void>;
}

export function NotificationItem({
  notification,
  onMarkRead,
  onFollowRequestDecision,
}: NotificationItemProps) {
  const { type, senders, totalCount, thought, article, isRead, createdAt } = notification;
  const notificationIds = notification.notificationIds?.length
    ? notification.notificationIds
    : [notification.id];

  const firstSender = senders[0];
  const otherSendersCount = totalCount - 1;
  const followRequestId =
    type === 'FOLLOW' && notification.metadata?.kind === 'FOLLOW_REQUEST'
      ? typeof notification.metadata.requestId === 'string'
        ? notification.metadata.requestId
        : null
      : null;

  let Icon = Heart;
  let iconColorClass = 'text-destructive-text bg-destructive/10';
  let actionText = '';

  switch (type) {
    case 'LIKE':
      Icon = Heart;
      iconColorClass = 'text-destructive-text bg-destructive/10';
      actionText = article
        ? otherSendersCount > 0
          ? t`ont aimé votre article`
          : t`a aimé votre article`
        : otherSendersCount > 0
          ? t`ont aimé votre pensée`
          : t`a aimé votre pensée`;
      break;
    case 'REPOST':
      Icon = Repeat;
      iconColorClass = 'text-success-text bg-success/10';
      actionText = article
        ? otherSendersCount > 0
          ? t`ont repartagé votre article`
          : t`a repartagé votre article`
        : otherSendersCount > 0
          ? t`ont repartagé votre pensée`
          : t`a repartagé votre pensée`;
      break;
    case 'REPLY':
      Icon = MessageCircle;
      iconColorClass = 'text-primary bg-primary/10';
      actionText =
        otherSendersCount > 0 ? t`ont répondu à votre pensée` : t`a répondu à votre pensée`;
      break;
    case 'COMMENT':
      Icon = MessageCircle;
      iconColorClass = 'text-primary bg-primary/10';
      actionText = article
        ? otherSendersCount > 0
          ? t`ont commenté votre article`
          : t`a commenté votre article`
        : otherSendersCount > 0
          ? t`ont commenté votre écrit`
          : t`a commenté votre écrit`;
      break;
    case 'MENTION':
      Icon = AtSign;
      iconColorClass = 'text-highlight bg-highlight/10';
      actionText = otherSendersCount > 0 ? t`vous ont mentionné` : t`vous a mentionné`;
      break;
    case 'FOLLOW':
      if (notification.metadata?.kind === 'FOLLOW_ACCEPTED') {
        Icon = UserCheck;
        iconColorClass = 'text-primary bg-primary/10';
        actionText = t`a accepté votre demande d'abonnement`;
      } else {
        Icon = UserPlus;
        iconColorClass = 'text-primary bg-primary/10';
        actionText =
          otherSendersCount > 0
            ? t`se sont abonnés à votre profil`
            : t`s'est abonné à votre profil`;
      }
      break;
    case 'MEDIA_INVITE':
      Icon = UserPlus;
      iconColorClass = 'text-highlight bg-highlight/10';
      actionText = notification.publisher?.name
        ? otherSendersCount > 0
          ? t`vous ont invité à rejoindre le Média`
          : t`vous a invité à rejoindre le Média`
        : otherSendersCount > 0
          ? t`vous ont invité à rejoindre un Média`
          : t`vous a invité à rejoindre un Média`;
      break;
    case 'MEDIA_MEMBER_JOINED':
      Icon = UserPlus;
      iconColorClass = 'text-success-text bg-success/10';
      actionText = notification.publisher?.name
        ? otherSendersCount > 0
          ? t`ont rejoint le Média`
          : t`a rejoint le Média`
        : otherSendersCount > 0
          ? t`ont rejoint un Média`
          : t`a rejoint un Média`;
      break;
    case 'MEDIA_ARTICLE_PUBLISHED':
      Icon = Newspaper;
      iconColorClass = 'text-primary bg-primary/10';
      actionText = notification.publisher?.name
        ? t`a publié « ${notification.article?.title ?? t`un nouvel article`} » dans le Média`
        : t`a publié dans le Média`;
      break;
    case 'MEDIA_ARTICLE_SUBMITTED':
      Icon = Clock;
      iconColorClass = 'text-highlight bg-highlight/10';
      actionText = notification.publisher?.name
        ? t`a soumis un article pour revue dans le Média`
        : t`a soumis un article pour revue`;
      break;
    case 'MEDIA_ARTICLE_APPROVED':
      Icon = CheckCircle2;
      iconColorClass = 'text-success-text bg-success/10';
      actionText = notification.article?.title
        ? t`a approuvé votre article « ${notification.article.title} » et l'a publié`
        : t`a approuvé votre article`;
      break;
    case 'MEDIA_ARTICLE_REJECTED':
      Icon = XCircle;
      iconColorClass = 'text-destructive-text bg-destructive/10';
      actionText = notification.article?.title
        ? t`a demandé des retouches sur « ${notification.article.title} »`
        : t`a demandé des retouches sur votre article`;
      break;
    case 'ARTICLE_CONTRIBUTOR_INVITED':
      Icon = UsersRound;
      iconColorClass = 'text-primary bg-primary/10';
      actionText = t`vous invite à apparaître comme contributeur de cet article`;
      break;
    case 'ARTICLE_CONTRIBUTOR_ACCEPTED':
      Icon = UsersRound;
      iconColorClass = 'text-success-text bg-success/10';
      actionText =
        otherSendersCount > 0
          ? t`ont accepté votre invitation de contribution`
          : t`a accepté votre invitation de contribution`;
      break;
    case 'ARTICLE_CONTRIBUTOR_DECLINED':
      Icon = UsersRound;
      iconColorClass = 'text-destructive-text bg-destructive/10';
      actionText =
        otherSendersCount > 0
          ? t`ont refusé votre invitation de contribution`
          : t`a refusé votre invitation de contribution`;
      break;
    case 'ARTICLE_CONTRIBUTOR_REMOVED':
      Icon = UsersRound;
      iconColorClass = 'text-muted-foreground bg-muted';
      actionText =
        otherSendersCount > 0
          ? t`ont retiré votre attribution de cet article`
          : t`a retiré votre attribution de cet article`;
      break;
  }

  if (notification.metadata?.kind === 'FEATURE_LAUNCH') {
    Icon = Sparkles;
    iconColorClass = 'text-highlight bg-highlight/10';
    actionText = t`est désormais disponible !`;
  }

  // Temps relatif
  const dateObj = new Date(createdAt);
  const now = new Date();
  const diffInMinutes = Math.floor((now.getTime() - dateObj.getTime()) / 60000);
  let timeAgo = t`à l'instant`;
  if (diffInMinutes >= 60 * 24) {
    timeAgo = t`${Math.floor(diffInMinutes / (60 * 24))}j`;
  } else if (diffInMinutes >= 60) {
    timeAgo = t`${Math.floor(diffInMinutes / 60)}h`;
  } else if (diffInMinutes > 0) {
    timeAgo = t`${diffInMinutes}m`;
  }

  // Une demande d'abonnement n'est pas un follow accepté : elle a ses propres
  // actions et ne doit pas être rendue comme un simple lien de profil.
  if (followRequestId) {
    const profileLink = firstSender?.username
      ? `/${encodeURIComponent(firstSender.username.replace(/^@/, ''))}`
      : '#';
    return (
      <div className={cn('block p-4 border-b border-border', !isRead && 'bg-primary/[0.04]')}>
        <div className="flex items-start gap-3">
          {!isRead && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />}

          <div className={cn('p-2 rounded-full shrink-0', iconColorClass)}>
            <UserPlus className="size-4" strokeWidth={1.5} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-2 overflow-hidden">
              {senders.slice(0, 5).map((sender, idx) => (
                <ProfileHoverCard
                  key={sender.id || idx}
                  user={{
                    id: sender.id,
                    name: sender.name,
                    username: sender.username,
                    logoUrl: sender.logoUrl,
                    isCertified: sender.isCertified,
                    type: sender.type,
                  }}
                >
                  <SafeAvatar
                    id={sender.id}
                    src={sender.logoUrl}
                    name={sender.name}
                    username={sender.username}
                    type={sender.type}
                    size={32}
                    className="border-2 border-background shrink-0"
                  />
                </ProfileHoverCard>
              ))}
            </div>

            <div className="text-sm text-foreground">
              {/* Une seule identité, y compris ici : le nom porte la
                  certification comme partout ailleurs. La pastille « Média »
                  est désactivée : dans une phrase, elle coupait la lecture et
                  poussait le texte à la ligne — le carré de l'avatar dit déjà
                  la nature du compte. */}
              <UserIdentity
                user={firstSender}
                size="xs"
                avatar="none"
                handle="hidden"
                interactive={firstSender?.username ? 'link' : 'none'}
                href={firstSender?.username ? profileLink : undefined}
                fallbackName={t`Un utilisateur`}
                mediaTag={false}
                onClick={() => {
                  if (!isRead) onMarkRead?.(notificationIds);
                }}
              />{' '}
              <span className="text-muted-foreground">
                {t`vous a envoyé une demande d'abonnement`}
              </span>
              <span className="text-xs text-muted-foreground ml-2">· {timeAgo}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {t`Acceptez pour voir ses contenus réservés à ses abonnés.`}
            </p>

            {onFollowRequestDecision && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!isRead) onMarkRead?.(notificationIds);
                    void onFollowRequestDecision(followRequestId, 'accept');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" strokeWidth={1.5} />
                  {t`Accepter`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isRead) onMarkRead?.(notificationIds);
                    void onFollowRequestDecision(followRequestId, 'reject');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  <XCircle className="size-3.5" strokeWidth={1.5} />
                  {t`Refuser`}
                </button>
              </div>
            )}

            <Link
              href="/settings"
              onClick={() => {
                if (!isRead) onMarkRead?.(notificationIds);
              }}
              className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
            >
              {t`Voir les demandes`}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const targetLink =
    notification.url ||
    (type === 'MEDIA_ARTICLE_REJECTED'
      ? notification.articleId
        ? `/articles/${notification.articleId}`
        : '/articles'
      : type === 'ARTICLE_CONTRIBUTOR_INVITED'
        ? '/advanced'
        : type === 'MEDIA_INVITE'
          ? '/media'
          : type === 'FOLLOW' && notification.publisher?.slug
            ? `/${notification.publisher.slug}`
            : notification.thoughtId
              ? firstSender?.username
                ? `/${encodeURIComponent(firstSender.username.replace(/^@/, ''))}/thought/${encodeURIComponent(notification.thoughtId)}`
                : `/thought/${notification.thoughtId}`
              : // La forme d'URL d'un article est décidée par le serveur
                // (`deeplink.Notification`, testé côté Go) et arrive dans
                // `notification.url`. Fabriquer ici un `/article/{slug}`
                // dupliquait cette règle — et pointait vers une route que le
                // core ne sert plus : on retombe sur la publication, jamais
                // sur un chemin inventé.
                notification.publisher
                ? `/${notification.publisher.slug || notification.publisher.id}`
                : firstSender?.username
                  ? // F134 — le core sert `/{pseudo}` : `/@pseudo` n'existe pas.
                    `/${encodeURIComponent(firstSender.username.replace(/^@/, ''))}`
                  : '#');

  return (
    <Link
      href={targetLink}
      onClick={() => {
        if (!isRead && onMarkRead) onMarkRead(notificationIds);
      }}
      className={cn(
        'block p-4 border-b border-border transition-colors hover:bg-muted/40',
        !isRead && 'bg-primary/[0.04]'
      )}
    >
      <div className="flex items-start gap-3">
        {/* Point non-lu discret */}
        {!isRead && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />}

        {/* Badge d'action */}
        <div className={cn('p-2 rounded-full shrink-0', iconColorClass)}>
          <Icon className="size-4" strokeWidth={1.5} />
        </div>

        <div className="flex-1 min-w-0">
          {/* Avatar stack */}
          <div className="flex items-center gap-1.5 mb-2 overflow-hidden">
            {senders.slice(0, 5).map((sender, idx) => (
              // La carte de survol est posée sur l'avatar, pas sur la ligne :
              // la ligne entière reste un lien de notification. À la souris,
              // ProfileHoverCard laisse le clic à l'ancre parente
              // (`closest('a[href]')`) ; au doigt, le premier tap ouvre la
              // carte sans suivre la ligne.
              <ProfileHoverCard
                key={sender.id || idx}
                user={{
                  id: sender.id,
                  name: sender.name,
                  username: sender.username,
                  logoUrl: sender.logoUrl,
                  isCertified: sender.isCertified,
                  type: sender.type,
                }}
              >
                <SafeAvatar
                  id={sender.id}
                  src={sender.logoUrl}
                  name={sender.name}
                  username={sender.username}
                  type={sender.type}
                  size={32}
                  className="border-2 border-background shrink-0"
                />
              </ProfileHoverCard>
            ))}
          </div>

          {/* Description de l'action */}
          <div className="text-sm text-foreground">
            {/* `inherit` : la ligne entière est déjà une ancre, le nom
                n'ajoute ni lien imbriqué ni second arrêt de tabulation —
                mais il montre enfin la certification. Pas de pastille
                « Média » ici non plus : la ligne est une phrase. */}
            <UserIdentity
              user={firstSender}
              size="xs"
              avatar="none"
              handle="hidden"
              interactive="inherit"
              fallbackName={t`Un utilisateur`}
              mediaTag={false}
            />
            {otherSendersCount > 0 && (
              <span className="text-muted-foreground">
                {' '}
                {t`et ${otherSendersCount} autre${otherSendersCount > 1 ? 's' : ''}`}
              </span>
            )}{' '}
            <span className="text-muted-foreground">{actionText}</span>
            <span className="text-xs text-muted-foreground ml-2">· {timeAgo}</span>
          </div>

          {/* Snippet du contenu ciblé */}
          {thought && (
            <p className="mt-1 text-sm text-muted-foreground line-clamp-2 bg-muted/30 p-2 rounded-lg border border-border/50">
              {thought.content}
            </p>
          )}
          {article && type !== 'MEDIA_ARTICLE_PUBLISHED' && (
            <p className="mt-1 text-sm font-medium text-primary line-clamp-1 bg-muted/30 p-2 rounded-lg border border-border/50">
              {article.title}
            </p>
          )}
          {type === 'MEDIA_ARTICLE_REJECTED' &&
            typeof notification.metadata?.comment === 'string' &&
            notification.metadata.comment && (
              <p className="mt-2 text-xs text-foreground bg-destructive/5 p-2.5 rounded-lg border border-destructive/20 italic">
                {t`« ${notification.metadata.comment} »`}
              </p>
            )}
        </div>
      </div>
    </Link>
  );
}
