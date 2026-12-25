// =====================================================================
// 🗂️ StudioCategoriesScreen — catégories de la publication v2
// =====================================================================
// GET/POST /v1/categories · PATCH/DELETE /v1/categories/{id}.
// Formulaire dans une `NativeSheet` (déclenché par `+`), actions via
// menu `⋯` (`NativeDropdownMenu`), compteurs `tabular-nums`.
// =====================================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis, PenLine, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StudioScreenShell } from './studio-shell';
import { LiquidElasticButton } from '@/components/liquid-tab-bar/LiquidElasticButton';
import {
  NATIVE_RADII,
  NativeBadge,
  NativeButton,
  NativeDropdownMenu,
  NativeEmptyState,
  NativeErrorState,
  NativeInlineMessage,
  NativeListRow,
  NativeListSection,
  NativeListSeparator,
  NativeLoadingState,
  NativeSheet,
  NativeTextField,
  Toast,
  useNativeTheme,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStudioWorkspace } from '@/features/studio/studio-context';
import { apiClient } from '@/lib/api';
import { playHaptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import type { StudioCategory } from '@qoe/sdk/mobile';

export function StudioCategoriesScreen() {
  const { palette } = useNativeTheme();
  const insets = useSafeAreaInsets();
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
        playHaptic('Success');
        Toast.show(t('studio.category_updated', 'Catégorie modifiée.'), 'success');
      } else {
        const res = await apiClient.createCategory({
          publisherId,
          name: name.trim(),
          slug: slug.trim() || undefined,
          description: description.trim() || undefined,
        });
        if (!res.ok) throw new Error(res.error);
        playHaptic('Success');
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
      playHaptic('Success');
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
  const allowed = Boolean(publisherId) && isCreator;

  return (
    <StudioScreenShell
      title={t('studio.categories_title', 'Catégories')}
      subtitle={t('studio.categories_subtitle', 'Organisation des articles')}
      headerRight={
        allowed ? (
          <LiquidElasticButton
            size={42}
            borderRadius={21}
            accessibilityLabel={t('studio.category_create', 'Nouvelle catégorie')}
            onPress={() => {
              playHaptic('Light');
              openCreate();
            }}
            icon={<Plus size={20} color={palette.primary} strokeWidth={2.3} />}
          />
        ) : undefined
      }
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
              action={{
                label: t('studio.category_create', 'Nouvelle catégorie'),
                onPress: openCreate,
              }}
            />
          ) : (
            <NativeListSection title={t('studio.categories_list', 'Catégories de la publication')}>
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
                      ) : (
                        <NativeDropdownMenu
                          title={category.name}
                          actions={[
                            {
                              id: 'edit',
                              title: t('studio.edit', 'Modifier'),
                              icon: PenLine,
                              sfSymbol: 'pencil',
                            },
                            {
                              id: 'delete',
                              title: t('studio.delete', 'Supprimer'),
                              icon: Trash2,
                              sfSymbol: 'trash',
                              destructive: true,
                              disabled: Boolean(deletingId),
                            },
                          ]}
                          onSelect={(actionId) => {
                            if (actionId === 'edit') openEdit(category);
                            else if (actionId === 'delete') confirmDelete(category);
                          }}
                        >
                          <View
                            style={[
                              styles.moreButton,
                              { backgroundColor: palette.surfaceElevated },
                            ]}
                            accessibilityRole="button"
                            accessibilityLabel={t(
                              'studio.category_actions',
                              'Actions de la catégorie'
                            )}
                          >
                            <Ellipsis size={16} color={palette.textSecondary} strokeWidth={2} />
                          </View>
                        </NativeDropdownMenu>
                      )
                    }
                    onPress={() => openEdit(category)}
                    accessibilityLabel={category.name}
                  />
                  {index < categories.length - 1 ? <NativeListSeparator /> : null}
                </View>
              ))}
            </NativeListSection>
          )}

          <NativeSheet
            visible={formOpen}
            onClose={closeForm}
            title={
              editing
                ? t('studio.category_edit_title', 'Modifier la catégorie')
                : t('studio.category_new_title', 'Nouvelle catégorie')
            }
            bottomInset={insets.bottom}
            cancelLabel={t('common.cancel', 'Annuler')}
            closeAccessibilityLabel={t('common.close', 'Fermer')}
          >
            <View style={styles.sheetForm}>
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
              <NativeButton
                label={t('studio.category_save', 'Enregistrer')}
                onPress={() => void submitForm()}
                loading={submitting}
                fullWidth
              />
            </View>
          </NativeSheet>
        </>
      )}
    </StudioScreenShell>
  );
}

const styles = StyleSheet.create({
  moreButton: {
    width: 30,
    height: 26,
    borderRadius: NATIVE_RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetForm: {
    gap: Spacing.sm,
    paddingTop: 4,
  },
});
