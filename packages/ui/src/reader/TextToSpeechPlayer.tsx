'use client';

import React, { useEffect } from 'react';
import { t } from '@lingui/core/macro';
import { Volume2, Lock } from 'lucide-react';
import { toast } from '@qoe/ui/toast';
import { cn } from '@qoe/utils/cn';
import { useTextToSpeech, TextToSpeechProvider } from './TextToSpeechContext';
import { Button } from '../primitives/button/button';

export interface TextToSpeechPlayerProps {
  articleTitle: string;
  articleCoverUrl?: string | null;
  authorName?: string | null;
  articleContentSelector?: string;
  lang?: string;
  className?: string;
  /** Gate Plus (fiche P1) : verrouillé = cadenas + onLockedClick (le parent
   * affiche l'upsell — le moteur reste neutre, pas de vente de vent ici). */
  locked?: boolean;
  onLockedClick?: () => void;
}

export function TextToSpeechPlayer(props: TextToSpeechPlayerProps) {
  const tts = useTextToSpeech();

  if (!tts) {
    return (
      <TextToSpeechProvider
        initialMetadata={{
          title: props.articleTitle,
          coverUrl: props.articleCoverUrl,
          authorName: props.authorName,
          contentSelector: props.articleContentSelector,
        }}
      >
        <TextToSpeechPlayerInner {...props} />
      </TextToSpeechProvider>
    );
  }

  return <TextToSpeechPlayerInner {...props} />;
}

function TextToSpeechPlayerInner({
  articleTitle,
  articleCoverUrl,
  authorName,
  articleContentSelector = '#article-content',
  className = '',
  locked = false,
  onLockedClick,
}: TextToSpeechPlayerProps) {
  const tts = useTextToSpeech()!;

  const setMetadata = tts.setMetadata;

  // Enregistre les métadonnées de l'article uniquement si elles ont changé
  useEffect(() => {
    if (
      articleTitle &&
      (tts.articleTitle !== articleTitle ||
        tts.articleCoverUrl !== (articleCoverUrl || null) ||
        tts.authorName !== (authorName || null))
    ) {
      setMetadata({
        title: articleTitle,
        coverUrl: articleCoverUrl,
        authorName,
        contentSelector: articleContentSelector,
      });
    }
  }, [
    setMetadata,
    articleTitle,
    articleCoverUrl,
    authorName,
    articleContentSelector,
    tts.articleTitle,
    tts.articleCoverUrl,
    tts.authorName,
  ]);

  const handleToggle = () => {
    // Gate Plus AVANT tout (fiche P1) : verrouillé = pas de lecture, le
    // parent explique (upsell informatif — pas de vente de vent).
    if (locked) {
      onLockedClick?.();
      return;
    }
    if (!tts) {
      toast.error(t`La synthèse vocale n'est pas initialisée.`);
      return;
    }
    if (!tts.isSupported) {
      toast.error(t`La synthèse vocale n'est pas supportée sur ce navigateur.`);
      return;
    }
    if (tts.isPlaying || tts.isOpen) {
      tts.closePlayer();
    } else {
      tts.openAndPlay();
    }
  };

  const isPlaying = tts.isPlaying;

  return (
    <Button
      type="button"
      variant="link"
      onClick={handleToggle}
      className={cn(
        'gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-xs select-none font-sans',
        isPlaying
          ? 'qoe-audio-btn-active hover:opacity-90'
          : 'border-border/60 bg-background/90 hover:bg-muted/80 text-foreground',
        className
      )}
      title={
        locked
          ? t`Écoute réservée aux abonnés Plus`
          : isPlaying
            ? t`Arrêter la lecture audio`
            : t`Écouter l'article`
      }
    >
      {locked ? (
        <>
          <Lock className="w-3.5 h-3.5 text-muted-foreground" />
          <span>{t`Écouter`}</span>
        </>
      ) : isPlaying ? (
        <>
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full qoe-audio-dot-ping opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 qoe-audio-dot" />
          </span>
          <Volume2 className="w-3.5 h-3.5 qoe-audio-icon animate-pulse" />
          <span>{t`Arrêter`}</span>
        </>
      ) : (
        <>
          <Volume2 className="w-3.5 h-3.5 text-primary" />
          <span>{t`Écouter`}</span>
        </>
      )}
    </Button>
  );
}
