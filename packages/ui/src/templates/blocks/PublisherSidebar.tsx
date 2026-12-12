'use client';

// =====================================================================
// PublicationSidebar.tsx — Colonne Latérale Éditoriale
// =====================================================================
// Affiche :
// 1. Carte de l'Auteur / Publication ("À propos")
// 2. Réseau de Recommandations (uniquement celles réellement configurées)
// 3. Boîte d'Abonnement Newsletter Sticky
// 4. Sélection "Les plus lus" (classée par popularité réelle)
// =====================================================================

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, Loader2 } from 'lucide-react';
import { buildArticlePath } from '@qoe/config/article-url';
import { cn } from '@qoe/utils/cn';
import { resolveAppUrl } from '@qoe/config';
import { SafeAvatar } from '../../SafeAvatar';
import { SubscribeForm } from '../../SubscribeForm';
import { Button } from '../../primitives/button/button';
import { Input } from '../../primitives/input/input';
import { subscribeToNewsletterAction } from '@qoe/sdk/actions/tenant';
import type {
  TemplatePublisherContext,
  TemplateArticleItem,
  TemplateRecommendationItem,
  TemplateRenderContext,
} from '../schema';

export interface PublisherSidebarProps {
  publisher?: TemplatePublisherContext;
  articles?: TemplateArticleItem[];
  context: TemplateRenderContext;
  className?: string;
  /** Désactivé quand la grille à la une affiche déjà sa propre colonne « Les plus lus ». */
  showTopArticles?: boolean;
}

/** Score de popularité simple et transparent : likes + 2×commentaires + 2×repartages. */
function popularityScore(article: TemplateArticleItem): number {
  return (
    (article.likesCount ?? 0) + (article.commentsCount ?? 0) * 2 + (article.repostsCount ?? 0) * 2
  );
}

