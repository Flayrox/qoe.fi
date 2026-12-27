import type { StudioCategory } from '@qoe/sdk/mobile';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { Calendar, X } from 'lucide-react-native';
import { Pressable, ScrollView, View } from 'react-native';

import {
  NativeAvatar,
  NativeBadge,
  NativeButton,
  NativeDateTimePicker,
  NativeFilterChip,
  NativeSheet,
  NativeText,
  NativeTextField,
  NativeToggleRow,
  useNativeTheme,
} from '@/components/ui';
import type { StudioWorkspaceItem } from '@/features/studio/studio-context';
import { workspaceRoleLabel, workspaceUser } from '@/features/studio/studio-workspace-meta';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

import {
  defaultFutureDate,
  formatScheduledLabel,
  type ArticleMeta,
} from './article-editor-helpers';
import { articleEditorStyles as styles } from './article-editor-styles';

type ArticlePublishSheetProps = {
  visible: boolean;
  bottomInset: number;
  isNew: boolean;
  busy: boolean;
  saving: boolean;
  publishing: boolean;
  scheduling: boolean;
  unpublishing: boolean;
  discarding: boolean;
  deleting: boolean;
  uploadingCover: boolean;
  statusLabel: string;
  statusTone: 'success' | 'warning' | 'info' | 'neutral';
  meta: ArticleMeta;
  localDraftRestored: boolean;
  workspaces: StudioWorkspaceItem[];
  selectedWorkspace: StudioWorkspaceItem | null;
  meName?: string | null;
  imageUrl: string | null;
  coverUrlInput: string;
  categories: StudioCategory[];
  categoryId: string | null;
  isPremium: boolean;
  scheduleEnabled: boolean;
  scheduleDate: string;
  selectedScheduleDate: Date;
  onClose: () => void;
  onIgnoreLocalDraft: () => void;
  onSelectWorkspace: (id: string) => void;
  onRemoveCover: () => void;
  onPickCover: () => void;
  onChangeCoverUrl: (value: string) => void;
  onSelectCategory: (id: string | null) => void;
  onTogglePremium: (value: boolean) => void;
  onToggleSchedule: (value: boolean) => void;
  onApplyScheduleDate: (date: Date) => void;
  onPublish: (immediate: boolean) => void;
  onSaveDraft: () => void;
  onDiscardDraft: () => void;
  onUnpublish: () => void;
  onSchedule: () => void;
  onCancelSchedule: () => void;
  onDelete: () => void;
};

