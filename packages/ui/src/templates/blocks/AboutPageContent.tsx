'use client';

// =====================================================================
// AboutPageContent.tsx — Moteur de Page À Propos Personnalisable
// =====================================================================
// Standard Qoefi :
// 1. Conteneur centré compact (max-w-[624px])
// 2. Titre éditorial avec bouton d'ancre cliquable (copie du lien)
// 3. Corps éditorial rédigé (comme un article complet) ou récit de secours
// 4. Widget d'abonnement inline compact (capture email directe)
// 5. Illustration / Couverture légendée avec boutons Plein écran & Partage
// 6. Blocs réassurance éditoriale ("Dans votre boîte mail", "Communauté")
// 7. Section People (Équipe / Contributeurs) intégrée
// =====================================================================

import React, { useState } from 'react';
import { Link as LinkIcon, Check, Loader2, Mail, MessageSquare, Maximize2 } from 'lucide-react';
import { cn } from '@qoe/utils';
import { PeopleSection } from './PeopleSection';
import { SafeImage } from '../../SafeImage';
import { Button } from '../../primitives/button/button';
import { Input } from '../../primitives/input/input';
import { sanitizeArticleHtml } from '../../security/article-html';
import { subscribeToNewsletterAction } from '@qoe/sdk/actions/tenant';
import type { TemplatePublisherContext, TemplateTeamMember } from '../schema';

export interface AboutCustomConfig {
  title?: string;
  manifestoHtml?: string;
  manifestoMarkdown?: string;
  captionedImageUrl?: string | null;
  imageCaption?: string | null;
  showSubscribeWidget?: boolean;
  showNewsletterReassurance?: boolean;
  showCommunitySection?: boolean;
  peopleTitle?: string;
}

export interface AboutPageContentProps {
  publisher: TemplatePublisherContext;
  members?: TemplateTeamMember[];
  domain?: string;
  customConfig?: AboutCustomConfig;
  articleContent?: string | null;
  articleTitle?: string | null;
  className?: string;
}

