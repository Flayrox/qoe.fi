'use client';

import React from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import {
  Bold,
  BookMarked,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Code2,
  CornerDownLeft,
  Minus,
  Eraser,
  ImageIcon,
  Library,
  Plus,
  Table2,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Loader2,
  X,
  Highlighter,
  Lock,
  Images,
  Undo2,
  Redo2,
  Link2,
  TextQuote,
  IndentIncrease,
  IndentDecrease,
  CaseUpper,
} from 'lucide-react';
import { cn } from '@qoe/utils';
import { t } from '@lingui/core/macro';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@qoe/ui/ui/tooltip';
import { nextToolbarIndex } from '../lib/toolbar-navigation';
import { useModKey } from '../hooks/useModKey';
import { Button } from '@qoe/ui/button';
import { Separator as UiSeparator } from '@qoe/ui/separator';

interface ToolbarButtonProps {
  /** État « allumé » : la mise en forme est active au curseur. */
  active?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
}

/**
 * Un bouton de barre d'outils a trois états lisibles d'un coup d'œil :
 *
 *  - allumé  → pastille inversée (fond `foreground`, icône `background`) ;
 *  - éteint  → icône discrète, fond au survol seulement ;
 *  - bloqué  → icône très effacée, curseur interdit, pas de survol.
 *
 * Pas de halo coloré ni de mise à l'échelle : l'ancien style se confondait
 * avec le survol, d'où l'impression que la barre ne disait pas son état.
 */
