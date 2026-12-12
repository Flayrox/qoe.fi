'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { t } from '@lingui/core/macro';
import { FileText, Hash, Loader2, Search as SearchIcon, User as UserIcon, X } from 'lucide-react';
import {
  searchAllAction,
  useTrendingQuery,
  type SearchArticleHit,
  type SearchUserHit,
} from '@qoe/sdk';
import { Button } from '@qoe/ui/button';
import { Input } from '@qoe/ui/input';
import { Tooltip } from '@qoe/ui/tooltip';
import { UserIdentity, resolvePublicHandle } from '@qoe/ui/ui/UserIdentity';
import { routes } from '@qoe/config/routes';

export interface SearchOmnibarProps {
  activeQuery: string;
  onSubmitQuery: (query: string) => void;
  onClear?: () => void;
}

interface AutocompleteState {
  users: SearchUserHit[];
  articles: SearchArticleHit[];
}

export function SearchOmnibar({ activeQuery, onSubmitQuery, onClear }: SearchOmnibarProps) {
  const [draftQuery, setDraftQuery] = useState(activeQuery);
  const [isOpen, setIsOpen] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [suggestions, setSuggestions] = useState<AutocompleteState>({ users: [], articles: [] });

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: trendingTags } = useTrendingQuery(6);

  // Synchronise le champ quand la query active change depuis l'extérieur (URL, clic tag…)
  useEffect(() => {
    setDraftQuery(activeQuery);
  }, [activeQuery]);

  // Raccourci clavier "/" pour focus la recherche
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement !== inputRef.current &&
        !(
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        )
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Ferme le dropdown au clic extérieur
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  // Autocomplétion debounced (250 ms) à partir de 2 caractères sans démonter Discover
  useEffect(() => {
    const trimmed = draftQuery.trim();
    if (trimmed.length < 2) {
      setSuggestions({ users: [], articles: [] });
      setIsFetching(false);
      return;
    }

    let cancelled = false;
    setIsFetching(true);

    const timer = setTimeout(async () => {
      try {
        const res = await searchAllAction({
          query: trimmed,
          type: 'all',
          limit: 3,
          skipThoughts: true,
        });
        if (cancelled) return;
        if (res.ok) {
          setSuggestions({
            users: (res.data.users ?? []).slice(0, 3),
            articles: (res.data.articles ?? []).slice(0, 3),
          });
        } else {
          setSuggestions({ users: [], articles: [] });
        }
      } catch {
        if (!cancelled) {
          setSuggestions({ users: [], articles: [] });
        }
      } finally {
        if (!cancelled) {
          setIsFetching(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draftQuery]);

  const matchingTags = useMemo(() => {
    const trimmed = draftQuery.trim().replace(/^#/, '').toLowerCase();
    if (trimmed.length < 2 || !trendingTags?.length) return [];
    return trendingTags.filter((item) => item.hashtag.toLowerCase().includes(trimmed)).slice(0, 3);
  }, [draftQuery, trendingTags]);

  const trimmedDraft = draftQuery.trim();
  const showDropdown = isOpen && trimmedDraft.length >= 2;
  const hasAnySuggestion =
    suggestions.users.length > 0 || suggestions.articles.length > 0 || matchingTags.length > 0;

  const submitQuery = (nextQuery: string) => {
    setIsOpen(false);
    onSubmitQuery(nextQuery.trim());
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuery(draftQuery);
  };

  const handleClear = () => {
    setDraftQuery('');
    setSuggestions({ users: [], articles: [] });
    setIsOpen(false);
    if (onClear) {
      onClear();
    } else {
      onSubmitQuery('');
    }
    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative">
      <form onSubmit={handleFormSubmit} role="search" className="relative flex items-center gap-2">
        <div className="relative flex flex-1 items-center">
          <SearchIcon className="pointer-events-none absolute left-4 h-4 w-4 text-muted-foreground" />
          {/* spacing="inset" : inset gauche (icône) et droit (raccourci) */}
          <Input
            size="auto"
            spacing="inset"
            ref={inputRef}
            type="text"
            value={draftQuery}
            onChange={(e) => {
              setDraftQuery(e.target.value);
              if (e.target.value.trim().length >= 2) {
                setIsOpen(true);
              }
            }}
            onFocus={() => {
              if (draftQuery.trim().length >= 2) {
                setIsOpen(true);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsOpen(false);
              }
            }}
            placeholder={t`Rechercher une pensée, un profil ou une thématique...`}
            aria-label={t`Rechercher`}
            className="w-full pl-11 pr-14 py-3 bg-card border border-border/60 rounded-2xl text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 transition-all shadow-2xs leading-[20px] justify-normal inline-block"
          />
          {draftQuery.length > 0 ? (
            <Tooltip content={t`Effacer`}>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                shape="icon"
                onClick={handleClear}
                className="absolute right-2.5 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={t`Effacer`}
                iconSize="md"
              >
                <X />
              </Button>
            </Tooltip>
          ) : (
            <kbd className="pointer-events-none absolute right-3 rounded-md border border-border/50 bg-muted/60 px-2 py-0.5 font-mono type-size-micro font-semibold text-muted-foreground">
              /
            </kbd>
          )}
        </div>

        <Button
          type="submit"
          variant="solid"
          size="auto"
          spacing="lg"
          className="shrink-0 rounded-2xl py-3 text-xs font-semibold"
        >
          {t`Rechercher`}
        </Button>
      </form>

      {showDropdown && (
        <div
          role="listbox"
          aria-label={t`Suggestions de recherche`}
          className="absolute left-0 right-0 top-full z-drawer mt-2 overflow-hidden rounded-2xl border border-border/60 bg-card shadow-lg backdrop-blur-md"
        >
          {isFetching && !hasAnySuggestion && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>{t`Recherche en cours...`}</span>
            </div>
          )}

          {!isFetching && !hasAnySuggestion && (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              {t`Appuyez sur Entrée pour rechercher « ${trimmedDraft} »`}
            </div>
          )}

          {suggestions.users.length > 0 && (
            <div className="border-b border-border/40 p-2">
              <p className="flex items-center gap-1.5 px-2 py-1 type-size-micro font-bold uppercase tracking-wider text-muted-foreground">
                <UserIcon className="h-3 w-3" />
                <span>{t`Profils`}</span>
              </p>
              <div className="space-y-0.5">
                {suggestions.users.map((u) => {
                  const handle = resolvePublicHandle({
                    username: u.slug,
                    subdomain: u.subdomain,
                  });
                  // Sans pseudo public, aucune route de profil à proposer.
                  if (!handle) return null;
                  return (
                    <Link
                      key={u.id}
                      href={routes.feed.profile(handle)}
                      onClick={() => setIsOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs hover:bg-muted/60 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <UserIdentity
                          user={{
                            id: u.id,
                            name: u.name,
                            username: u.username || handle,
                            logoUrl: u.logoUrl,
                            isCertified: u.isCertified,
                          }}
                          size="sm"
                          handle="below"
                          interactive="inherit"
                          fallbackName={t`Auteur`}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {suggestions.articles.length > 0 && (
            <div className="border-b border-border/40 p-2">
              <p className="flex items-center gap-1.5 px-2 py-1 type-size-micro font-bold uppercase tracking-wider text-muted-foreground">
                <FileText className="h-3 w-3" />
                <span>{t`Articles`}</span>
              </p>
              <div className="space-y-0.5">
                {suggestions.articles.map((art) => (
                  <Button
                    size="auto"
                    spacing="sm"
                    key={art.id}
                    type="button"
                    variant="ghost"
                    block
                    onClick={() => submitQuery(art.title)}
                    className="justify-start rounded-xl py-2 text-left text-xs font-medium text-foreground hover:bg-muted/60"
                  >
                    <span className="line-clamp-1">{art.title}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}

          {matchingTags.length > 0 && (
            <div className="border-b border-border/40 p-2">
              <p className="flex items-center gap-1.5 px-2 py-1 type-size-micro font-bold uppercase tracking-wider text-muted-foreground">
                <Hash className="h-3 w-3" />
                <span>{t`Sujets tendance`}</span>
              </p>
              <div className="flex flex-wrap gap-1.5 px-2 py-1">
                {matchingTags.map((tag) => (
                  <Button
                    key={tag.id || tag.hashtag}
                    type="button"
                    variant="outline"
                    size="auto"
                    spacing="sm"
                    onClick={() => submitQuery(`#${tag.hashtag}`)}
                    className="rounded-full py-1 type-size-xs font-semibold"
                  >
                    #{tag.hashtag}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-muted/20 p-1.5">
            <Button
              size="auto"
              spacing="md"
              type="button"
              variant="ghost"
              block
              onClick={() => submitQuery(trimmedDraft)}
              className="justify-start rounded-xl py-2 text-xs font-semibold text-primary hover:bg-primary/10"
            >
              <SearchIcon className="h-3.5 w-3.5 mr-2 shrink-0" />
              <span>{t`Voir tous les résultats pour « ${trimmedDraft} »`}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