export function AboutPageContent({
  publisher,
  members,
  customConfig,
  articleContent,
  articleTitle,
  className,
}: AboutPageContentProps) {
  const [email, setEmail] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);

  // Fusion des configurations personnalisées (props OU publication.siteOptions.about)
  const siteOptionsAbout = (publisher.siteOptions?.about as AboutCustomConfig | undefined) || {};
  const config: AboutCustomConfig = {
    title:
      customConfig?.title ||
      articleTitle ||
      siteOptionsAbout.title ||
      `À propos de ${publisher.name || 'la publication'}`,
    captionedImageUrl:
      customConfig?.captionedImageUrl ??
      siteOptionsAbout.captionedImageUrl ??
      publisher.headerImageUrl ??
      null,
    imageCaption:
      customConfig?.imageCaption ??
      siteOptionsAbout.imageCaption ??
      (publisher.heroText ? `${publisher.name} — ${publisher.heroText}` : null),
    showSubscribeWidget:
      customConfig?.showSubscribeWidget ?? siteOptionsAbout.showSubscribeWidget ?? true,
    showNewsletterReassurance:
      customConfig?.showNewsletterReassurance ?? siteOptionsAbout.showNewsletterReassurance ?? true,
    showCommunitySection:
      customConfig?.showCommunitySection ?? siteOptionsAbout.showCommunitySection ?? true,
    peopleTitle:
      customConfig?.peopleTitle || siteOptionsAbout.peopleTitle || 'Équipe & Contributeurs',
  };

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleSubscribeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !publisher.id) return;

    setIsLoading(true);
    try {
      const res = await subscribeToNewsletterAction({
        email: email.trim(),
        publisherId: publisher.id,
      });
      if (res?.ok) {
        setIsSubscribed(true);
        setEmail('');
      }
    } catch {
      // Ignorer l'erreur silencieusement
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      data-testid="about-page-content"
      className={cn(
        'mx-auto w-full max-w-[624px] space-y-10 py-4 px-2 sm:px-0 text-foreground',
        className
      )}
    >
      {/* ── 1. En-tête : Titre principal avec ancre copiable ── */}
      <header className="space-y-3 group/header relative">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-foreground leading-tight">
            {config.title}
          </h1>
          <Button
            type="button"
            variant="ghost"
            shape="icon"
            size="xs"
            onClick={handleCopyLink}
            title="Copier le lien direct"
            className="opacity-0 group-hover/header:opacity-100 focus:opacity-100 transition-opacity p-1.5 h-auto w-auto rounded-[6px] hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            aria-label="Copier le lien"
          >
            {isCopied ? (
              <Check className="w-4 h-4 text-primary" />
            ) : (
              <LinkIcon className="w-4 h-4" />
            )}
          </Button>
        </div>

        {publisher.heroText && (
          <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
            {publisher.heroText}
          </p>
        )}
      </header>

      {/* ── 2. Corps éditorial rédigé (comme un article) ou récit de secours ── */}
      {articleContent ? (
        <div
          data-testid="about-article-body"
          className="prose prose-neutral dark:prose-invert max-w-none text-[15px] sm:text-base leading-relaxed space-y-4"
          dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(articleContent) }}
        />
      ) : (
        <div className="prose prose-neutral dark:prose-invert max-w-none text-[15px] sm:text-base leading-relaxed space-y-4">
          {publisher.bio ? (
            <p className="whitespace-pre-line text-foreground/90">{publisher.bio}</p>
          ) : (
            <p className="text-foreground/90">
              Bienvenue sur <strong>{publisher.name}</strong>. Une publication indépendante et
              souveraine dédiée aux récits profonds, analyses fouillées et réflexions régulières.
            </p>
          )}

          <p className="text-muted-foreground text-sm">
            Abonnez-vous pour recevoir les prochaines parutions directement par email et avoir un
            accès complet aux archives.
          </p>
        </div>
      )}

      {/* ── 3. Widget d'abonnement inline ── */}
      {config.showSubscribeWidget && (
        <div className="p-4 sm:p-5 rounded-[8px] border border-border/50 bg-card/50 backdrop-blur-xs space-y-3 shadow-2xs">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold tracking-tight text-foreground">
              Recevez les prochains numéros
            </h3>
            <p className="text-xs text-muted-foreground">
              Gratuit, sans publicité et respectueux de votre boîte mail.
            </p>
          </div>

          {isSubscribed ? (
            <div className="flex items-center gap-2 p-2.5 rounded-[6px] bg-primary/10 border border-primary/20 text-primary text-xs font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                Merci pour votre inscription ! Vous recevrez bientôt notre prochain article.
              </span>
            </div>
          ) : (
            <form onSubmit={handleSubscribeSubmit} className="flex flex-col sm:flex-row gap-2">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Votre adresse email..."
                required
                className="h-10 flex-1 rounded-[6px] border-border/60 bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-foreground focus-visible:border-border/60"
              />
              <Button
                type="submit"
                variant="solid"
                tone="neutral"
                disabled={isLoading || !email.trim()}
                className="h-10 px-5 rounded-[6px] bg-foreground text-background text-sm font-medium hover:bg-foreground hover:opacity-90 transition-all cursor-pointer shrink-0"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>S'abonner</span>}
              </Button>
            </form>
          )}
        </div>
      )}

      {/* ── 4. Illustration / Couverture légendée avec actions ── */}
      {config.captionedImageUrl && (
        <figure className="space-y-2 group/figure relative">
          <div className="relative overflow-hidden rounded-[8px] border border-border/40 bg-muted/20">
            <SafeImage
              src={config.captionedImageUrl}
              alt={publisher.name || 'Illustration'}
              width={1200}
              height={800}
              sizes="(max-width: 768px) 100vw, 720px"
              className={cn(
                'w-full object-cover transition-all duration-300',
                isZoomed ? 'max-h-[85vh] object-contain' : 'max-h-[440px]'
              )}
            />

            {/* Boutons flottants de survol (Plein écran & Partage) */}
            <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-0 group-hover/figure:opacity-100 transition-opacity">
              <Button
                type="button"
                variant="ghost"
                shape="icon"
                size="xs"
                onClick={() => setIsZoomed((prev) => !prev)}
                title={isZoomed ? 'Réduire' : 'Plein écran'}
                className="p-1.5 h-auto w-auto rounded-[6px] bg-background/80 hover:bg-background text-foreground shadow-2xs backdrop-blur-xs transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {config.imageCaption && (
            <figcaption className="text-xs text-muted-foreground text-center italic leading-relaxed px-2">
              {config.imageCaption}
            </figcaption>
          )}
        </figure>
      )}

      {/* ── 5. Blocs de réassurance éditoriale (Inbox & Communauté) ── */}
      {(config.showNewsletterReassurance || config.showCommunitySection) && (
        <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-border/30">
          {config.showNewsletterReassurance && (
            <div className="space-y-1.5 p-3.5 rounded-[8px] bg-muted/20 border border-border/30">
              <div className="flex items-center gap-2 text-foreground font-medium text-xs sm:text-sm">
                <Mail className="w-4 h-4 text-primary" />
                <span>Toujours au bon endroit</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Chaque nouveau post est livré directement dans votre boîte mail, propre et lisible
                sans algorithme opaque.
              </p>
            </div>
          )}

          {config.showCommunitySection && (
            <div className="space-y-1.5 p-3.5 rounded-[8px] bg-muted/20 border border-border/30">
              <div className="flex items-center gap-2 text-foreground font-medium text-xs sm:text-sm">
                <MessageSquare className="w-4 h-4 text-primary" />
                <span>Espace de discussion</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Participez aux échanges en commentaire, partagez vos remarques et soutenez le
                travail des auteurs.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── 6. Section People (Équipe / Contributeurs) intégrée ── */}
      <div className="pt-4 border-t border-border/40">
        <PeopleSection
          publisher={publisher}
          members={members}
          title={config.peopleTitle}
          description={`Découvrez les personnes qui conçoivent et animent ${publisher.name || 'cette publication'}.`}
        />
      </div>
    </div>
  );
}
