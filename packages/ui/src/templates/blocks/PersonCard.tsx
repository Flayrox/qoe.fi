'use client';

// =====================================================================
// PersonCard.tsx — Carte Contributeur / Créateur (Standard Éditorial Qoefi)
// =====================================================================
// - Largeur compacte maîtrisée (max 340px, idéalement 320px)
// - Avatar rond 48px avec bordure fine et fallback initiales
// - Nom complet + Badge vérifié officiel
// - Handle @username liant au profil Core
// - Rôle éditorial / bio en 13px (line-clamp-3)
// - Actions : "S'abonner" (CTA principal compact) + "Message" (contour)
// - Cartouche d'affiliation "Écrit pour [Publication]" avec micro-logo
// =====================================================================

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, Check, Loader2 } from 'lucide-react';
import { cn } from '@qoe/utils/cn';
import { routes } from '@qoe/config/routes';
import { UserIdentity } from '../../ui/UserIdentity';
import { SafeAvatar } from '../../SafeAvatar';
import { SafeImage } from '../../SafeImage';
import { Button } from '../../primitives/button/button';
import { Input } from '../../primitives/input/input';
import { subscribeToNewsletterAction } from '@qoe/sdk/actions/tenant';

export interface PersonCardProps {
  id: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  role?: string;
  isCertified?: boolean;
  publisherName?: string | null;
  publisherLogoUrl?: string | null;
  publicationDomain?: string | null;
  publisherId?: string | null;
  className?: string;
}

export function PersonCard({
  id,
  name,
  username,
  avatarUrl,
  bio,
  role = 'Auteur',
  isCertified = false,
  publisherName,
  publisherLogoUrl,
  publisherId,
  className,
}: PersonCardProps) {
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showEmailInput, setShowEmailInput] = useState(false);
  const [email, setEmail] = useState('');

  // `/@pseudo` n'est pas une route du Core : le profil vit sur `/{pseudo}`.
  const authorProfileHref = username ? routes.feed.profile(username) : '#';

  const handleSubscribeClick = () => {
    if (isSubscribed) return;
    setShowEmailInput(true);
  };

  const handleSubscribeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !publisherId) return;

    setIsLoading(true);
    try {
      const res = await subscribeToNewsletterAction({
        email: email.trim(),
        publisherId,
      });
      if (res?.ok) {
        setIsSubscribed(true);
        setShowEmailInput(false);
        setEmail('');
      }
    } catch {
      // Ignorer l'erreur silencieusement ou garder l'input ouvert
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <article
      data-testid={`person-card-${id}`}
      className={cn(
        'w-full max-w-[340px] sm:max-w-[320px] shrink-0 rounded-[8px] border border-border/40 bg-card/40 hover:bg-card/70 transition-all duration-200 p-3.5 space-y-3 shadow-2xs',
        className
      )}
    >
      {/* ── 1. En-tête : Avatar 48px + Identité ── */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          {/* Le nom, le badge et le handle viennent de l'identité partagée :
              le handle suit la même destination que le nom, sans second
              arrêt de tabulation. */}
          <UserIdentity
            user={{ id, name, username, logoUrl: avatarUrl, isCertified }}
            size="sm"
            avatar="none"
            handle="below"
            interactive={username ? 'link' : 'none'}
            href={username ? authorProfileHref : undefined}
            fallbackName={name}
            nameClassName="text-sm sm:text-base tracking-tight"
          />

          {role && (
            <div className="text-xs text-muted-foreground">
              <span className="font-medium text-muted-foreground/80 truncate">{role}</span>
            </div>
          )}
        </div>

        {/* Avatar 48px rond */}
        {username ? (
          <Link href={authorProfileHref} className="shrink-0 group/avatar block" tabIndex={-1}>
            <SafeAvatar
              src={avatarUrl}
              name={name}
              size={48}
              shape="circle"
              className="border border-border/50 shadow-2xs group-hover/avatar:opacity-90 transition-opacity"
            />
          </Link>
        ) : (
          <div className="shrink-0">
            <SafeAvatar
              src={avatarUrl}
              name={name}
              size={48}
              shape="circle"
              className="border border-border/50 shadow-2xs"
            />
          </div>
        )}
      </div>

      {/* ── 2. Biographie éditoriale (13px, concis) ── */}
      {bio && (
        <p className="type-size-md text-muted-foreground leading-snug line-clamp-3 selection:bg-primary/20">
          {bio}
        </p>
      )}

      {/* ── 3. Actions : S'abonner + Message ── */}
      <div className="space-y-2 pt-0.5">
        {showEmailInput && !isSubscribed ? (
          <form onSubmit={handleSubscribeSubmit} className="flex items-center gap-1.5">
            <Input
              type="email"
              size="sm"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Votre email..."
              required
              autoFocus
              className="h-8 flex-1 rounded-[6px] border-border/60 bg-background px-2.5 text-xs placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-foreground focus-visible:border-border/60"
            />
            <Button
              type="submit"
              variant="solid"
              tone="neutral"
              size="sm"
              disabled={isLoading || !email.trim()}
              className="h-8 px-3 rounded-[6px] bg-foreground text-background text-xs font-medium hover:bg-foreground hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'OK'}
            </Button>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={isSubscribed ? 'soft' : 'solid'}
              tone="neutral"
              size="sm"
              onClick={handleSubscribeClick}
              disabled={isSubscribed}
              className={cn(
                'h-8 flex-1 rounded-[6px] text-xs font-medium transition-all gap-1.5 cursor-pointer',
                isSubscribed
                  ? 'bg-muted text-foreground/80 hover:bg-muted cursor-default disabled:opacity-100'
                  : 'bg-foreground text-background hover:bg-foreground hover:opacity-90 active:scale-[0.98]'
              )}
            >
              {isSubscribed ? (
                <>
                  <Check className="w-3.5 h-3.5 text-primary" />
                  <span>Abonné</span>
                </>
              ) : (
                <span>S'abonner</span>
              )}
            </Button>

            {username ? (
              <Link
                href="/messages"
                className="h-8 flex-1 rounded-[6px] border border-border/60 hover:bg-muted/80 text-foreground text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Message</span>
              </Link>
            ) : (
              <span className="h-8 flex-1 rounded-[6px] border border-border/40 text-muted-foreground/60 text-xs font-medium flex items-center justify-center gap-1.5 opacity-60">
                <Mail className="w-3.5 h-3.5" />
                <span>Message</span>
              </span>
            )}
          </div>
        )}

        {/* ── 4. Cartouche d'affiliation publication ── */}
        {publisherName && (
          <div className="pt-2 border-t border-border/20 flex items-center gap-2 type-size-xs text-muted-foreground/80 truncate">
            {publisherLogoUrl && (
              <SafeImage
                src={publisherLogoUrl}
                alt={publisherName}
                width={16}
                height={16}
                sizes="16px"
                className="w-4 h-4 rounded-[3px] object-cover shrink-0 border border-border/30"
              />
            )}
            <span className="truncate">
              Écrit pour <span className="font-medium text-foreground">{publisherName}</span>
            </span>
          </div>
        )}
      </div>
    </article>
  );
}
