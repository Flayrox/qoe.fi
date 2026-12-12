'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Image from '@tiptap/extension-image';
import { PaywallDivider } from '../extensions/PaywallDivider';
import { useDebounce } from 'use-debounce';
import {
  Bold,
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
  Undo2,
  Redo2,
  Save,
  Globe,
  Lock,
  ArrowLeft,
  ImageIcon,
  Loader2,
  Check,
  Send,
  Unlock,
} from 'lucide-react';
import { cn } from '@qoe/utils';
import { toast } from '@qoe/ui/toast';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import {
  ImageEditorDialog,
  type ImageEditorPreset,
  type ImageEditorResult,
} from '@qoe/ui/ui/ImageEditorDialog';

const ADMIN_ARTICLE_IMAGE_PRESET: ImageEditorPreset = {
  id: 'article-body',
  label: 'Article',
  aspect: 16 / 9,
  width: 1600,
  height: 900,
};

export interface EditorProps {
  initialTitle?: string;
  initialSlug?: string;
  initialContent?: string;
  initialPublished?: boolean;
  initialIsPremium?: boolean;
  isSaving?: boolean;
  onSave: (data: {
    title: string;
    content: string;
    slug: string;
    published: boolean;
    isPremium: boolean;
  }) => Promise<void>;
  onBack?: () => void;
}

