// =====================================================================
// 🗂️ StudioCategoriesScreen — catégories de la publication (mobile)
// =====================================================================
// Réutilise les endpoints du studio : GET/POST /v1/categories,
// PATCH/DELETE /v1/categories/{id}. La catégorie par défaut ne peut pas
// être supprimée (refus serveur affiché tel quel).
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CustomSubHeader } from '@/components/header/CustomSubHeader';
import {
  NativeBadge,
  NativeButton,
  NativeCard,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeScreen,
  NativeText,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { t } from '@/lib/i18n';
import type { StudioCategory } from '@qoe/sdk/mobile';

export function StudioCategoriesScreen() {
  const { palette } = useNativeTheme();
  const queryClient = useQueryClient();
  const { publisherId, isCreator, isLoading, refetch } = useStudioWorkspace();

  const [editing, setEditing] = useState<StudioCategory | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['studio', 'categories', publisherId],
    enabled: Boolean(publisherId),
    queryFn: async () => {
      const res = await apiClient.getStudioCategories(publisherId as string);
      if (!res.ok) throw new Error(res.error);
      return res.data ?? [];
    },
  });

  useEffect(() => {
    if (!editing) return;
    setName(editing.name);
    setSlug(editing.slug);
    setDescription(editing.description ?? '');
    setFormError(null);
  }, [editing]);

  function openCreate() {
    setEditing(null);
    setName('');
    setSlug('');
    setDescription('');
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(category: StudioCategory) {
    setEditing(category);
    setFormOpen(true);
  }

  function closeForm() {
    if (submitting) return;
    setFormOpen(false);
    setEditing(null);
    setFormError(null);
  }

  async function submitForm() {
    if (submitting || !publisherId) return;
    if (!name.trim()) {
      setFormError(t('studio.category_name_required', 'Le nom de la catégorie est requis.'));
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        const res = await apiClient.updateCategory(editing.id, {
          name: name.trim(),
          slug: slug.trim() || undefined,
          description: description.trim() || undefined,
        });
        if (!res.ok) throw new Error(res.error);
        Toast.show(t('studio.category_updated', 'Catégorie modifiée.'), 'success');
      } else {
        const res = await apiClient.createCategory({
          publisherId,
          name: name.trim(),
          slug: slug.trim() || undefined,
          description: description.trim() || undefined,
        });
        if (!res.ok) throw new Error(res.error);
        Toast.show(t('studio.category_created', 'Catégorie créée.'), 'success');
      }
      await queryClient.invalidateQueries({ queryKey: ['studio', 'categories', publisherId] });
      setFormOpen(false);
      setEditing(null);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('studio.category_save_error', 'Enregistrement impossible.')
      );
    } finally {
      setSubmitting(false);
    }
  }

  function confirmDelete(category: StudioCategory) {
    if (deletingId) return;
    Alert.alert(
      t('studio.category_delete_title', 'Supprimer cette catégorie ?'),
      t('studio.category_delete_message', '« {name} » sera supprimée.', {
        name: category.name,
      }),
      [
        { text: t('studio.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('studio.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => void removeCategory(category),
        },
      ]
    );
  }

  async function removeCategory(category: StudioCategory) {
    if (!publisherId) return;
    setDeletingId(category.id);
    try {
      const res = await apiClient.deleteCategory(category.id);
      if (!res.ok) throw new Error(res.error);
      await queryClient.invalidateQueries({ queryKey: ['studio', 'categories', publisherId] });
      Toast.show(t('studio.category_deleted', 'Catégorie supprimée.'), 'success');
    } catch (err) {
      Toast.show(
        err instanceof Error
          ? err.message
          : t('studio.category_delete_error', 'Suppression impossible.'),
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  }

  const categories = categoriesQuery.data ?? [];

  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <CustomSubHeader
        title={t('studio.categories_title', 'Catégories')}
        subtitle={t('studio.categories_subtitle', 'Organisation des articles')}
      />
      <NativeScreen
        scroll
        edges={['bottom']}
        padded
        contentContainerStyle={styles.content}
        scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      >
        {isLoading ? (
          <NativeLoadingState label={t('studio.loading', 'Chargement du studio…')} />
        ) : !publisherId ? (
          <NativeEmptyState
            title={t('studio.no_workspace_title', 'Aucune publication')}
            message={t(
              'studio.no_workspace_message',
              'Ce compte n’est rattaché à aucune publication. Impossible d’ouvrir le studio.'
            )}
            action={{
              label: t('studio.retry', 'Réessayer'),
              onPress: refetch,
              variant: 'secondary',
            }}
          />
        ) : !isCreator ? (
          <NativeEmptyState
            title={t('studio.restricted_title', 'Espace auteur')}
            message={t(
              'studio.restricted_message',
              'Le studio est réservé aux comptes créateurs et administrateurs.'
            )}
          />
        ) : (
          <>
            {formOpen ? (
              <NativeCard variant="outlined" padding="md" style={styles.formCard}>
                <NativeText variant="heading">
                  {editing
                    ? t('studio.category_edit_title', 'Modifier la catégorie')
                    : t('studio.category_new_title', 'Nouvelle catégorie')}
                </NativeText>
                {formError ? <NativeInlineMessage message={formError} tone="danger" /> : null}
                <NativeTextField
                  label={t('studio.category_name', 'Nom')}
                  value={name}
                  onChangeText={setName}
                  placeholder={t('studio.category_name_placeholder', 'Nom de la catégorie')}
                  maxLength={80}
                  editable={!submitting}
                />
                <NativeTextField
                  label={t('studio.category_slug', 'Slug (optionnel)')}
                  value={slug}
                  onChangeText={setSlug}
                  placeholder={t('studio.category_slug_placeholder', 'genere-depuis-le-nom')}
                  maxLength={80}
                  editable={!submitting}
                />
                <NativeTextField
                  label={t('studio.category_description', 'Description (optionnelle)')}
                  value={description}
                  onChangeText={setDescription}
                  placeholder={t(
                    'studio.category_description_placeholder',
                    'À quoi sert cette catégorie'
                  )}
                  multiline
                  maxLength={500}
                  editable={!submitting}
                />
                <View style={styles.row}>
                  <NativeButton
                    label={t('studio.category_save', 'Enregistrer')}
                    onPress={() => void submitForm()}
                    loading={submitting}
                    fullWidth
                  />
                  <NativeButton
                    label={t('studio.cancel', 'Annuler')}
                    variant="ghost"
                    onPress={closeForm}
                    disabled={submitting}
                    fullWidth
                  />
                </View>
              </NativeCard>
            ) : (
              <NativeButton
                label={t('studio.category_create', 'Nouvelle catégorie')}
                onPress={openCreate}
                fullWidth
              />
            )}

            {categoriesQuery.isPending ? (
              <NativeLoadingState
                label={t('studio.categories_loading', 'Chargement des catégories…')}
              />
            ) : categoriesQuery.isError ? (
              <NativeErrorState
                message={
                  categoriesQuery.error instanceof Error
                    ? categoriesQuery.error.message
                    : t('studio.categories_error', 'Impossible de charger les catégories.')
                }
                onRetry={() => void categoriesQuery.refetch()}
                retryLabel={t('studio.retry', 'Réessayer')}
              />
            ) : categories.length === 0 ? (
              <NativeEmptyState
                title={t('studio.categories_empty_title', 'Aucune catégorie')}
                message={t(
                  'studio.categories_empty_message',
                  'Créez une première catégorie pour classer vos articles.'
                )}
              />
            ) : (
              <NativeListSection
                title={t('studio.categories_list', 'Catégories de la publication')}
              >
                {categories.map((category, index) => (
                  <View key={category.id}>
                    <NativeListRow
                      label={category.name}
                      description={[
                        category.slug ? `/${category.slug}` : '',
                        category.description ?? '',
                        t('studio.category_articles_count', '{count} article(s)', {
                          count: String(category.articlesCount ?? 0),
                        }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      right={
                        category.isDefault ? (
                          <NativeBadge
                            label={t('studio.category_default', 'Par défaut')}
                            tone="neutral"
                          />
                        ) : undefined
                      }
                      onPress={() => openEdit(category)}
                      accessibilityLabel={category.name}
                    />
                    {!category.isDefault ? (
                      <View style={styles.rowActions}>
                        <NativeButton
                          label={t('studio.edit', 'Modifier')}
                          variant="ghost"
                          size="sm"
                          onPress={() => openEdit(category)}
                          disabled={deletingId === category.id}
                        />
                        <NativeButton
                          label={t('studio.delete', 'Supprimer')}
                          variant="ghost"
                          size="sm"
                          onPress={() => confirmDelete(category)}
                          loading={deletingId === category.id}
                        />
                      </View>
                    ) : null}
                    {index < categories.length - 1 ? <NativeListSeparator /> : null}
                  </View>
                ))}
              </NativeListSection>
            )}
          </>
        )}
      </NativeScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingTop: 115,
    paddingBottom: 64,
    gap: Spacing.md,
  },
  formCard: {
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.sm,
  },
});
