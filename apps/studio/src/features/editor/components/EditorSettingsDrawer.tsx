'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Copy,
  CopyCheck,
  Download,
  FolderOpen,
  Globe,
  Highlighter,
  Languages,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import { cn } from '@qoe/utils';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@qoe/ui/drawer';
import { Input, InputGroup, Textarea } from '@qoe/ui/input';
import { Select } from '@qoe/ui/select';
import { Switch } from '@qoe/ui/switch';
import { toast } from '@qoe/ui/toast';
import {
  bulkUpdateArticlesAction,
  getArticleByIdAction,
  getWorkspacesAction,
  transferArticleAction,
} from '@qoe/sdk/actions/articles';
import { StudioField, StudioRow, StudioRowList } from '@/components/studio-page';
import { ArticleAttributionEditor, type ArticleAttributionDraft } from './ArticleAttributionEditor';
import { ArticleScheduleSection } from './ArticleScheduleSection';
import { resolveArticleCategoryPath, type ArticleWorkspaceOption } from '../lib/article-settings';

// Endonymes invariables pour le sélecteur de langue d'article : un auteur
// cherche sa langue dans son propre nom quelle que soit la langue d'interface.
const ARTICLE_LANGUAGE_ENDONYMS = [
  ['fr', 'Français'],
  ['en', 'English'],
  ['es', 'Español'],
  ['de', 'Deutsch'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
] as const;

export interface EditorSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  published: boolean;
  status: string;
  scheduledAt: string | null;
  scheduleDraft: string;
  timeZoneLabel: string;
  onScheduleDraftChange: (value: string) => void;
  onSchedule: () => void;
  onClearSchedule: () => void;
  schedulePending?: boolean;
  isPremium: boolean;
  onTogglePremium: (value: boolean) => void;
  categories: { id: string; name: string; parentId?: string | null; slug?: string }[];
  categoryId: string | null;
  onCategoryChange: (value: string | null) => void;
  language?: string;
  onLanguageChange?: (value: string) => void;
  slug: string;
  onSlugChange: (value: string) => void;
  subdomain?: string;
  attributions: ArticleAttributionDraft[];
  onAttributionsChange: (value: ArticleAttributionDraft[]) => void;
  articleId?: string;
  seoTitle: string;
  seoDescription: string;
  autoSeoTitle: string;
  autoSeoDescription: string;
  onSeoTitleChange: (value: string) => void;
  onSeoDescriptionChange: (value: string) => void;
  /** Génère une méta description avec l'IA (action ciblée, relue avant application). */
  onGenerateSeo?: () => void;
  seoAiLoading?: boolean;
  allowPublicAnnotations: boolean;
  allowComments: boolean;
  onTogglePublicAnnotations: (value: boolean) => void;
  onToggleComments: (value: boolean) => void;
  allowDownload: boolean;
  downloadSaving: boolean;
  onToggleDownload: (value: boolean) => void;
  workspaces?: ArticleWorkspaceOption[];
  publisherId?: string;
  publisherName?: string;
  publisherSlug?: string;
  publisherType?: 'PERSONAL' | 'MEDIA' | string;
  transferring?: boolean;
  onTransferPublisher?: (targetPublisherId: string) => void | Promise<boolean | void>;
  showOnPersonalProfile?: boolean;
  crosspostSaving?: boolean;
  onToggleShowOnPersonalProfile?: (value: boolean) => void;
  canPublish: boolean;
  hasUnpublishedChanges?: boolean;
  onUnpublish: () => void;
  onDiscardDraft?: () => void;
  /** Pied optionnel (ex. Enregistrer/Fermer depuis la liste d'articles). */
  footer?: React.ReactNode;
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider font-sans flex items-center gap-2">
      {icon}
      {children}
    </h4>
  );
}

function ToggleRow({
  icon,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <StudioRow
      title={
        <span className="inline-flex items-center gap-1.5">
          {icon}
          <span>{title}</span>
        </span>
      }
      description={description}
    >
      <Switch
        size="sm"
        isSelected={checked}
        isDisabled={disabled}
        onChange={onChange}
        aria-label={title}
      />
    </StudioRow>
  );
}

