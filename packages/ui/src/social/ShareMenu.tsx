'use client';

import React, { useState } from 'react';
import { t } from '@lingui/core/macro';
import { MessageCircle, Link as LinkIcon, Share2 } from 'lucide-react';
import { toast } from '@qoe/ui/toast';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { useFeatureAnnouncement } from '../ui/feature-interstitial';
import { cn } from '@qoe/utils/cn';
import { getThoughtUrl, getMainAppUrl } from '@qoe/config';
import { Button } from '../primitives/button/button';

export interface ShareMenuProps {
  url?: string;
  title?: string;
  text?: string;
  type?: 'post' | 'article' | 'profile';
  authorHandle?: string;
  id?: string;
  onSendViaChat?: () => void;
  onShare?: (e: React.MouseEvent) => void;
  trigger?: React.ReactElement;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

export function ShareMenu({
  url,
  title,
  text,
  type = 'post',
  authorHandle,
  id,
  onSendViaChat,
  onShare,
  trigger,
  align = 'end',
  side = 'top',
  className,
}: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const announcement = useFeatureAnnouncement();

  const resolveUrl = () => {
    if (url) return url;
    if (typeof window === 'undefined') return '';
    const host = window.location.host;
    const mainAppUrl = getMainAppUrl(host);

    if (type === 'article') {
      if (authorHandle && id) {
        const cleanHandle = authorHandle.replace(/^@/, '');
        return `${mainAppUrl}/${encodeURIComponent(cleanHandle)}/a/${encodeURIComponent(id)}`;
      }
      if (id) {
        return `${mainAppUrl}/a/${encodeURIComponent(id)}`;
      }
      return window.location.href;
    }

    if (type === 'profile') {
      // `id` est un UUID de compte, pas un handle : sans pseudo public on
      // partage la page courante plutôt qu'une route de profil inventée.
      if (!authorHandle) return window.location.href;
      const cleanHandle = authorHandle.replace(/^@/, '');
      return `${mainAppUrl}/${encodeURIComponent(cleanHandle)}`;
    }

    // Sans auteur, aucune URL de pensée canonique : partager la page courante
    // vaut mieux qu'un `/auteur/thought/…` inventé.
    return authorHandle && id ? getThoughtUrl(authorHandle, id, { host }) : window.location.href;
  };

  const handleCopyLink = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);

    if (onShare) {
      onShare(e);
      return;
    }

    const shareUrl = resolveUrl();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
        toast.success(t`Lien copié dans le presse-papier !`);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = shareUrl;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        toast.success(t`Lien copié dans le presse-papier !`);
      }
    } catch {
      toast.error(t`Impossible de copier le lien.`);
    }
  };

  const handleSendViaChat = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);

    if (onSendViaChat) {
      onSendViaChat();
    } else {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('open-chat-share', {
            detail: {
              type,
              id,
              url: resolveUrl(),
              title,
            },
          })
        );
      }
      announcement.open('direct-messages');
    }
  };

  const handleNativeShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);

    const shareUrl = resolveUrl();
    const shareData = {
      title: title || (type === 'article' ? t`Article sur Qoe` : t`Pensée sur Qoe`),
      text: text || '',
      url: shareUrl,
    };

    if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.(shareData)) {
      try {
        await navigator.share(shareData);
      } catch (err: unknown) {
        // Ignorer l'annulation par l'utilisateur (AbortError)
        if ((err as Error)?.name !== 'AbortError') {
          handleCopyLink(e);
        }
      }
    } else {
      // Fallback copie
      handleCopyLink(e);
    }
  };

  const defaultTrigger = (
    <Button
      type="button"
      variant="link"
      iconSize="md"
      onClick={(e) => e.stopPropagation()}
      className={cn('gap-1.5 text-muted-foreground hover:text-foreground group/share', className)}
      title={t`Partager`}
      aria-label={t`Partager`}
    >
      <Share2 className="transition-transform group-hover/share:scale-110" />
    </Button>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger || defaultTrigger} />
      <PopoverContent
        align={align}
        side={side}
        className="w-56 p-1.5 bg-popover/95 backdrop-blur-xl border border-border/40 shadow-2xl rounded-2xl font-sans z-modal"
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        <Button
          type="button"
          variant="link"
          block
          onClick={handleSendViaChat}
          iconSize="md"
          className="justify-start gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted/80"
        >
          <MessageCircle className="text-foreground" />
          <span>{t`Envoyer via Chat`}</span>
        </Button>

        <Button
          type="button"
          variant="link"
          block
          onClick={handleCopyLink}
          iconSize="md"
          className="justify-start gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted/80"
        >
          <LinkIcon className="text-foreground" />
          <span>{t`Copier le lien`}</span>
        </Button>

        <Button
          type="button"
          variant="link"
          block
          onClick={handleNativeShare}
          iconSize="md"
          className="justify-start gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-foreground hover:bg-muted/80"
        >
          <Share2 className="text-foreground" />
          <span>
            {type === 'article' ? t`Partager l'article via ...` : t`Partager le post via ...`}
          </span>
        </Button>
      </PopoverContent>
    </Popover>
  );
}
