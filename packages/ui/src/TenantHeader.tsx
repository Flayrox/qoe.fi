'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ArrowLeft, Search, Menu, X } from 'lucide-react';
import { t } from '@lingui/core/macro';
import type { NavigationItem, SocialLink } from '@qoe/sdk/types';
import { SocialIcon } from './SocialIcon';
import { SafeAvatar } from './SafeAvatar';
import { SafeImage } from './SafeImage';
import { resolveTenantNavigation } from './templates/navigation';
import { Button } from './primitives/button/button';
import { IconButton } from './primitives/icon-button/icon-button';

// Define the nested type since Prisma returns flat by default without includes
type NavItemWithChildren = NavigationItem & { children?: NavigationItem[] };

interface TenantHeaderProps {
  name: string | null;
  domain: string;
  logoUrl: string | null;
  /** Avatar de la personne : repli quand aucun logo n'est configuré. */
  avatarUrl?: string | null;
  username?: string | null;
  layoutStyle: string | null;
  stripeAccountId: string | null;
  supportUrl: string | null;
  navigation: NavItemWithChildren[];
  socialLinks: SocialLink[];
  categories?: Array<{ id: string; name: string; slug: string; parentId?: string | null }>;
  siteOptions?: Record<string, unknown> | null;
  isArticlePage?: boolean;
}