export function EditorSettingsDrawer(props: EditorSettingsDrawerProps) {
  const {
    open,
    onClose,
    published,
    status,
    scheduledAt,
    scheduleDraft,
    timeZoneLabel,
    onScheduleDraftChange,
    onSchedule,
    onClearSchedule,
    schedulePending = false,
    isPremium,
    onTogglePremium,
    categories,
    categoryId,
    onCategoryChange,
    language = '',
    onLanguageChange,
    slug,
    onSlugChange,
    subdomain,
    attributions,
    onAttributionsChange,
    articleId,
    seoTitle,
    seoDescription,
    autoSeoTitle,
    autoSeoDescription,
    onSeoTitleChange,
    onSeoDescriptionChange,
    onGenerateSeo,
    seoAiLoading = false,
    allowPublicAnnotations,
    allowComments,
    onTogglePublicAnnotations,
    onToggleComments,
    allowDownload,
    downloadSaving,
    onToggleDownload,
    workspaces: externalWorkspaces,
    publisherId: externalPublisherId,
    publisherName: externalPublisherName,
    publisherSlug: externalPublisherSlug,
    publisherType: externalPublisherType,
    transferring: externalTransferring = false,
    onTransferPublisher,
    showOnPersonalProfile: externalShowOnPersonalProfile,
    crosspostSaving: externalCrosspostSaving = false,
    onToggleShowOnPersonalProfile,
    canPublish,
    hasUnpublishedChanges,
    onUnpublish,
    onDiscardDraft,
    footer,
  } = props;

  const [slugCopied, setSlugCopied] = useState(false);
  const [slugCopyError, setSlugCopyError] = useState<string | null>(null);
  const slugCopyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (slugCopyTimerRef.current !== null) window.clearTimeout(slugCopyTimerRef.current);
    },
    []
  );

  // `writeText` peut échouer (permission, contexte non sécurisé) : sans
  // attendre sa promesse, le bouton affichait « Copié ! » sans rien avoir copié.
  const handleCopySlug = async (fullUrl: string) => {
    try {
      await navigator.clipboard.writeText(fullUrl);
    } catch {
      setSlugCopied(false);
      setSlugCopyError(t`Copie impossible. Sélectionnez l’adresse et copiez-la manuellement.`);
      return;
    }
    setSlugCopyError(null);
    setSlugCopied(true);
    if (slugCopyTimerRef.current !== null) window.clearTimeout(slugCopyTimerRef.current);
    slugCopyTimerRef.current = window.setTimeout(() => {
      slugCopyTimerRef.current = null;
      setSlugCopied(false);
    }, 2000);
  };
  const [seoAdvancedOpen, setSeoAdvancedOpen] = useState(Boolean(seoTitle || seoDescription));
  const [internalWorkspaces, setInternalWorkspaces] = useState<ArticleWorkspaceOption[]>([]);
  const [internalPub, setInternalPub] = useState<{
    id?: string;
    name?: string;
    slug?: string;
    type?: 'PERSONAL' | 'MEDIA' | string;
  }>({});
  const [internalShowOnPersonal, setInternalShowOnPersonal] = useState<boolean>(true);
  const [internalTransferring, setInternalTransferring] = useState(false);
  const [internalCrosspostSaving, setInternalCrosspostSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    if (!externalWorkspaces) {
      void getWorkspacesAction().then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        setInternalWorkspaces([res.data.personal, ...(res.data.medias ?? [])]);
      });
    }
    if (articleId && externalPublisherId === undefined) {
      void getArticleByIdAction(articleId).then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        setInternalPub({
          id: res.data.publisher?.id || res.data.publisherId,
          name: res.data.publisher?.name,
          slug: res.data.publisher?.slug,
          type: res.data.publisher?.type,
        });
        setInternalShowOnPersonal(res.data.showOnPersonalProfile ?? true);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [open, articleId, externalWorkspaces, externalPublisherId]);

  const workspaces = externalWorkspaces ?? internalWorkspaces;
  const effectivePubId = externalPublisherId ?? internalPub.id;
  const effectivePubName = externalPublisherName ?? internalPub.name;
  const effectivePubSlug = externalPublisherSlug ?? internalPub.slug;
  const effectivePubType = externalPublisherType ?? internalPub.type;
  const effectiveShowOnPersonal = externalShowOnPersonalProfile ?? internalShowOnPersonal;
  const isTransferring = externalTransferring || internalTransferring;
  const isCrosspostSaving = externalCrosspostSaving || internalCrosspostSaving;

  const isWorkspaceCurrent = (ws: ArticleWorkspaceOption) => {
    if (effectivePubType === 'PERSONAL' && ws.type === 'PERSONAL') return true;
    if (effectivePubId && ws.id === effectivePubId) return true;
    if (effectivePubSlug && ws.slug === effectivePubSlug) return true;
    if (effectivePubName && ws.name === effectivePubName) return true;
    return false;
  };

  // Seuls les rôles média autorisés à créer un article peuvent en recevoir un
  // (un viewer ne peut pas, la cible serait refusée par l'API).
  const transferWorkspaces = workspaces.filter(
    (ws) => ws.type === 'PERSONAL' || !ws.role || ['owner', 'editor', 'writer'].includes(ws.role)
  );
  const hasTransferTarget = transferWorkspaces.some((ws) => !isWorkspaceCurrent(ws));

  const handleTransferClick = async (ws: ArticleWorkspaceOption) => {
    if (!articleId || isTransferring || isWorkspaceCurrent(ws)) return;
    if (onTransferPublisher) {
      await onTransferPublisher(ws.id);
      return;
    }
    setInternalTransferring(true);
    try {
      const res = await transferArticleAction({
        articleId,
        targetPublisherId: ws.id,
        showOnPersonalProfile: effectiveShowOnPersonal,
      });
      if (!res.ok || !res.data) {
        throw new Error(res.ok ? t`Échec du transfert.` : res.error.message);
      }
      setInternalPub({
        id: res.data.publisher?.id || res.data.publisherId,
        name: res.data.publisher?.name || ws.name,
        slug: res.data.publisher?.slug || ws.slug,
        type: res.data.publisher?.type || ws.type,
      });
      if (res.data.categoryId !== undefined) {
        onCategoryChange(res.data.categoryId);
      }
      if (res.data.slug) {
        onSlugChange(res.data.slug);
      }
      toast.success(t`Article transféré vers ${res.data.publisher?.name || ws.name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t`Échec du transfert de l'article.`);
    } finally {
      setInternalTransferring(false);
    }
  };

  const handleToggleCrosspost = async (value: boolean) => {
    if (onToggleShowOnPersonalProfile) {
      onToggleShowOnPersonalProfile(value);
      return;
    }
    setInternalShowOnPersonal(value);
    if (!articleId) return;
    setInternalCrosspostSaving(true);
    try {
      const res = await bulkUpdateArticlesAction({
        ids: [articleId],
        showOnPersonalProfile: value,
      });
      if (!res.ok || res.data.failed.includes(articleId)) {
        throw new Error(!res.ok ? res.error.message : t`Action impossible`);
      }
      toast.success(
        value
          ? t`Affiché sur votre profil et blog personnel`
          : t`Masqué de votre profil et blog personnel`
      );
    } catch (err) {
      setInternalShowOnPersonal(!value);
      toast.error(err instanceof Error ? err.message : t`Action impossible`);
    } finally {
      setInternalCrosspostSaving(false);
    }
  };

  const articlePath = useMemo(
    () => resolveArticleCategoryPath(categories, categoryId),
    [categories, categoryId]
  );

  const hierarchicalCategories = useMemo(() => {
    const formatted = categories.map((category) => ({
      ...category,
      displayName: category.name?.trim() || category.slug || t`Catégorie sans titre`,
    }));
    const roots = formatted.filter((category) => !category.parentId);
    const childrenMap = new Map<string, typeof formatted>();
    for (const category of formatted) {
      if (category.parentId) {
        const list = childrenMap.get(category.parentId) || [];
        list.push(category);
        childrenMap.set(category.parentId, list);
      }
    }
    return { roots, childrenMap };
  }, [categories]);

  if (!open) return null;

  return (
    <Drawer
      side="right"
      width="md"
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DrawerContent aria-label={t`Paramètres de l'article`}>
        <DrawerHeader>
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="size-4 text-primary" />
            <div>
              <DrawerTitle className="text-sm font-bold">{t`Paramètres de l'article`}</DrawerTitle>
              <div className="flex items-center gap-2 type-size-xs text-muted-foreground mt-0.5">
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full',
                    published ? 'bg-success' : scheduledAt ? 'bg-highlight' : 'bg-muted-foreground'
                  )}
                />
                <span>
                  {published
                    ? t`En ligne (Publié)`
                    : scheduledAt
                      ? t`Programmé`
                      : status === 'SUBMITTED'
                        ? t`En revue`
                        : t`Brouillon privé`}
                </span>
              </div>
            </div>
          </div>
        </DrawerHeader>

        <DrawerBody className="p-5 space-y-6">
          <section className="space-y-3 pb-4 border-b border-border/40">
            <SectionTitle
              icon={<ArrowRightLeft className="h-3.5 w-3.5 text-primary stroke-[1.5]" />}
            >
              {t`Publication & Diffusion`}
            </SectionTitle>

            {effectivePubName && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/50 bg-muted/20 px-3 py-2 text-xs">
                <span className="text-muted-foreground">{t`Publié dans`}</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  {effectivePubType === 'MEDIA' ? (
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                  ) : (
                    <UserRound className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  <span>{effectivePubName}</span>
                </span>
              </div>
            )}

            {articleId && hasTransferTarget && (
              <div className="space-y-1.5">
                <p className="type-size-xs text-muted-foreground">
                  {t`Transférer cet article vers une autre publication en 1 clic :`}
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {transferWorkspaces.map((ws) => {
                    const current = isWorkspaceCurrent(ws);
                    return (
                      <Button
                        key={`${ws.type}-${ws.id}`}
                        variant={current ? 'soft' : 'outline'}
                        tone={current ? 'brand' : 'neutral'}
                        size="sm"
                        disabled={current || isTransferring}
                        onClick={() => void handleTransferClick(ws)}
                        className="w-full justify-between"
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          {ws.type === 'MEDIA' ? (
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : (
                            <UserRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate">{ws.name}</span>
                          <span className="type-size-micro text-muted-foreground">
                            {ws.type === 'MEDIA' ? t`Média` : t`Personnel`}
                          </span>
                        </span>
                        {current ? (
                          <span className="inline-flex items-center gap-1 type-size-micro font-semibold">
                            <Check className="h-3 w-3" />
                            {t`Actuel`}
                          </span>
                        ) : isTransferring ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span className="inline-flex items-center gap-1 type-size-xs text-primary">
                            <ArrowRightLeft className="h-3 w-3" />
                            {t`Transférer`}
                          </span>
                        )}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            <StudioRowList>
              <ToggleRow
                icon={<UserRound className="w-3.5 h-3.5 text-primary" />}
                title={t`Afficher aussi sur mon profil et mon blog personnel`}
                description={t`Permet à vos articles publiés dans un Média d'apparaître également sur votre profil et votre blog personnel.`}
                checked={effectiveShowOnPersonal}
                disabled={isCrosspostSaving}
                onChange={(val) => void handleToggleCrosspost(val)}
              />
            </StudioRowList>
          </section>

          <section className="space-y-3">
            <SectionTitle icon={<FolderOpen className="h-3.5 w-3.5 text-primary stroke-[1.5]" />}>
              {t`Thématique & Catégorie`}
            </SectionTitle>
            <Select
              label={t`Catégorie`}
              hideLabel
              size="sm"
              value={categoryId || ''}
              onValueChange={(value) => onCategoryChange(value || null)}
              options={[
                { id: '', label: t`Non catégorisé` },
                ...hierarchicalCategories.roots
                  .filter(
                    (root) => (hierarchicalCategories.childrenMap.get(root.id) || []).length === 0
                  )
                  .map((root) => ({ id: root.id, label: root.displayName })),
              ]}
              groups={hierarchicalCategories.roots
                .filter(
                  (root) => (hierarchicalCategories.childrenMap.get(root.id) || []).length > 0
                )
                .map((root) => ({
                  label: root.displayName,
                  options: [
                    { id: root.id, label: root.displayName },
                    ...(hierarchicalCategories.childrenMap.get(root.id) || []).map((child) => ({
                      id: child.id,
                      label: child.displayName,
                    })),
                  ],
                }))}
            />
          </section>

          <section className="space-y-3 pt-4 border-t border-border/40">
            <SectionTitle icon={<Languages className="h-3.5 w-3.5 text-primary stroke-[1.5]" />}>
              {t`Langue de l'article`}
            </SectionTitle>
            <Select
              label={t`Langue de l'article`}
              hideLabel
              size="sm"
              value={language}
              onValueChange={(value) => onLanguageChange?.(value)}
              options={[
                { id: '', label: t`Automatique` },
                ...ARTICLE_LANGUAGE_ENDONYMS.map(([id, label]) => ({ id, label })),
              ]}
            />
          </section>

          <section className="space-y-3 pt-4 border-t border-border/40">
            <div className="flex items-center justify-between">
              <SectionTitle icon={<Globe className="h-3.5 w-3.5 text-primary stroke-[1.5]" />}>
                {t`Adresse URL de l'écrit`}
              </SectionTitle>
              <Button
                variant="ghost"
                tone={slugCopied ? 'success' : 'brand'}
                size="xs"
                onClick={() => {
                  const fullUrl = `https://${subdomain ? `${subdomain}.qoe.fi` : 'qoe.fi'}${articlePath}/${slug || ''}`;
                  void handleCopySlug(fullUrl);
                }}
                className="h-auto px-1.5 py-0.5 type-size-xs"
              >
                {slugCopied ? (
                  <>
                    <CopyCheck />
                    <span>{t`Copié !`}</span>
                  </>
                ) : (
                  <>
                    <Copy />
                    <span>{t`Copier le lien`}</span>
                  </>
                )}
              </Button>
            </div>

            <InputGroup
              size="sm"
              left={<span className="select-none whitespace-nowrap text-xs">{articlePath}/</span>}
            >
              <Input
                type="text"
                size="sm"
                value={slug}
                onChange={(event) =>
                  onSlugChange(event.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'))
                }
                placeholder="mon-titre-article"
              />
            </InputGroup>
            {slugCopyError && (
              <p
                role="alert"
                className="rounded-control border border-destructive/30 bg-destructive/10 p-2.5 type-size-xs text-destructive-text"
              >
                {slugCopyError}
              </p>
            )}
          </section>

          {canPublish && (
            <ArticleScheduleSection
              status={status}
              scheduledAt={scheduledAt}
              scheduleDraft={scheduleDraft}
              timeZoneLabel={timeZoneLabel}
              onScheduleDraftChange={onScheduleDraftChange}
              onSchedule={onSchedule}
              onClearSchedule={onClearSchedule}
              schedulePending={schedulePending}
            />
          )}

          <section className="space-y-3 pt-4 border-t border-border/40">
            <ArticleAttributionEditor
              value={attributions}
              onChange={onAttributionsChange}
              articleId={articleId}
            />
          </section>

          <section className="space-y-4 pt-4 border-t border-border/40">
            <SectionTitle icon={<Search className="h-3.5 w-3.5 text-primary stroke-[1.5]" />}>
              {t`Référencement SEO & Social`}
            </SectionTitle>

            <div className="space-y-1">
              <p className="text-sm font-medium text-primary line-clamp-1">
                {seoTitle.trim() || autoSeoTitle || t`Titre de l'article`}
              </p>
              <p className="type-size-xs text-muted-foreground line-clamp-2 leading-snug">
                {seoDescription.trim() ||
                  autoSeoDescription ||
                  t`Description générée depuis le début de l'article.`}
              </p>
              <p className="type-size-micro text-muted-foreground/70 truncate">
                {`${subdomain ? `${subdomain}.qoe.fi` : 'qoe.fi'}${articlePath}/${slug || 'mon-titre-article'}`}
              </p>
            </div>

            <Button
              variant="ghost"
              tone="brand"
              size="xs"
              onClick={() => setSeoAdvancedOpen((value) => !value)}
              className="h-auto px-0 py-0.5 type-size-xs hover:bg-transparent hover:underline"
            >
              {seoAdvancedOpen ? t`Masquer la configuration avancée` : t`Personnaliser le SEO`}
            </Button>

            <div className={cn('space-y-3', seoAdvancedOpen ? 'block' : 'hidden')}>
              <StudioField label={t`Titre SEO`} counter={`${seoTitle.length}/60`}>
                <Input
                  type="text"
                  size="sm"
                  value={seoTitle}
                  onChange={(event) => onSeoTitleChange(event.target.value)}
                  placeholder={autoSeoTitle || t`Titre de l'article`}
                />
              </StudioField>

              <StudioField
                label={t`Description SEO`}
                counter={`${seoDescription.length}/160`}
                hint={t`Affichée sous le titre dans les résultats de recherche et les partages.`}
              >
                <Textarea
                  size="sm"
                  rows={3}
                  value={seoDescription}
                  onChange={(event) => onSeoDescriptionChange(event.target.value)}
                  placeholder={autoSeoDescription || t`Résumé de l'article.`}
                />
                {onGenerateSeo ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={onGenerateSeo}
                    disabled={seoAiLoading}
                    className="mt-1 text-muted-foreground"
                  >
                    {seoAiLoading ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3 text-primary" />
                    )}
                    {t`Générer avec l'IA`}
                  </Button>
                ) : null}
              </StudioField>
            </div>
          </section>

          <section className="space-y-3 pt-4 border-t border-border/40">
            <SectionTitle icon={<Lock className="h-3.5 w-3.5 text-primary stroke-[1.5]" />}>
              {t`Accès & Monétisation`}
            </SectionTitle>

            <StudioRowList>
              <ToggleRow
                icon={<Lock className="w-3.5 h-3.5 text-highlight" />}
                title={t`Article Paywall Premium`}
                description={t`Réservé aux membres disposant d'un abonnement payant.`}
                checked={isPremium}
                onChange={onTogglePremium}
              />
              <ToggleRow
                icon={<Highlighter className="w-3.5 h-3.5 text-primary" />}
                title={t`Annotations publiques`}
                description={t`Permet aux lecteurs de surligner et d'annoter publiquement vos phrases.`}
                checked={allowPublicAnnotations}
                onChange={onTogglePublicAnnotations}
              />
              <ToggleRow
                icon={<MessageSquare className="w-3.5 h-3.5 text-primary" />}
                title={t`Espace commentaires`}
                description={t`Ouvre un espace de débat et d'échange sous l'article.`}
                checked={allowComments}
                onChange={onToggleComments}
              />
              {articleId && (
                <ToggleRow
                  icon={<Download className="w-3.5 h-3.5 text-primary" />}
                  title={t`Téléchargement hors-ligne`}
                  description={t`Autorise les lecteurs Plus à mettre cet article hors-ligne et dans leur file d'écoute.`}
                  checked={allowDownload}
                  disabled={downloadSaving}
                  onChange={onToggleDownload}
                />
              )}
            </StudioRowList>
          </section>

          {published && hasUnpublishedChanges && onDiscardDraft && (
            <section className="space-y-2 pt-4 border-t border-destructive/20">
              <SectionTitle icon={<RotateCcw className="h-3.5 w-3.5 text-destructive-text" />}>
                {t`Modifications non publiées`}
              </SectionTitle>
              <p className="type-size-micro text-muted-foreground leading-relaxed">
                {t`Abandonner le brouillon réinitialise l'éditeur à la version actuellement visible par vos lecteurs.`}
              </p>
              <Button variant="outline" tone="danger" size="sm" onClick={onDiscardDraft}>
                <RotateCcw />
                {t`Abandonner les modifications`}
              </Button>
            </section>
          )}

          {published && canPublish && (
            <section className="space-y-2 pt-4 border-t border-destructive/20">
              <SectionTitle icon={<Trash2 className="h-3.5 w-3.5 text-destructive-text" />}>
                {t`Zone sensible`}
              </SectionTitle>
              <p className="type-size-micro text-muted-foreground leading-relaxed">
                {t`Dépublier retire immédiatement l'article du site public. Le contenu est conservé en brouillon.`}
              </p>
              <Button variant="outline" tone="danger" size="sm" onClick={onUnpublish}>
                {t`Dépublier l'article`}
              </Button>
            </section>
          )}
        </DrawerBody>

        {footer && <DrawerFooter className="justify-stretch">{footer}</DrawerFooter>}
      </DrawerContent>
    </Drawer>
  );
}
