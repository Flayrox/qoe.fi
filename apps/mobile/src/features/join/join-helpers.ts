// =====================================================================
// 🔗 Join deep links — helpers purs (tokens, rôles, erreurs, dates)
// =====================================================================

import type { NativeRole } from '@/components/ui';
import { formatStudioDateTime, formatStudioDay } from '@/features/studio/studio-format';
import { t } from '@/lib/i18n';

/** Extrait et nettoie un paramètre de route (`string | string[] | undefined`). */
export function normalizeInviteParam(value?: string | string[] | null): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0].trim();
  return '';
}

/** Formate la date d'expiration d'un lien d'invitation dans la locale active. */
export function formatInviteExpiry(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return null;
  const full = formatStudioDateTime(expiresAt);
  return full || formatStudioDay(expiresAt) || null;
}

/** Formate le compteur d'utilisations d'un lien (`1 / 5` ou `Illimité`). */
export function formatInviteUsage(usedCount?: number, maxUses?: number): string {
  const used =
    typeof usedCount === 'number' && Number.isFinite(usedCount) && usedCount >= 0
      ? Math.round(usedCount)
      : 0;
  const max =
    typeof maxUses === 'number' && Number.isFinite(maxUses) && maxUses > 0
      ? Math.round(maxUses)
      : 0;
  if (max === 0) {
    return t('join.usage_unlimited', '{used} utilisation(s) · illimité', { used });
  }
  return t('join.usage_limited', '{used} / {max} utilisations', { used, max });
}

/** Convertit un rôle de collaboration serveur en rôle `NativeRoleBadge`. */
export function mapCollaborationRoleBadge(role?: string | null): NativeRole {
  const normalized = (role ?? '').trim().toUpperCase();
  switch (normalized) {
    case 'CO_AUTHOR':
    case 'COAUTHOR':
    case 'MAIN_AUTHOR':
    case 'AUTHOR':
      return 'coAuthor';
    case 'EDITOR':
    case 'PROOFREADER':
      return 'editor';
    case 'TRANSLATOR':
      return 'translator';
    case 'PHOTOGRAPHER':
    case 'ILLUSTRATOR':
      return 'photographer';
    case 'WRITER':
      return 'writer';
    default:
      return 'contributor';
  }
}

/** Libellé localisé d'un rôle de collaboration. */
export function collaborationRoleLabel(role?: string | null): string {
  const normalized = (role ?? '').trim().toUpperCase();
  switch (normalized) {
    case 'CO_AUTHOR':
    case 'COAUTHOR':
    case 'MAIN_AUTHOR':
      return t('join.collab_role_coauthor', 'Co-auteur');
    case 'EDITOR':
    case 'PROOFREADER':
      return t('join.collab_role_editor', 'Éditeur');
    case 'TRANSLATOR':
      return t('join.collab_role_translator', 'Traducteur');
    case 'PHOTOGRAPHER':
    case 'ILLUSTRATOR':
      return t('join.collab_role_photographer', 'Photographe');
    case 'WRITER':
      return t('join.collab_role_writer', 'Rédacteur');
    default:
      return t('join.collab_role_contributor', 'Contributeur');
  }
}

/** Traduit une erreur réseau/HTTP d'invitation en message actionnable. */
export function resolveInviteErrorMessage(error: string | undefined, fallback: string): string {
  const raw = (error ?? '').trim();
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.includes('expir')) {
    return t('join.error_expired', 'Ce lien d’invitation a expiré.');
  }
  if (lower.includes('revo') || lower.includes('révo')) {
    return t('join.error_revoked', 'Ce lien d’invitation a été révoqué.');
  }
  if (lower.includes('max') || lower.includes('limite') || lower.includes('utilis')) {
    return t('join.error_limit', 'Ce lien d’invitation a atteint sa limite d’utilisations.');
  }
  if (lower.includes('introuvable') || lower.includes('not found') || lower.includes('404')) {
    return t('join.error_not_found', 'Ce lien d’invitation est introuvable ou invalide.');
  }
  if (lower.includes('non autoris') || lower.includes('unauth') || lower.includes('401')) {
    return t('join.error_auth', 'Connectez-vous pour consulter et accepter cette invitation.');
  }
  return raw;
}