export function TenantHeader({
  name,
  domain,
  logoUrl,
  avatarUrl,
  username,
  layoutStyle,
  stripeAccountId,
  supportUrl,
  navigation,
  socialLinks,
  categories,
  siteOptions,
  isArticlePage = false,
}: TenantHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isBrutalist = layoutStyle === 'brutalist';
  const isMagazine = layoutStyle === 'magazine';

  const headerClasses = isBrutalist
    ? 'border-b-4 border-foreground py-6 md:py-8 bg-background relative z-sticky'
    : isMagazine && !isArticlePage
      ? 'border-b py-6 md:py-8 bg-card shadow-sm relative z-sticky'
      : 'border-b py-4 md:py-6 bg-card/80 backdrop-blur-md sticky top-0 z-sticky transition-colors';

  const supportLink = stripeAccountId ? `/support` : supportUrl || null;

  // Résolution souveraine et unifiée de la navigation (rubriques + liens externes)
  const { navItems: nestedNav } = resolveTenantNavigation({
    categories,
    navigation,
    siteOptions,
    includePages: true,
  });

  return (
    <header className={headerClasses}>
      <div
        className={`container mx-auto px-4 lg:px-8 flex items-center justify-between ${isArticlePage ? 'max-w-5xl' : ''}`}
      >
        <div className="flex items-center gap-4">
          {isArticlePage && (
            <Link
              href="/"
              className={`flex items-center gap-1.5 text-sm font-medium mr-4 text-muted-foreground hover:text-foreground transition-all hover:-translate-x-1 ${isBrutalist ? 'uppercase tracking-wider font-bold text-foreground' : ''}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">{t`Retour`}</span>
            </Link>
          )}

          <Link href="/" className="flex items-center gap-4 group">
            {logoUrl ? (
              <SafeImage
                src={logoUrl}
                alt={`${name} logo`}
                width={64}
                height={64}
                sizes="64px"
                className={`object-cover ${isBrutalist ? 'w-12 h-12 md:w-16 md:h-16 border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] group-hover:translate-x-1 group-hover:translate-y-1 group-hover:shadow-none transition-all' : 'w-10 h-10 md:w-14 md:h-14 rounded-xl shadow-md group-hover:opacity-80 transition-opacity'}`}
              />
            ) : (
              <SafeAvatar
                src={avatarUrl}
                name={name || domain}
                username={username}
                size={48}
                shape="squircle"
                className={isBrutalist ? 'border-2 border-foreground' : 'shadow-md'}
              />
            )}
            <p
              className={`text-xl md:text-2xl lg:text-3xl tracking-tight ${isBrutalist ? 'font-black uppercase' : 'font-extrabold'}`}
            >
              {name || domain}
            </p>
          </Link>
        </div>

        <div className="flex items-center gap-6">
          <nav className="hidden md:flex items-center gap-6 font-medium text-sm text-muted-foreground">
            {nestedNav.map((nav) => {
              const hasChildren = nav.children && nav.children.length > 0;

              if (hasChildren) {
                return (
                  <div key={nav.id} className="relative group/nav">
                    <Button
                      type="button"
                      variant="link"
                      className="gap-1 py-2 text-inherit hover:text-foreground hover:text-[var(--tenant-accent)]"
                    >
                      {nav.label}
                      <ChevronDown className="size-4 transition-transform duration-200 group-hover/nav:rotate-180" />
                    </Button>
                    {/* Dropdown Menu */}
                    <div className="absolute top-full left-0 pt-2 opacity-0 translate-y-2 pointer-events-none group-hover/nav:opacity-100 group-hover/nav:translate-y-0 group-hover/nav:pointer-events-auto transition-all duration-200 w-48 z-modal">
                      <div
                        className={`flex flex-col overflow-hidden ${isBrutalist ? 'border-2 border-foreground bg-background shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]' : 'bg-card border rounded-xl shadow-lg'}`}
                      >
                        {nav.children!.map((child) => {
                          const childClass = `block px-4 py-3 hover:bg-[var(--tenant-accent)]/10 hover:text-[var(--tenant-accent)] transition-colors ${isBrutalist ? 'border-b-2 border-foreground last:border-0 font-bold uppercase text-xs' : ''}`;
                          const isMail = child.isMail || child.url?.startsWith('mailto:');
                          // Un lien externe doit rester une ancre : next/link tente
                          // de le précharger et échoue sur une URL incomplète.
                          return child.isExternal ? (
                            <a
                              key={child.id}
                              href={child.url || '#'}
                              target={isMail ? undefined : '_blank'}
                              rel={isMail ? undefined : 'noopener noreferrer'}
                              className={childClass}
                            >
                              {child.label}
                            </a>
                          ) : (
                            <Link key={child.id} href={child.url || '/'} className={childClass}>
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              }

              const linkClass =
                'hover:text-foreground hover:text-[var(--tenant-accent)] transition-colors py-2 block';
              const isMail = nav.isMail || nav.url?.startsWith('mailto:');
              return nav.isExternal ? (
                <a
                  key={nav.id}
                  href={nav.url || '#'}
                  target={isMail ? undefined : '_blank'}
                  rel={isMail ? undefined : 'noopener noreferrer'}
                  className={linkClass}
                >
                  {nav.label}
                </a>
              ) : (
                <Link key={nav.id} href={nav.url || '/'} className={linkClass}>
                  {nav.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-4 border-l pl-4 md:pl-6 ml-2">
            <Link
              href="/search"
              title="Rechercher"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <Search className="w-4 h-4" />
            </Link>

            <a
              href="#subscribe"
              className={`hidden sm:inline-flex items-center px-4 py-2 text-sm font-semibold text-on-media transition-all whitespace-nowrap ${isBrutalist ? 'border-2 border-foreground shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] uppercase tracking-wider hover:translate-y-px hover:shadow-none' : 'rounded-full hover:opacity-90 active:scale-95'}`}
              style={{ backgroundColor: 'var(--tenant-accent)' }}
            >
              {t`S'abonner`}
            </a>

            <IconButton
              label={mobileOpen ? t`Fermer le menu` : t`Ouvrir le menu`}
              tooltip={false}
              variant="ghost"
              size="sm"
              onClick={() => setMobileOpen((open) => !open)}
              iconSize="lg"
              className="md:hidden text-muted-foreground hover:text-foreground"
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X /> : <Menu />}
            </IconButton>
            {socialLinks.slice(0, 3).map((social: SocialLink) => (
              <Link
                key={social.id}
                href={social.url || '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-[var(--tenant-accent)] hover:scale-110 transition-all hidden lg:block"
              >
                <SocialIcon platform={social.platform} className="w-5 h-5" />
              </Link>
            ))}

            {supportLink && (
              <Link
                href={supportLink}
                target={supportUrl && !stripeAccountId ? '_blank' : '_self'}
                className={`px-4 py-2 text-sm font-semibold text-on-media transition-all whitespace-nowrap ${isBrutalist ? 'border-2 border-foreground shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] uppercase tracking-wider hover:translate-y-px hover:shadow-none' : 'rounded-full hover:opacity-90 active:scale-95'}`}
                style={{ backgroundColor: 'var(--tenant-accent)' }}
              >
                {t`Nous soutenir`}
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Navigation mobile : les liens sont masqués sous md, il faut une porte d'entrée. */}
      {mobileOpen && (
        <div className="md:hidden border-t border-border/40 bg-card">
          <nav
            aria-label={t`Navigation mobile`}
            className="container mx-auto px-4 py-3 flex flex-col gap-1 text-sm font-medium"
          >
            {nestedNav.map((nav) => {
              const isMail = nav.isMail || nav.url?.startsWith('mailto:');
              return (
                <div key={nav.id}>
                  {nav.isExternal ? (
                    <a
                      href={nav.url || '#'}
                      target={isMail ? undefined : '_blank'}
                      rel={isMail ? undefined : 'noopener noreferrer'}
                      onClick={() => setMobileOpen(false)}
                      className="block py-2 text-muted-foreground hover:text-foreground"
                    >
                      {nav.label}
                    </a>
                  ) : (
                    <Link
                      href={nav.url || '/'}
                      onClick={() => setMobileOpen(false)}
                      className="block py-2 text-muted-foreground hover:text-foreground"
                    >
                      {nav.label}
                    </Link>
                  )}
                  {nav.children?.map((child) => {
                    const childIsMail = child.isMail || child.url?.startsWith('mailto:');
                    return child.isExternal ? (
                      <a
                        key={child.id}
                        href={child.url || '#'}
                        target={childIsMail ? undefined : '_blank'}
                        rel={childIsMail ? undefined : 'noopener noreferrer'}
                        onClick={() => setMobileOpen(false)}
                        className="block py-1.5 pl-4 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {child.label}
                      </a>
                    ) : (
                      <Link
                        key={child.id}
                        href={child.url || '/'}
                        onClick={() => setMobileOpen(false)}
                        className="block py-1.5 pl-4 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {child.label}
                      </Link>
                    );
                  })}
                </div>
              );
            })}

            <a
              href="#subscribe"
              onClick={() => setMobileOpen(false)}
              className="mt-2 inline-flex items-center justify-center rounded-full px-4 py-2.5 text-sm font-semibold text-on-media"
              style={{ backgroundColor: 'var(--tenant-accent)' }}
            >
              {t`S'abonner`}
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