export function Editor({
  initialTitle = '',
  initialSlug = '',
  initialContent = '',
  initialPublished = false,
  initialIsPremium = false,
  isSaving = false,
  onSave,
  onBack,
}: EditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [slug, setSlug] = useState(initialSlug);
  const [published, setPublished] = useState(initialPublished);
  const [isPremium, setIsPremium] = useState(initialIsPremium);
  const [error, setError] = useState<string | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [pendingImage, setPendingImage] = useState<{ file: File; src: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isFirstRender = useRef(true);

  const pendingImageSrc = pendingImage?.src;
  useEffect(() => {
    if (!pendingImageSrc) return;
    return () => URL.revokeObjectURL(pendingImageSrc);
  }, [pendingImageSrc]);

  const openImageEditor = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file');
      return;
    }
    setError(null);
    setPendingImage({ file, src: URL.createObjectURL(file) });
  }, []);

  const [debouncedTitle] = useDebounce(title, 2000);
  const [debouncedSlug] = useDebounce(slug, 2000);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      PaywallDivider,
      Image.configure({
        HTMLAttributes: {
          class: 'rounded-xl shadow-md border border-border my-8 max-w-full h-auto',
        },
      }),
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class:
          'prose prose-zinc dark:prose-invert max-w-none focus:outline-none min-h-[400px] text-lg font-serif leading-relaxed placeholder:text-muted-foreground',
      },
      handleDrop: (view, event, slice, moved) => {
        if (
          !moved &&
          event.dataTransfer &&
          event.dataTransfer.files &&
          event.dataTransfer.files[0]
        ) {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          openImageEditor(file);
          return true;
        }
        return false;
      },
    },
  });

  useEffect(() => {
    if (!initialSlug && title && !slug) {
      const generated = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      setSlug(generated);
    }
  }, [title, initialSlug, slug]);

  const editorContent = editor?.getHTML() || '';
  const [debouncedContent] = useDebounce(editorContent, 2000);

  const performAutoSave = useCallback(async () => {
    if (!editor || isAutoSaving || isSaving) return;

    try {
      setIsAutoSaving(true);
      setError(null);

      await onSave({
        title: debouncedTitle,
        content: debouncedContent,
        slug: debouncedSlug,
        published,
        isPremium,
      });

      setLastSaved(new Date());
    } catch (err: unknown) {
      console.error('Auto-save failed:', err);
    } finally {
      setIsAutoSaving(false);
    }
  }, [
    editor,
    isAutoSaving,
    isSaving,
    debouncedTitle,
    debouncedContent,
    debouncedSlug,
    published,
    isPremium,
    onSave,
  ]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (!debouncedTitle.trim() || !debouncedSlug.trim()) {
      return;
    }

    const hasChanges =
      debouncedTitle !== initialTitle ||
      debouncedSlug !== initialSlug ||
      debouncedContent !== initialContent;

    if (hasChanges) {
      performAutoSave();
    }
  }, [
    debouncedTitle,
    debouncedSlug,
    debouncedContent,
    initialContent,
    initialSlug,
    initialTitle,
    performAutoSave,
  ]);

  const uploadPreparedImage = async (file: File) => {
    if (!editor) return;

    try {
      setIsUploading(true);
      setError(null);

      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/articles/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to upload image');
      }

      editor.chain().focus().setImage({ src: data.url }).run();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred while uploading the image');
    } finally {
      setIsUploading(false);
    }
  };

  const handleEditorApply = async ({ file }: ImageEditorResult) => {
    setPendingImage(null);
    await uploadPreparedImage(file);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      openImageEditor(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  if (!editor) {
    return null;
  }

  // L'état sauvegardé est passé explicitement : une bascule qui appelle
  // `setX(!x)` puis sauvegarde relisait la valeur capturée à la génération
  // précédente et enregistrait l'état d'avant le clic.
  const saveArticle = async (next: { published: boolean; isPremium: boolean }) => {
    if (!title.trim()) {
      setError('Un titre est requis');
      return;
    }

    try {
      setError(null);
      const htmlContent = editor.getHTML();
      // Ensure slug is generated if missing
      let finalSlug = slug;
      if (!finalSlug) {
        finalSlug = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)+/g, '');
        setSlug(finalSlug);
      }

      await onSave({
        title,
        content: htmlContent,
        slug: finalSlug,
        ...next,
      });
      setLastSaved(new Date());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible');
    }
  };

  const handleManualSave = () => saveArticle({ published, isPremium });

  const togglePublished = () => {
    const next = !published;
    setPublished(next);
    void saveArticle({ published: next, isPremium });
  };

  const togglePremium = () => {
    const next = !isPremium;
    setIsPremium(next);
    void saveArticle({ published, isPremium: next });
  };

  const handlePublishAndEmail = async () => {
    if (!title.trim()) {
      setError('Un titre est requis avant l’envoi');
      return;
    }
    setPublished(true);
    await saveArticle({ published: true, isPremium });
    toast.success(
      'Article enregistré et publié. La diffusion e-mail de la newsletter n’est pas encore active.'
    );
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button
              size="auto"
              spacing="md"
              variant="outline"
              onClick={onBack}
              className="h-9 w-9 rounded-lg flex items-center justify-center border border-border bg-muted/50 hover:bg-secondary hover:text-foreground text-muted-foreground transition-colors cursor-pointer"
              iconSize="md"
            >
              <ArrowLeft />
            </Button>
          )}
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground font-sans flex items-center gap-2">
              {initialTitle ? 'Edit Article' : 'New Masterpiece'}
              {(isSaving || isAutoSaving) && (
                <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />
              )}
              {lastSaved && !isSaving && !isAutoSaving && (
                <span className="type-size-micro font-normal text-muted-foreground flex items-center gap-1">
                  <Check className="w-3 h-3 text-success-text" /> Saved{' '}
                  {lastSaved.toLocaleTimeString()}
                </span>
              )}
            </h2>
            <p className="text-xs text-muted-foreground font-sans">
              Drafting a new sovereign voice
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Premium Toggle */}
          <Button
            variant="outline"
            size="auto"
            spacing="md"
            onClick={togglePremium}
            className={cn(
              'h-9 rounded-lg flex items-center border border-border font-sans text-xs font-medium transition-colors cursor-pointer',
              isPremium
                ? 'bg-highlight/10 border-highlight/80 text-highlight hover:bg-highlight/20'
                : 'bg-muted text-muted-foreground hover:bg-secondary leading-[16px] justify-normal py-0'
            )}
            title="Premium content will be hidden behind a paywall"
            iconSize="sm"
          >
            {isPremium ? (
              <>
                <Lock />
                Premium
              </>
            ) : (
              <>
                <Unlock />
                Free
              </>
            )}
          </Button>

          <div className="w-[1px] h-6 bg-border mx-1"></div>

          {/* Published Toggle */}
          <Button
            variant="outline"
            size="auto"
            spacing="md"
            onClick={togglePublished}
            className={cn(
              'h-9 rounded-lg flex items-center border border-border font-sans text-xs font-medium transition-colors cursor-pointer',
              published
                ? 'bg-success/10 border-success/80 text-success-text hover:bg-success/20'
                : 'bg-muted text-muted-foreground hover:bg-secondary leading-[16px] justify-normal py-0'
            )}
            iconSize="sm"
          >
            {published ? (
              <>
                <Globe />
                Published
              </>
            ) : (
              <>
                <Lock />
                Draft
              </>
            )}
          </Button>

          {/* Send Email Newsletter */}
          <Button
            variant="outline"
            size="auto"
            onClick={handlePublishAndEmail}
            spacing="lg"
            className="h-9 rounded-lg flex items-center border border-neural-blue/50 bg-neural-blue/10 text-neural-blue hover:bg-neural-blue/20 font-sans text-xs font-medium transition-colors cursor-pointer leading-[16px] whitespace-normal justify-normal py-0"
            title="Publish and email to subscribers"
            iconSize="sm"
          >
            <Send />
            <span className="hidden sm:inline">Dispatch</span>
          </Button>

          {/* Save Button */}
          <Button
            variant="solid"
            size="auto"
            onClick={handleManualSave}
            disabled={isSaving || isAutoSaving}
            spacing="lg"
            className="h-9 bg-foreground text-background font-sans text-xs font-semibold rounded-lg flex items-center hover:bg-foreground/80 transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer leading-[16px] whitespace-normal justify-normal py-0"
            iconSize="sm"
          >
            <Save />
            <span className="hidden sm:inline">
              {isSaving || isAutoSaving ? 'Saving...' : 'Save Changes'}
            </span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="bg-destructive/30 border border-destructive/50 text-destructive-text p-4 tabular-nums text-xs rounded-lg">
          {error}
        </div>
      )}

      {/* Editor Surface */}
      <div className="grid gap-6">
        {/* Title & Slug Group */}
        <div className="space-y-4 bg-card p-6 border border-border rounded-xl shadow-lg">
          <div className="space-y-1">
            <label className="text-xs uppercase tracking-wider text-muted-foreground font-sans font-semibold">
              Article Title
            </label>
            <Input
              size="auto"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="The sovereign manifestation of independent media..."
              spacing="md"
              className="w-full bg-muted/30 border border-border rounded-lg py-3 text-lg font-bold font-sans text-foreground focus:outline-none focus:border-foreground placeholder:text-muted-foreground transition-colors leading-[28px]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs uppercase tracking-wider text-muted-foreground font-sans font-semibold">
              Slug Identifier
            </label>
            <Input
              size="auto"
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'))}
              placeholder="e.g. sovereign-manifesto"
              spacing="md"
              className="w-full bg-muted/10 border border-border rounded-lg py-3 text-sm tabular-nums text-muted-foreground focus:outline-none focus:border-foreground focus:text-foreground transition-colors leading-[20px]"
            />
          </div>
        </div>

        {/* Toolbar & Text Body */}
        <div className="flex flex-col bg-card border border-border rounded-xl shadow-lg overflow-hidden">
          {/* Formatting Toolbar */}
          <div className="flex flex-wrap items-center gap-1 p-2 bg-muted/50 backdrop-blur-sm border-b border-border sticky top-0 z-raised">
            {/* Inline styles */}
            <ToolbarButton
              active={editor.isActive('bold')}
              onClick={() => editor.chain().focus().toggleBold().run()}
              icon={<Bold className="h-3.5 w-3.5" />}
              tooltip="Bold"
            />
            <ToolbarButton
              active={editor.isActive('italic')}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              icon={<Italic className="h-3.5 w-3.5" />}
              tooltip="Italic"
            />
            <ToolbarButton
              active={editor.isActive('underline')}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              icon={<UnderlineIcon className="h-3.5 w-3.5" />}
              tooltip="Underline"
            />
            <ToolbarButton
              active={editor.isActive('strike')}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              icon={<Strikethrough className="h-3.5 w-3.5" />}
              tooltip="Strike"
            />

            <div className="h-5 w-[1px] bg-border mx-1" />

            {/* Headers */}
            <ToolbarButton
              active={editor.isActive('heading', { level: 1 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              icon={<Heading1 className="h-3.5 w-3.5" />}
              tooltip="H1"
            />
            <ToolbarButton
              active={editor.isActive('heading', { level: 2 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              icon={<Heading2 className="h-3.5 w-3.5" />}
              tooltip="H2"
            />
            <ToolbarButton
              active={editor.isActive('heading', { level: 3 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              icon={<Heading3 className="h-3.5 w-3.5" />}
              tooltip="H3"
            />

            <div className="h-5 w-[1px] bg-border mx-1" />

            {/* Lists */}
            <ToolbarButton
              active={editor.isActive('bulletList')}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              icon={<List className="h-3.5 w-3.5" />}
              tooltip="Bullet List"
            />
            <ToolbarButton
              active={editor.isActive('orderedList')}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              icon={<ListOrdered className="h-3.5 w-3.5" />}
              tooltip="Ordered List"
            />

            <div className="h-5 w-[1px] bg-border mx-1" />

            {/* Block formats */}
            <ToolbarButton
              active={editor.isActive('blockquote')}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              icon={<Quote className="h-3.5 w-3.5" />}
              tooltip="Blockquote"
            />
            <ToolbarButton
              active={editor.isActive('codeBlock')}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              icon={<Code className="h-3.5 w-3.5" />}
              tooltip="Code Block"
            />

            <div className="h-5 w-[1px] bg-border mx-1" />

            <ToolbarButton
              onClick={() => editor.chain().focus().setPaywallDivider().run()}
              icon={<Lock className="h-3.5 w-3.5 text-highlight" />}
              tooltip="Insert Paywall Cut"
            />

            <div className="h-5 w-[1px] bg-border mx-1" />

            {/* Media */}
            <Input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*"
              className="hidden"
            />
            <ToolbarButton
              onClick={() => fileInputRef.current?.click()}
              icon={
                isUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5" />
                )
              }
              tooltip="Insert Image"
              disabled={isUploading}
            />

            <div className="h-5 w-[1px] bg-border mx-1" />

            {/* History */}
            <ToolbarButton
              onClick={() => editor.chain().focus().undo().run()}
              icon={<Undo2 className="h-3.5 w-3.5" />}
              tooltip="Undo"
            />
            <ToolbarButton
              onClick={() => editor.chain().focus().redo().run()}
              icon={<Redo2 className="h-3.5 w-3.5" />}
              tooltip="Redo"
            />
          </div>

          {/* Tiptap content area */}
          <div className="p-6 md:p-8 bg-card font-serif min-h-[450px]">
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>

      <ImageEditorDialog
        open={Boolean(pendingImage)}
        onOpenChange={(open) => {
          if (!open) setPendingImage(null);
        }}
        src={pendingImage?.src ?? null}
        fileName={pendingImage?.file.name ?? null}
        presets={[ADMIN_ARTICLE_IMAGE_PRESET]}
        initialPresetId={ADMIN_ARTICLE_IMAGE_PRESET.id}
        onApply={handleEditorApply}
      />
    </div>
  );
}

interface ToolbarButtonProps {
  active?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  tooltip: string;
  disabled?: boolean;
}

function ToolbarButton({ active, onClick, icon, tooltip, disabled }: ToolbarButtonProps) {
  return (
    <Button
      variant="ghost"
      size="auto"
      spacing="sm"
      type="button"
      onClick={onClick}
      title={tooltip}
      disabled={disabled}
      className={cn(
        ' ',
        'hover:bg-transparent h-8 w-8 flex items-center justify-center rounded-md transition-colors font-sans text-sm cursor-pointer ',
        active
          ? 'bg-foreground text-background font-medium'
          : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
        disabled && 'opacity-50 cursor-not-allowed leading-[20px] '
      )}
    >
      {icon}
    </Button>
  );
}
