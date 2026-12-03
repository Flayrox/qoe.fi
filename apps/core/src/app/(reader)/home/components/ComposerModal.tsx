'use client';

import React, { useState } from 'react';
import { t } from '@lingui/core/macro';
import { X } from 'lucide-react';
import { Dialog, DialogContent } from '@qoe/ui';
import { ThoughtComposer, type ComposedPost } from './ThoughtComposer';
import { ThoughtReplyModal } from './ThoughtReplyModal';
import { LOCAL_THREAD_DRAFT_KEY } from './composer-drafts';
import type { ThoughtData } from '@/components/social/ThoughtCard';
import type { QuotedArticleData } from '@qoe/ui/social';
import type { DbUser } from './ThoughtComposer';
import { Button } from '@qoe/ui/button';

interface ComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  dbUser: DbUser | null;
  tagsList?: string[];
  quotedThought?: ThoughtData | null;
  replyToThought?: ThoughtData | null;
  quotedArticle?: QuotedArticleData | null;
  quotedExcerpt?: string | null;
  initialText?: string;
  initialMode?: 'thought' | 'article';
  onPostCreated?: (post: ComposedPost) => void;
  onLoginRequired?: () => void;
}

export function ComposerModal({
  isOpen,
  onClose,
  dbUser,
  tagsList = [],
  quotedThought = null,
  replyToThought = null,
  quotedArticle = null,
  quotedExcerpt = null,
  initialText = '',
  onPostCreated,
  onLoginRequired,
}: ComposerModalProps) {
  const [hasUnsavedContent, setHasUnsavedContent] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  const requestClose = () => {
    if (hasUnsavedContent) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  };

  const handleDiscardAndClose = () => {
    localStorage.removeItem('qoe_thought_draft');
    localStorage.removeItem('qoe_micro_post_draft');
    localStorage.removeItem(LOCAL_THREAD_DRAFT_KEY);
    setHasUnsavedContent(false);
    setConfirmCloseOpen(false);
    onClose();
  };

  const handleKeepDraftAndClose = () => {
    setConfirmCloseOpen(false);
    onClose();
  };

  // If replying to a specific thought, render dedicated Twitter/Bluesky-style ThoughtReplyModal
  if (replyToThought) {
    return (
      <ThoughtReplyModal
        isOpen={isOpen}
        onClose={onClose}
        parentThought={replyToThought}
        dbUser={dbUser}
        tagsList={tagsList}
        onReplyCreated={onPostCreated}
        onLoginRequired={onLoginRequired}
      />
    );
  }

  // Regular New Post Modal (Centered Dialog on Desktop, Bottom Sheet on Mobile)
  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && requestClose()}>
        <DialogContent
          showCloseButton={false}
          className="max-w-xl p-5 bg-card border border-border/60 text-card-foreground rounded-2xl shadow-2xl font-sans"
        >
          {/* Modal Header Bar */}
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-border/40">
            <span className="text-sm font-semibold tracking-tight text-foreground">
              {t`Nouvelle pensée`}
            </span>

            <Button
              variant="ghost"
              shape="icon"
              onClick={requestClose}
              className="rounded-xl p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground h-auto! [font-size:inherit]! leading-[inherit]! [font-weight:inherit]! whitespace-normal! justify-normal inline-block "
              aria-label={t`Fermer`}
            >
              <X className="w-4! h-4!" />
            </Button>
          </div>

          {/* Unified Core Composer */}
          <ThoughtComposer
            dbUser={dbUser}
            tagsList={tagsList}
            quotedThought={quotedThought}
            quotedArticle={quotedArticle}
            quotedExcerpt={quotedExcerpt}
            initialText={initialText}
            onDirtyChange={setHasUnsavedContent}
            onPostCreated={(post) => {
              setHasUnsavedContent(false);
              if (onPostCreated) onPostCreated(post);
              onClose();
            }}
            onLoginRequired={() => {
              setHasUnsavedContent(false);
              onClose();
              if (onLoginRequired) onLoginRequired();
            }}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <DialogContent
          showCloseButton={false}
          className="max-w-sm p-5 bg-card border border-border/60 text-card-foreground rounded-2xl shadow-2xl font-sans"
        >
          <h3 className="text-sm font-semibold text-foreground">{t`Quitter sans publier ?`}</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            {t`Vous pouvez conserver votre texte en brouillon pour le reprendre plus tard, ou le supprimer définitivement.`}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button variant="soft" tone="neutral" onClick={handleKeepDraftAndClose}>
              {t`Garder en brouillon`}
            </Button>
            <Button variant="solid" tone="danger" onClick={handleDiscardAndClose}>
              {t`Supprimer`}
            </Button>
            <Button variant="ghost" tone="neutral" onClick={() => setConfirmCloseOpen(false)}>
              {t`Continuer à écrire`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