export function ArticlePublishSheet({
  visible,
  bottomInset,
  isNew,
  busy,
  saving,
  publishing,
  scheduling,
  unpublishing,
  discarding,
  deleting,
  uploadingCover,
  statusLabel,
  statusTone,
  meta,
  localDraftRestored,
  workspaces,
  selectedWorkspace,
  meName,
  imageUrl,
  coverUrlInput,
  categories,
  categoryId,
  isPremium,
  scheduleEnabled,
  scheduleDate,
  selectedScheduleDate,
  onClose,
  onIgnoreLocalDraft,
  onSelectWorkspace,
  onRemoveCover,
  onPickCover,
  onChangeCoverUrl,
  onSelectCategory,
  onTogglePremium,
  onToggleSchedule,
  onApplyScheduleDate,
  onPublish,
  onSaveDraft,
  onDiscardDraft,
  onUnpublish,
  onSchedule,
  onCancelSchedule,
  onDelete,
}: ArticlePublishSheetProps) {
  const { palette } = useNativeTheme();

  return (
    <NativeSheet
      visible={visible}
      title={t('studio.publish_sheet_title', 'Paramètres & publication')}
      onClose={onClose}
      bottomInset={bottomInset}
      cancelLabel={t('common.cancel', 'Annuler')}
      closeAccessibilityLabel={t('common.close', 'Fermer')}
    >
      <View style={styles.sheetBody}>
        <View style={styles.sheetStatusRow}>
          <NativeBadge label={statusLabel} tone={statusTone} />
          {meta.published && meta.hasUnpublishedChanges ? (
            <NativeBadge label={t('studio.pending_changes', 'Brouillon non publié')} tone="info" />
          ) : null}
          {localDraftRestored ? (
            <Pressable
              onPress={onIgnoreLocalDraft}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t(
                'studio.local_draft_ignore_aria',
                'Ignorer le brouillon local et recharger la version serveur'
              )}
            >
              <NativeText variant="caption" tone="brand">
                {t('studio.local_draft_ignore_short', 'Ignorer local')}
              </NativeText>
            </Pressable>
          ) : null}
        </View>

        {workspaces.length > 1 ? (
          <View style={styles.sheetSection}>
            <NativeText variant="footnoteStrong" tone="secondary">
              {t('studio.workspace_title', 'Espace de publication')}
            </NativeText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {workspaces.map((ws) => {
                const selected = ws.id === selectedWorkspace?.id;
                const baseLabel =
                  ws.type === 'PERSONAL'
                    ? t('studio.workspace_personal', 'Personnel')
                    : ws.name || ws.slug || t('studio.workspace_media_short', 'Média');
                const label =
                  ws.type === 'MEDIA' && ws.role
                    ? `${baseLabel} · ${workspaceRoleLabel(ws.role)}`
                    : baseLabel;
                return (
                  <NativeFilterChip
                    key={ws.id}
                    label={label}
                    selected={selected}
                    tone="brand"
                    disabled={busy || !isNew}
                    icon={
                      <NativeAvatar
                        size="2xs"
                        user={workspaceUser(ws, meName ?? undefined)}
                        type={ws.type}
                      />
                    }
                    onPress={() => {
                      if (!isNew) return;
                      playHaptic('Selection');
                      onSelectWorkspace(ws.id);
                    }}
                  />
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.sheetSection}>
          <NativeText variant="footnoteStrong" tone="secondary">
            {t('studio.cover_title', 'Couverture 16:9')}
          </NativeText>
          {imageUrl ? (
            <View style={styles.sheetCoverFrame}>
              <Image
                source={{ uri: imageUrl }}
                style={[styles.sheetCover, { borderColor: palette.border }]}
                contentFit="cover"
              />
              <Pressable
                onPress={onRemoveCover}
                hitSlop={8}
                disabled={busy || uploadingCover}
                accessibilityRole="button"
                accessibilityLabel={t('studio.cover_remove', 'Retirer l’image')}
                style={[styles.coverRemoveBtn, { backgroundColor: palette.mediaScrim }]}
              >
                <X size={16} color={palette.onMedia} strokeWidth={2.4} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.coverControls}>
            <NativeButton
              label={
                imageUrl
                  ? t('studio.cover_change', 'Changer l’image')
                  : t('studio.cover_pick', 'Choisir une image')
              }
              variant="secondary"
              size="sm"
              loading={uploadingCover}
              disabled={busy}
              onPress={onPickCover}
            />
          </View>
          <NativeTextField
            value={coverUrlInput}
            onChangeText={onChangeCoverUrl}
            placeholder={t('studio.cover_url_placeholder', 'Ou coller une URL https://…')}
            accessibilityLabel={t('studio.cover_url_label', 'URL de la couverture')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            editable={!busy}
          />
        </View>

        <View style={styles.sheetSection}>
          <View style={styles.sectionHeaderRow}>
            <NativeText variant="footnoteStrong" tone="secondary">
              {t('studio.field_category', 'Catégorie')}
            </NativeText>
            <Pressable
              onPress={() => {
                onClose();
                router.push('/studio/categories' as Href);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('studio.manage_categories', 'Gérer les catégories')}
            >
              <NativeText variant="caption" tone="brand">
                {t('studio.manage_short', 'Gérer')}
              </NativeText>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <NativeFilterChip
              label={t('studio.category_default', 'Par défaut')}
              selected={!categoryId}
              disabled={busy}
              onPress={() => {
                playHaptic('Selection');
                onSelectCategory(null);
              }}
            />
            {categories.map((category) => (
              <NativeFilterChip
                key={category.id}
                label={category.name}
                selected={categoryId === category.id}
                disabled={busy}
                onPress={() => {
                  playHaptic('Selection');
                  onSelectCategory(category.id);
                }}
              />
            ))}
          </ScrollView>
        </View>

        <View
          style={[
            styles.sheetToggleGroup,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <NativeToggleRow
            label={t('studio.field_premium', 'Article payant / Premium')}
            description={t(
              'studio.field_premium_help',
              'Réservé aux abonnés payants après l’introduction.'
            )}
            value={isPremium}
            onValueChange={onTogglePremium}
            disabled={busy}
          />
          {!meta.published ? (
            <>
              <View style={[styles.toggleDivider, { backgroundColor: palette.border }]} />
              <NativeToggleRow
                label={t('studio.schedule_toggle', 'Programmer la publication')}
                description={
                  meta.status === 'SCHEDULED' && meta.scheduledAt
                    ? formatScheduledLabel(meta.scheduledAt)
                    : t('studio.schedule_toggle_help', 'Choisir une date et une heure de parution.')
                }
                value={scheduleEnabled}
                onValueChange={(next) => {
                  onToggleSchedule(next);
                  if (next && !scheduleDate) {
                    onApplyScheduleDate(defaultFutureDate());
                  }
                }}
                disabled={busy}
              />
            </>
          ) : null}
        </View>

        {!meta.published && scheduleEnabled ? (
          <View style={styles.pickerSection}>
            <View style={styles.pickerRow}>
              <View style={styles.flex}>
                <NativeDateTimePicker
                  label={t('studio.field_date', 'Date')}
                  mode="date"
                  value={selectedScheduleDate}
                  minimumDate={new Date()}
                  disabled={busy}
                  onChange={(picked) => {
                    const merged = new Date(selectedScheduleDate.getTime());
                    merged.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
                    onApplyScheduleDate(merged);
                  }}
                />
              </View>
              <View style={styles.flex}>
                <NativeDateTimePicker
                  label={t('studio.field_time', 'Heure')}
                  mode="time"
                  value={selectedScheduleDate}
                  is24Hour
                  disabled={busy}
                  onChange={(picked) => {
                    const merged = new Date(selectedScheduleDate.getTime());
                    merged.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
                    onApplyScheduleDate(merged);
                  }}
                />
              </View>
            </View>
            <View style={styles.scheduleSummary}>
              <Calendar size={14} color={palette.textSecondary} strokeWidth={1.9} />
              <NativeText variant="caption" tone="secondary" tabularNums>
                {formatScheduledLabel(selectedScheduleDate)}
              </NativeText>
            </View>
          </View>
        ) : null}

        <View style={styles.sheetActions}>
          {meta.published ? (
            <>
              <NativeButton
                label={t('studio.action_update_live', 'Mettre à jour l’article en ligne')}
                variant="primary"
                fullWidth
                loading={publishing}
                disabled={busy}
                onPress={() => onPublish(false)}
              />
              <NativeButton
                label={t('studio.action_save_draft', 'Enregistrer en brouillon')}
                variant="secondary"
                fullWidth
                loading={saving}
                disabled={busy}
                onPress={onSaveDraft}
              />
              {meta.hasUnpublishedChanges ? (
                <NativeButton
                  label={t('studio.action_discard', 'Abandonner les modifications')}
                  variant="outline"
                  fullWidth
                  loading={discarding}
                  disabled={busy}
                  onPress={onDiscardDraft}
                />
              ) : null}
              <NativeButton
                label={t('studio.action_unpublish', 'Dépublier')}
                variant="outline"
                fullWidth
                loading={unpublishing}
                disabled={busy}
                onPress={onUnpublish}
              />
            </>
          ) : (
            <>
              {scheduleEnabled ? (
                <NativeButton
                  label={
                    meta.status === 'SCHEDULED'
                      ? t('studio.action_reschedule', 'Reprogrammer')
                      : t('studio.action_schedule', 'Programmer')
                  }
                  variant="primary"
                  fullWidth
                  loading={scheduling}
                  disabled={busy}
                  onPress={onSchedule}
                />
              ) : (
                <NativeButton
                  label={t('studio.action_publish_now', 'Publier maintenant')}
                  variant="primary"
                  fullWidth
                  loading={publishing}
                  disabled={busy}
                  onPress={() => onPublish(true)}
                />
              )}
              <NativeButton
                label={t('studio.action_save_draft', 'Enregistrer le brouillon')}
                variant="secondary"
                fullWidth
                loading={saving}
                disabled={busy}
                onPress={onSaveDraft}
              />
              {meta.status === 'SCHEDULED' ? (
                <NativeButton
                  label={t('studio.action_cancel_schedule', 'Annuler la programmation')}
                  variant="outline"
                  fullWidth
                  loading={scheduling}
                  disabled={busy}
                  onPress={onCancelSchedule}
                />
              ) : null}
            </>
          )}

          {!isNew ? (
            <NativeButton
              label={t('studio.action_delete', 'Supprimer l’article')}
              variant="destructive"
              size="sm"
              fullWidth
              loading={deleting}
              disabled={busy}
              onPress={onDelete}
            />
          ) : null}
        </View>
      </View>
    </NativeSheet>
  );
}