function ToolbarButton({ active, onClick, icon, label, shortcut, disabled }: ToolbarButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        data-toolbar-item=""
        tabIndex={-1}
        onClick={disabled ? undefined : onClick}
        // Garde le focus et la sélection dans l'éditeur quand on clique un
        // bouton de la barre : sans cela, la sélection pouvait être perdue
        // avant l'application de la note ou d'une marque.
        onMouseDown={(event) => event.preventDefault()}
        aria-label={shortcut ? `${label} (${shortcut})` : label}
        aria-pressed={active ?? undefined}
        // `aria-disabled` plutôt que `disabled` : un bouton réellement
        // désactivé ne peut plus afficher son infobulle, donc plus expliquer
        // pourquoi il l'est.
        aria-disabled={disabled ?? undefined}
        className={cn(
          t`relative h-8 w-8 shrink-0 flex items-center justify-center rounded-[10px] font-sans`,
          'transition-[background-color,color,opacity] duration-150 cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
          active
            ? 'bg-foreground text-background'
            : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
          disabled &&
            'opacity-35 cursor-not-allowed hover:bg-transparent hover:text-muted-foreground'
        )}
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8}>
        <span>{label}</span>
        {shortcut && (
          <kbd
            data-slot="kbd"
            className="border border-background/25 bg-background/15 px-1 py-px text-[10px] leading-4 text-background/90"
          >
            {shortcut}
          </kbd>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function Separator() {
  return <UiSeparator orientation="vertical" className="mx-1 h-5 bg-border/50" />;
}

export interface EditorToolbarProps {
  editor: Editor;
  docked: boolean;
  isUploading: boolean;
  uploadCount: number;
  /** Fichier en cours d'envoi et avancement dans le lot. */
  uploadProgress?: { current: number; total: number; fileName: string } | null;
  /** Interrompt le lot ; les fichiers déjà envoyés sont conservés. */
  onCancelUpload?: () => void;
  onPickImage: () => void;
  onPickGallery: () => void;
  /** Ouvre la médiathèque pour insérer un asset existant. */
  onOpenMediaLibrary?: () => void;
  /** Insère un tableau 3×3 avec en-tête. */
  onInsertTable?: () => void;
  /** Ouvre la saisie d'une section Sources. */
  onOpenSources?: () => void;
  onAnnotation: () => void;
  onLink: () => void;
  onImageDetails: () => void;
}

/** `can()` lève une erreur si la commande n'existe pas (mode co-édition). */
function safeCan(run: () => boolean): boolean {
  try {
    return run();
  } catch {
    return true;
  }
}

/**
 * Barre d'outils horizontale. Elle passe en deux lignes sur petit écran
 * plutôt que de cacher des boutons derrière un défilement muet.
 */
export function EditorToolbar({
  editor,
  docked,
  isUploading,
  uploadCount,
  uploadProgress = null,
  onCancelUpload,
  onPickImage,
  onPickGallery,
  onOpenMediaLibrary,
  onInsertTable,
  onOpenSources,
  onAnnotation,
  onLink,
  onImageDetails,
}: EditorToolbarProps) {
  const MOD = useModKey();
  // Tiptap v3 ne re-rend plus à chaque transaction par défaut : lire
  // `editor.isActive()` pendant le rendu laissait la barre figée jusqu'au
  // prochain changement de document. `useEditorState` abonne la barre à la
  // sélection et aux marques : l'état suit le clic et le curseur.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const inCodeBlock = current.isActive('codeBlock');
      return {
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        link: current.isActive('link'),
        code: current.isActive('code'),
        h1: current.isActive('heading', { level: 1 }),
        h2: current.isActive('heading', { level: 2 }),
        h3: current.isActive('heading', { level: 3 }),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        blockquote: current.isActive('blockquote'),
        codeBlock: inCodeBlock,
        indent: Boolean(current.getAttributes('paragraph').indent),
        dropCap: Boolean(current.getAttributes('paragraph').dropCap),
        canIndentList: safeCan(() => current.can().sinkListItem('listItem')),
        canOutdentList: safeCan(() => current.can().liftListItem('listItem')),
        isParagraph: current.isActive('paragraph') && !inCodeBlock,
        annotation: current.isActive('annotationMark'),
        isImage: current.isActive('image'),
        isGalleryImage: current.isActive('galleryImage'),
        isTable: current.isActive('table'),
        canMoveGalleryLeft: safeCan(() => current.can().moveGalleryImage('left')),
        canMoveGalleryRight: safeCan(() => current.can().moveGalleryImage('right')),
        canRemoveGalleryImage: safeCan(() => current.can().removeGalleryImage()),
        hasPaywall: current.state.doc.content.content.some(
          (node) => node.type.name === 'paywallDivider'
        ),
        canUndo: safeCan(() => current.can().undo()),
        canRedo: safeCan(() => current.can().redo()),
        // Dans un bloc de code, les marques de texte ne s'appliquent pas.
        canFormat: !inCodeBlock,
      };
    },
  });

  // Une seule tabulation entre dans la barre ; les flèches parcourent les
  // boutons, Home/End vont aux extrémités (motif ARIA toolbar).
  const toolbarRef = React.useRef<HTMLDivElement>(null);
  const toolbarItems = React.useCallback(
    () =>
      Array.from(
        toolbarRef.current?.querySelectorAll<HTMLButtonElement>('[data-toolbar-item]') ?? []
      ),
    []
  );

  React.useEffect(() => {
    const items = toolbarItems();
    if (items.length === 0 || items.some((item) => item.tabIndex === 0)) return;
    items[0].tabIndex = 0;
  });

  const handleToolbarKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-toolbar-item]');
    if (!target) return;
    const items = toolbarItems();
    const next = nextToolbarIndex(items.indexOf(target), items.length, event.key);
    if (next === null) return;
    event.preventDefault();
    items.forEach((item, index) => {
      item.tabIndex = index === next ? 0 : -1;
    });
    items[next]?.focus();
  };

  const handleToolbarFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-toolbar-item]');
    if (!target) return;
    for (const item of toolbarItems()) item.tabIndex = item === target ? 0 : -1;
  };

  return (
    <TooltipProvider delay={450}>
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label={t`Mise en forme`}
        aria-orientation="horizontal"
        onKeyDown={handleToolbarKeyDown}
        onFocus={handleToolbarFocus}
        className={cn(
          'qoe-editor-toolbar sticky top-14 z-20 transition-all duration-300 py-1.5 px-2',
          docked
            ? 'bg-background/85 backdrop-blur-2xl border-x border-b border-border/80 dark:border-primary/25 rounded-2xl shadow-[0_16px_36px_-6px_rgba(0,0,0,0.18)]'
            : 'bg-card/60 backdrop-blur-md border border-border/40 rounded-2xl shadow-2xs'
        )}
      >
        <div className="flex flex-wrap items-center gap-y-1">
          <div role="group" aria-label={t`Historique`} className="flex items-center gap-0.5">
            <ToolbarButton
              onClick={() => editor.chain().focus().undo().run()}
              icon={<Undo2 className="h-3.5 w-3.5 stroke-2" />}
              label={t`Annuler`}
              shortcut={`${MOD}Z`}
              disabled={!state.canUndo}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().redo().run()}
              icon={<Redo2 className="h-3.5 w-3.5 stroke-2" />}
              label={t`Rétablir`}
              shortcut={`${MOD}⇧Z`}
              disabled={!state.canRedo}
            />
          </div>

          <Separator />

          <div role="group" aria-label={t`Style de texte`} className="flex items-center gap-0.5">
            <ToolbarButton
              active={state.bold}
              onClick={() => editor.chain().focus().toggleBold().run()}
              icon={<Bold className="h-3.5 w-3.5 stroke-2" />}
              label={t`Gras`}
              shortcut={`${MOD}B`}
              disabled={!state.canFormat}
            />
            <ToolbarButton
              active={state.italic}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              icon={<Italic className="h-3.5 w-3.5 stroke-2" />}
              label={t`Italique`}
              shortcut={`${MOD}I`}
              disabled={!state.canFormat}
            />
            <ToolbarButton
              active={state.underline}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              icon={<UnderlineIcon className="h-3.5 w-3.5 stroke-2" />}
              label={t`Souligné`}
              shortcut={`${MOD}U`}
              disabled={!state.canFormat}
            />
            <ToolbarButton
              active={state.strike}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              icon={<Strikethrough className="h-3.5 w-3.5 stroke-2" />}
              label={t`Barré`}
              shortcut={`${MOD}⇧S`}
              disabled={!state.canFormat}
            />
            <ToolbarButton
              active={state.code}
              onClick={() => editor.chain().focus().toggleCode().run()}
              icon={<Code2 className="h-3.5 w-3.5 stroke-2" />}
              label={t`Code en ligne`}
              shortcut={`${MOD}E`}
              disabled={!state.canFormat}
            />
            <ToolbarButton
              active={state.link}
              onClick={onLink}
              icon={<Link2 className="h-3.5 w-3.5 stroke-2" />}
              label={state.link ? t`Modifier le lien` : t`Ajouter un lien`}
              shortcut={`${MOD}K`}
            />
          </div>

          <Separator />

          <div role="group" aria-label={t`Niveau de titre`} className="flex items-center gap-0.5">
            <ToolbarButton
              active={state.h1}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              icon={<Heading1 className="h-3.5 w-3.5 stroke-2" />}
              label={t`Titre 1`}
              shortcut={`${MOD}⌥1`}
            />
            <ToolbarButton
              active={state.h2}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              icon={<Heading2 className="h-3.5 w-3.5 stroke-2" />}
              label={t`Titre 2`}
              shortcut={`${MOD}⌥2`}
            />
            <ToolbarButton
              active={state.h3}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              icon={<Heading3 className="h-3.5 w-3.5 stroke-2" />}
              label={t`Titre 3`}
              shortcut={`${MOD}⌥3`}
            />
          </div>

          <Separator />

          <div role="group" aria-label={t`Listes`} className="flex items-center gap-0.5">
            <ToolbarButton
              active={state.bulletList}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              icon={<List className="h-3.5 w-3.5 stroke-2" />}
              label={t`Liste à puces`}
              shortcut={`${MOD}⇧8`}
            />
            <ToolbarButton
              active={state.orderedList}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              icon={<ListOrdered className="h-3.5 w-3.5 stroke-2" />}
              label={t`Liste numérotée`}
              shortcut={`${MOD}⇧7`}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().sinkListItem('listItem').run()}
              icon={<IndentIncrease className="h-3.5 w-3.5 stroke-2" />}
              label={t`Imbriquer l'élément`}
              disabled={!state.canIndentList}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().liftListItem('listItem').run()}
              icon={<IndentDecrease className="h-3.5 w-3.5 stroke-2" />}
              label={t`Désimbriquer l'élément`}
              disabled={!state.canOutdentList}
            />
          </div>

          <Separator />

          <div role="group" aria-label={t`Blocs`} className="flex items-center gap-0.5">
            <ToolbarButton
              active={state.indent}
              onClick={() => editor.chain().focus().toggleParagraphIndent().run()}
              icon={<IndentIncrease className="h-3.5 w-3.5 stroke-2" />}
              label={t`Alinéa de première ligne`}
              shortcut={`${MOD}⌥A`}
              disabled={!state.isParagraph}
            />
            <ToolbarButton
              active={state.dropCap}
              onClick={() => editor.chain().focus().toggleDropCap().run()}
              icon={<CaseUpper className="h-3.5 w-3.5 stroke-2" />}
              label={t`Lettrine (grande initiale)`}
              disabled={!state.isParagraph}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().setHardBreak().run()}
              icon={<CornerDownLeft className="h-3.5 w-3.5 stroke-2" />}
              label={t`Saut de ligne`}
              shortcut="⇧⏎"
              disabled={!state.canFormat}
            />
            <ToolbarButton
              active={state.blockquote}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              icon={<Quote className="h-3.5 w-3.5 stroke-2" />}
              label={t`Citation`}
              shortcut={`${MOD}⇧B`}
            />
            <ToolbarButton
              active={state.codeBlock}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              icon={<Code className="h-3.5 w-3.5 stroke-2" />}
              label={t`Bloc de code`}
              shortcut={`${MOD}⌥C`}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
              icon={<Minus className="h-3.5 w-3.5 stroke-2" />}
              label={t`Séparateur`}
            />
          </div>

          <Separator />

          <div role="group" aria-label={t`Médias`} className="flex items-center gap-0.5">
            {isUploading && uploadProgress ? (
              <div
                role="status"
                aria-live="polite"
                title={t`Envoi de ${uploadProgress.fileName}`}
                className="mr-1 flex h-8 max-w-[190px] items-center gap-1.5 rounded-[10px] border border-border/60 bg-muted/40 pr-1 pl-2"
              >
                <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                <span className="shrink-0 text-[10px] font-medium tabular-nums text-foreground">
                  {uploadProgress.current}/{uploadProgress.total}
                </span>
                <span className="min-w-0 truncate text-[10px] text-muted-foreground">
                  {uploadProgress.fileName}
                </span>
                {onCancelUpload ? (
                  <Button
                    variant="ghost"
                    shape="icon"
                    onClick={onCancelUpload}
                    aria-label={t`Annuler l'envoi`}
                    className="size-6! shrink-0 rounded-md p-0 text-muted-foreground hover:bg-background hover:text-foreground [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
                  >
                    <X className="size-3.5!" />
                  </Button>
                ) : null}
              </div>
            ) : null}
            <ToolbarButton
              onClick={onPickImage}
              icon={
                isUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5 stroke-2" />
                )
              }
              label={
                isUploading && uploadCount > 0
                  ? t`Envoi en cours (${uploadCount})`
                  : t`Insérer une image`
              }
              disabled={isUploading}
            />
            {onOpenMediaLibrary ? (
              <ToolbarButton
                onClick={onOpenMediaLibrary}
                icon={<Library className="h-3.5 w-3.5 stroke-2" />}
                label={t`Insérer depuis la médiathèque`}
                disabled={isUploading}
              />
            ) : null}
            <ToolbarButton
              onClick={onPickGallery}
              icon={<Images className="h-3.5 w-3.5 stroke-2" />}
              label={t`Insérer une galerie`}
              disabled={isUploading}
            />
            {onInsertTable ? (
              <>
                <ToolbarButton
                  onClick={onInsertTable}
                  icon={<Table2 className="h-3.5 w-3.5 stroke-2" />}
                  label={t`Insérer un tableau`}
                />
                {state.isTable ? (
                  <>
                    <ToolbarButton
                      onClick={() => editor.chain().focus().addRowAfter().run()}
                      icon={<Plus className="h-3.5 w-3.5 stroke-2" />}
                      label={t`Ajouter une ligne`}
                    />
                    <ToolbarButton
                      onClick={() => editor.chain().focus().addColumnAfter().run()}
                      icon={<Plus className="h-3.5 w-3.5 stroke-2" />}
                      label={t`Ajouter une colonne`}
                    />
                    <ToolbarButton
                      onClick={() => editor.chain().focus().deleteTable().run()}
                      icon={<Trash2 className="h-3.5 w-3.5 stroke-2" />}
                      label={t`Supprimer le tableau`}
                    />
                  </>
                ) : null}
              </>
            ) : null}
            {onOpenSources ? (
              <ToolbarButton
                onClick={onOpenSources}
                icon={<BookMarked className="h-3.5 w-3.5 stroke-2" />}
                label={t`Insérer des notes et sources`}
              />
            ) : null}
            <ToolbarButton
              onClick={onImageDetails}
              icon={<TextQuote className="h-3.5 w-3.5 stroke-2" />}
              label={
                state.isGalleryImage
                  ? t`Texte alternatif de l'image`
                  : state.isImage
                    ? t`Légende et crédit de l'image`
                    : t`Sélectionnez une image pour renseigner sa légende.`
              }
              disabled={!state.isImage && !state.isGalleryImage}
            />
            {state.isGalleryImage && (
              <>
                <ToolbarButton
                  onClick={() => editor.chain().focus().moveGalleryImage('left').run()}
                  icon={<ArrowLeft className="h-3.5 w-3.5 stroke-2" />}
                  label={t`Déplacer l'image vers la gauche`}
                  disabled={!state.canMoveGalleryLeft}
                />
                <ToolbarButton
                  onClick={() => editor.chain().focus().moveGalleryImage('right').run()}
                  icon={<ArrowRight className="h-3.5 w-3.5 stroke-2" />}
                  label={t`Déplacer l'image vers la droite`}
                  disabled={!state.canMoveGalleryRight}
                />
                <ToolbarButton
                  onClick={() => editor.chain().focus().removeGalleryImage().run()}
                  icon={<Trash2 className="h-3.5 w-3.5 stroke-2" />}
                  label={t`Retirer l'image de la galerie`}
                  disabled={!state.canRemoveGalleryImage}
                />
              </>
            )}
          </div>

          <Separator />

          <div role="group" aria-label={t`Annotations`} className="flex items-center gap-0.5">
            <ToolbarButton
              active={state.annotation}
              onClick={onAnnotation}
              icon={<Highlighter className="h-3.5 w-3.5 stroke-2" />}
              label={state.annotation ? t`Modifier la note d'auteur` : t`Ajouter une note d'auteur`}
              shortcut={`${MOD}⇧A`}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
              icon={<Eraser className="h-3.5 w-3.5 stroke-2" />}
              label={t`Effacer la mise en forme`}
              disabled={!state.canFormat}
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().setPaywallDivider().run()}
              icon={<Lock className="h-3.5 w-3.5 stroke-2" />}
              label={
                state.hasPaywall
                  ? t`Une limite Paywall est déjà placée`
                  : t`Insérer la limite Paywall`
              }
              disabled={state.hasPaywall}
            />
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
