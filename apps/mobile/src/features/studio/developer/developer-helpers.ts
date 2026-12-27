import { Platform } from 'react-native';

import { t } from '@/lib/i18n';

export type DeveloperTab = 'keys' | 'webhooks' | 'oauth';

export const API_KEY_SCOPES: readonly { value: string; label: string }[] = [
  { value: 'READ', label: 'Lecture' },
  { value: 'WRITE', label: 'Écriture' },
  { value: 'ANALYTICS', label: 'Analytics' },
];

export const WEBHOOK_EVENTS: readonly { value: string; label: string }[] = [
  { value: 'article.published', label: 'Article publié' },
  { value: 'article.updated', label: 'Article modifié' },
  { value: 'article.deleted', label: 'Article supprimé' },
  { value: 'article.scheduled', label: 'Article programmé' },
  { value: 'subscriber.created', label: 'Nouvel abonné' },
];

export const OAUTH_SCOPES: readonly { value: string; label: string }[] = [
  { value: 'openid', label: 'openid' },
  { value: 'profile', label: 'profile' },
  { value: 'email', label: 'email' },
  { value: 'media', label: 'media' },
];

export const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export interface SecretRevealState {
  title: string;
  subtitle: string;
  entries: { label: string; value: string }[];
  warning: string;
}

export function toggleString(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function scopeLabel(scope: string): string {
  switch (scope) {
    case 'READ':
      return t('studio.dev_scope_read', 'Lecture');
    case 'WRITE':
      return t('studio.dev_scope_write', 'Écriture');
    case 'ANALYTICS':
      return t('studio.dev_scope_analytics', 'Analytics');
    default:
      return scope;
  }
}

export function webhookEventLabel(event: string): string {
  switch (event) {
    case 'article.published':
      return t('studio.dev_event_published', 'Article publié');
    case 'article.updated':
      return t('studio.dev_event_updated', 'Article modifié');
    case 'article.deleted':
      return t('studio.dev_event_deleted', 'Article supprimé');
    case 'article.scheduled':
      return t('studio.dev_event_scheduled', 'Article programmé');
    case 'subscriber.created':
      return t('studio.dev_event_subscriber', 'Nouvel abonné');
    default:
      return event;
  }
}

export function deliveryStatusTone(
  status: string,
  httpStatus: number | null
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300) return 'success';
  if (status === 'SUCCESS' || status === 'DELIVERED') return 'success';
  if (status === 'PENDING' || status === 'RETRYING') return 'warning';
  if (status === 'FAILED' || (httpStatus !== null && httpStatus >= 400)) return 'danger';
  return 'neutral';
}