export function PublisherSidebar({
  publisher,
  articles = [],
  context,
  className = '',
  showTopArticles = true,
}: PublisherSidebarProps) {
  const [subscribedMap, setSubscribedMap] = useState<Record<string, boolean>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [activeInlineEmailId, setActiveInlineEmailId] = useState<string | null>(null);
  const [inlineEmail, setInlineEmail] = useState('');

  const authorName = publisher?.name || 'L’Auteur';
  const bio = publisher?.heroText || publisher?.author?.bio || null;
  const avatarUrl = publisher?.logoUrl || publisher?.author?.avatarUrl || null;

  // Aucune recommandation inventée : si l'auteur n'en a pas configuré,
  // le bloc disparaît au lieu d'afficher des publications fictives.
  const recommendations: TemplateRecommendationItem[] =
    publisher?.recommendations && publisher.recommendations.length > 0
      ? publisher.recommendations
      : [];

  // Affiché seulement quand l'archive est assez fournie : sinon le flux
  // juste à côté montre déjà les mêmes titres.
  const leadingArticleId = articles[0]?.id;
  const topArticles =
    showTopArticles && articles.length >= 5
      ? [...articles]
          .filter((article) => article.id !== leadingArticleId)
          .sort((a, b) => popularityScore(b) - popularityScore(a))
          .slice(0, 3)
      : [];

  const handleSubscribeClick = (rec: TemplateRecommendationItem) => {
    if (context.mode === 'editable') return;
    if (subscribedMap[rec.id]) return;
    setActiveInlineEmailId(rec.id);
  };

  const handleInlineSubscribeSubmit = async (e: React.FormEvent, recId: string) => {
    e.preventDefault();
    if (!inlineEmail.trim()) return;

    setLoadingMap((prev) => ({ ...prev, [recId]: true }));
    try {
      const res = await subscribeToNewsletterAction({
        email: inlineEmail.trim(),
        publisherId: recId,
      });
      if (res?.ok) {
        setSubscribedMap((prev) => ({ ...prev, [recId]: true }));
        setActiveInlineEmailId(null);
        setInlineEmail('');
      }
    } catch (err) {
      console.warn('[PublisherSidebar] subscribe error:', err);
    } finally {
      setLoadingMap((prev) => ({ ...prev, [recId]: false }));
    }
  };

  const targetUrlFor = (rec: TemplateRecommendationItem) => {
    if (rec.customDomain) return `https://${rec.customDomain.replace(/^https?:\/\//, '')}`;
    if (!rec.subdomain) return '#';
    const host = typeof window !== 'undefined' ? window.location.host : undefined;
    return resolveAppUrl('tenant', host, {
      subdomain: rec.subdomain,
      customDomain: rec.customDomain,
    });
  };

  return (
    <aside className={cn('flex flex-col divide-y divide-border/60 text-sm', className)}>
      {/* ── 1. À PROPOS ── */}
      <section className="pb-6">
        <div className="flex items-center gap-3">
          <SafeAvatar
            src={avatarUrl}
            name={authorName}
            size={40}
            shape="circle"
            className="border border-border/60 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h3 className="font-medium tracking-tight text-foreground truncate">{authorName}</h3>
            {publisher?.domain && (
              <p className="type-size-xs text-muted-foreground truncate">{publisher.domain}</p>
            )}
          </div>
        </div>

        {bio && (
          <p className="mt-3 type-size-md text-muted-foreground leading-relaxed line-clamp-4">
            {bio}
          </p>
        )}

        {publisher?.socialLinks && publisher.socialLinks.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            {publisher.socialLinks.map((s, idx) => (
              <a
                key={s.id || idx}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="type-size-xs font-medium text-muted-foreground hover:text-foreground transition-colors capitalize"
              >
                {s.platform}
              </a>
            ))}
          </div>
        )}
      </section>

      {/* ── 2. RECOMMANDATIONS (uniquement si configurées) ── */}
      {recommendations.length > 0 &&
        (publisher?.siteOptions?.showRecommendationsInSidebar ?? true) !== false && (
          <section className="py-6">
            <p className="type-size-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Recommandé par {authorName}
            </p>

            <ul className="mt-4 space-y-5">
              {recommendations.map((rec) => {
                const isSubscribed = Boolean(subscribedMap[rec.id]);
                const isLoading = Boolean(loadingMap[rec.id]);
                const isInputOpen = activeInlineEmailId === rec.id;
                const targetUrl = targetUrlFor(rec);

                return (
                  <li key={rec.id}>
                    <div className="flex items-start gap-3">
                      <SafeAvatar
                        src={rec.logoUrl || rec.authorAvatarUrl}
                        name={rec.name}
                        size={30}
                        shape="circle"
                        className="border border-border/50 shrink-0 mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <a
                          href={targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block font-medium type-size-md text-foreground hover:underline underline-offset-4 truncate"
                        >
                          {rec.name}
                        </a>
                        {rec.description && (
                          <p className="mt-0.5 type-size-xs text-muted-foreground line-clamp-2 leading-snug">
                            {rec.description}
                          </p>
                        )}
                        {!isSubscribed && !isInputOpen && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => handleSubscribeClick(rec)}
                            disabled={isLoading}
                            className="mt-1.5 h-auto px-0 py-0 type-size-xs font-medium text-muted-foreground underline underline-offset-4 decoration-border hover:bg-transparent hover:text-foreground cursor-pointer"
                          >
                            {isLoading ? 'Envoi…' : "S'abonner"}
                          </Button>
                        )}
                        {isSubscribed && (
                          <span className="mt-1.5 inline-flex items-center gap-1 type-size-xs text-muted-foreground">
                            <Check className="w-3 h-3" /> Abonné
                          </span>
                        )}
                        {isInputOpen && !isSubscribed && (
                          <form
                            onSubmit={(e) => handleInlineSubscribeSubmit(e, rec.id)}
                            className="mt-2 flex items-center gap-1.5"
                          >
                            <Input
                              type="email"
                              size="xs"
                              value={inlineEmail}
                              onChange={(e) => setInlineEmail(e.target.value)}
                              placeholder="Votre email"
                              required
                              autoFocus
                              className="flex-1 min-w-0 h-7 type-size-xs px-2 rounded-none bg-transparent border-0 border-b border-border focus-visible:ring-0 focus-visible:border-foreground text-foreground placeholder:text-muted-foreground"
                            />
                            <Button
                              type="submit"
                              variant="ghost"
                              size="xs"
                              disabled={isLoading}
                              className="h-7 px-1.5 type-size-xs font-medium text-foreground hover:bg-transparent hover:opacity-70 transition-opacity cursor-pointer shrink-0"
                            >
                              {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'OK'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setActiveInlineEmailId(null)}
                              className="h-7 px-1 type-size-xs text-muted-foreground hover:bg-transparent hover:text-foreground cursor-pointer"
                              aria-label="Annuler"
                            >
                              ✕
                            </Button>
                          </form>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

      {/* ── 3. NEWSLETTER ── */}
      <section id="subscribe" className="py-6 scroll-mt-24">
        <p className="type-size-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          Newsletter
        </p>
        <p className="mt-2 type-size-md text-foreground leading-snug">
          Recevez les prochains écrits dans votre boîte mail.
        </p>
        <p className="mt-1 type-size-xs text-muted-foreground">
          Pas de spam, désinscription en un clic.
        </p>
        <div className="mt-3">
          <SubscribeForm
            publisherId={publisher?.id || ''}
            authorName={authorName}
            accentColor={publisher?.accentColor || undefined}
            placeholder="Votre adresse email"
            buttonText="S’abonner"
            size="compact"
            disabled={context.mode === 'editable'}
            mainAppUrl={publisher?.mainAppUrl}
          />
        </div>
      </section>

      {/* ── 4. LES PLUS LUS (popularité réelle) ── */}
      {topArticles.length > 0 && (
        <section className="pt-6">
          <p className="type-size-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Les plus lus
          </p>
          <ol className="mt-4 space-y-4">
            {topArticles.map((art, idx) => (
              <li key={art.id} className="flex items-start gap-3">
                <span className="type-size-xs tabular-nums text-muted-foreground/60 shrink-0 mt-0.5">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={buildArticlePath(art)}
                    onClick={(e) => context.mode === 'editable' && e.preventDefault()}
                    className="block type-size-md font-medium text-foreground leading-snug hover:underline underline-offset-4"
                  >
                    {art.title}
                  </Link>
                  {art.readingTime && (
                    <span className="mt-0.5 block type-size-xs text-muted-foreground">
                      {art.readingTime} min de lecture
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </aside>
  );
}
