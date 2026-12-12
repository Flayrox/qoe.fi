'use client';

// =====================================================================
// 💬 MessagesApp — Messagerie directe (web, /messages)
// =====================================================================
// Tranche 1 : conversations directes, remontée des nouveaux messages par
// POLLING léger (4-6 s). Le temps réel (Supabase Realtime / SSE) est une
// tranche ultérieure. Aucune dépendance au moteur d'annotations.
// =====================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2, MessageCircle, PenLine, Search, Send } from 'lucide-react';
import {
  createConversationAction,
  getConversationMessagesAction,
  getConversationsAction,
  markConversationReadAction,
  sendMessageAction,
} from '@qoe/sdk/actions/messages';
import { searchUsersAction } from '@qoe/sdk/actions/feed';
import type { Conversation, DirectMessage } from '@qoe/sdk';
import { SafeAvatar } from '@qoe/ui';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Input, Textarea } from '@qoe/ui/input';
import { formatDate } from '@qoe/formatters';

type SearchedUser = {
  id: string;
  name: string | null;
  username: string | null;
  logoUrl: string | null;
  isCertified: boolean;
};

const POLL_CONVERSATIONS_MS = 6000;
const POLL_MESSAGES_MS = 4000;

function displayName(c: Conversation): string {
  return c.participant.name || c.participant.username || t`Utilisateur`;
}

function handle(c: Conversation): string {
  return c.participant.username ? `@${c.participant.username}` : '';
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return t`hier`;
  return formatDate(d, { day: 'numeric', month: 'short' });
}

function Avatar({ conversation, size = 40 }: { conversation: Conversation; size?: number }) {
  const p = conversation.participant;
  return (
    <SafeAvatar
      src={p.logoUrl}
      name={p.name}
      username={p.username}
      size={size}
      shape="circle"
      className="shrink-0"
    />
  );
}

export function MessagesApp() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [composing, setComposing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchedUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const markReadInFlight = useRef(false);
  // Jeton de requête : la réponse d'une conversation qu'on vient de quitter ne
  // doit jamais peindre le fil de celle qu'on regarde (même course que F274).
  const requestToken = useRef(0);

  // ─── Liste des conversations (chargement + polling) ─────────────────
  const refreshConversations = useCallback(async (silent = true) => {
    const res = await getConversationsAction();
    if (!res.ok) {
      // Sans cela, un premier chargement en échec laissait le spinner pour
      // toujours : l'état d'erreur n'existait pas.
      setLoadingList(false);
      if (!silent) setError(t`Impossible de charger vos conversations.`);
      return;
    }
    setConversations(res.data);
    setLoadingList(false);
    if (!silent) setError(null);
  }, []);

  useEffect(() => {
    void refreshConversations(false);
    const pollTimer = setInterval(() => void refreshConversations(true), POLL_CONVERSATIONS_MS);
    return () => clearInterval(pollTimer);
  }, [refreshConversations]);

  // ─── Messages du fil sélectionné ────────────────────────────────────
  const openConversation = useCallback(async (conversation: Conversation) => {
    const token = ++requestToken.current;
    setSelectedId(conversation.id);
    setError(null);
    setLoadingMessages(true);
    const res = await getConversationMessagesAction({ conversationId: conversation.id });
    // Réponse périmée : une autre conversation a été ouverte entre-temps.
    if (token !== requestToken.current) return;
    if (res.ok) {
      setMessages(res.data.messages);
    } else {
      setMessages([]);
      setError(t`Impossible de charger cette conversation.`);
    }
    setLoadingMessages(false);
    // Marquer lu à l'ouverture (le polling ci-dessous rappelle si besoin).
    void markConversationReadAction(conversation.id);
  }, []);

  const markReadIfNeeded = useCallback(() => {
    if (!selectedId || markReadInFlight.current) return;
    const conv = conversations.find((c) => c.id === selectedId);
    if (!conv) return;
    if (conv.unreadCount > 0) {
      markReadInFlight.current = true;
      void markConversationReadAction(selectedId).finally(() => {
        markReadInFlight.current = false;
        void refreshConversations(true);
      });
    }
  }, [selectedId, conversations, refreshConversations]);

  // Polling des messages quand un fil est ouvert.
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    const tick = async () => {
      const conv = conversations.find((c) => c.id === selectedId);
      if (!conv || cancelled) return;
      const res = await getConversationMessagesAction({ conversationId: selectedId });
      if (!res.ok || cancelled) return;
      const prevIds = new Set(messages.map((m) => m.id));
      const fresh = res.data.messages;
      const hasNew = fresh.some((m) => !prevIds.has(m.id));
      setMessages((prev) => {
        if (fresh.length === 0 && prev.length === 0) return prev;
        // Garde la liste locale (y compris l'envoi optimiste) + fusionne.
        const byId = new Map<string, DirectMessage>();
        for (const m of prev) byId.set(m.id, m);
        for (const m of fresh) byId.set(m.id, m);
        return [...byId.values()].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      });
      if (hasNew) markReadIfNeeded();
    };
    void tick();
    const pollTimer = setInterval(() => void tick(), POLL_MESSAGES_MS);
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
    };
    // `messages`/`conversations` sont volontairement exclus : le tick lit
    // l'état à jour via les mises à jour fonctionnelles de setMessages.
  }, [selectedId, markReadIfNeeded]);

  // Scroll en bas à chaque nouveau message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, selectedId, loadingMessages]);

  // Marque lu quand la conversation redevient visible avec des non-lus.
  useEffect(() => {
    if (selected && selected.unreadCount > 0) markReadIfNeeded();
  }, [selected, markReadIfNeeded]);

  // ─── Envoi ───────────────────────────────────────────────────────────
  const send = useCallback(async () => {
    if (!selectedId || !draft.trim() || sending) return;
    const content = draft.trim();
    setSending(true);
    // Envoi optimiste : on affiche immédiatement, on corrige au prochain poll.
    const temp: DirectMessage = {
      id: `pending-${Date.now()}`,
      senderId: '__me__',
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, temp]);
    setDraft('');
    const res = await sendMessageAction({ conversationId: selectedId, content });
    if (!res.ok) {
      // Rollback : retire le message optimiste.
      setMessages((prev) => prev.filter((m) => m.id !== temp.id));
      setDraft(content);
      setError(res.error?.message || t`Envoi impossible`);
    } else {
      // Remplace l'optimiste par le message confirmé (le poll suivant le fait
      // aussi ; ici on corrige tout de suite l'ordre/les ids).
      setMessages((prev) => prev.map((m) => (m.id === temp.id ? res.data : m)));
      void refreshConversations(true);
    }
    setSending(false);
  }, [selectedId, draft, sending, refreshConversations]);

  // ─── Nouvelle conversation (recherche d'utilisateurs) ───────────────
  useEffect(() => {
    if (!composing || searchQuery.trim().length < 2) {
      setSearchResults([]);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    const debounce = setTimeout(() => {
      void searchUsersAction(searchQuery.trim())
        .then((res) => {
          if (cancelled) return;
          if (res.ok) {
            setSearchResults(res.data.users.slice(0, 8));
            return;
          }
          // Un échec n'est pas « aucun résultat » : on le dit à côté du champ.
          setSearchResults([]);
          setSearchError(t`Recherche de membres impossible pour le moment.`);
        })
        .catch(() => {
          if (!cancelled) setSearchError(t`Recherche de membres impossible pour le moment.`);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(debounce);
    };
  }, [composing, searchQuery]);

  const startConversation = useCallback(
    async (user: SearchedUser) => {
      const res = await createConversationAction(user.id);
      if (!res.ok) {
        setError(res.error?.message || t`Conversation impossible à créer`);
        return;
      }
      setComposing(false);
      setSearchQuery('');
      setSearchResults([]);
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === res.data.id);
        return exists ? prev : [res.data, ...prev];
      });
      await openConversation(res.data);
    },
    [openConversation]
  );

  // La largeur était lue pendant le rendu : sans écouteur, un redimensionnement
  // (rotation, fenêtre réduite) ne rafraîchissait rien, et le serveur calculait
  // une valeur différente du client. L'état démarre à `false` des deux côtés,
  // puis suit `resize`.
  const [isNarrow, setIsNarrow] = useState(false);
  useEffect(() => {
    const update = () => setIsNarrow(window.innerWidth < 768);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // ─── Rendu ───────────────────────────────────────────────────────────
  const isMobileViewingThread = Boolean(selected) && isNarrow;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex items-center justify-between pb-4 mb-6 border-b border-border/40">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">{t`Messages`}</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t`Vos conversations privées et échanges directs.`}
          </p>
        </div>
        <Button
          variant="soft"
          tone="brand"
          size="auto"
          spacing="lg"
          onClick={() => setComposing((v) => !v)}
          className="items-center rounded-xl py-2 text-xs font-semibold leading-[16px] justify-normal"
          iconSize="sm"
        >
          <PenLine />
          {t`Nouveau message`}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 text-sm text-destructive-text bg-destructive/5 border border-destructive/20 rounded-lg px-3 py-2"
        >
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-border/60 bg-card/40 overflow-hidden h-[calc(100dvh-11rem)] min-h-[420px] grid md:grid-cols-[320px_1fr]">
        {/* ─── Panneau gauche : liste des conversations ─── */}
        <aside
          className={`${isMobileViewingThread ? 'hidden md:flex' : 'flex'} flex-col border-r border-border/60 bg-background/40`}
        >
          {composing && (
            <div className="p-3 border-b border-border/60 space-y-2">
              <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
                <Search className="w-4 h-4 text-muted-foreground shrink-0" />
                <Input
                  size="auto"
                  spacing="md"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setComposing(false);
                  }}
                  placeholder={t`Chercher un membre…`}
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground leading-[20px]"
                />
              </div>
              <div className="space-y-1 max-h-56 overflow-y-auto">
                {searching && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground px-2 py-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t`Recherche…`}
                  </div>
                )}
                {!searching &&
                  searchResults.map((u) => (
                    // spacing="free" : gouttière 10 px et padding 8 px, aucun pas
                    <Button
                      size="auto"
                      spacing="free"
                      key={u.id}
                      variant="ghost"
                      block
                      onClick={() => void startConversation(u)}
                      className="w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-muted/60 justify-normal"
                    >
                      <SafeAvatar
                        src={u.logoUrl}
                        name={u.name}
                        username={u.username}
                        size={32}
                        shape="circle"
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {u.name || u.username || t`Utilisateur`}
                        </p>
                        {u.username && (
                          <p className="text-xs text-muted-foreground truncate">@{u.username}</p>
                        )}
                      </div>
                    </Button>
                  ))}
                {!searching && searchError && (
                  <p role="alert" className="text-xs text-destructive-text px-2 py-1.5">
                    {searchError}
                  </p>
                )}
                {!searching &&
                  !searchError &&
                  searchQuery.trim().length >= 2 &&
                  searchResults.length === 0 && (
                    <p className="text-xs text-muted-foreground px-2 py-1.5">{t`Aucun résultat.`}</p>
                  )}
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto divide-y divide-border/40">
            {loadingList && (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            )}
            {!loadingList && conversations.length === 0 && !composing && (
              <div className="px-6 py-12 text-center text-sm text-muted-foreground space-y-2">
                <MessageCircle className="w-8 h-8 mx-auto opacity-50" />
                <p>{t`Aucune conversation.`}</p>
                <p className="text-xs">
                  {t`Envoyez votre premier message à un membre de la communauté.`}
                </p>
              </div>
            )}
            {conversations.map((c) => {
              const active = c.id === selectedId;
              return (
                // spacing="free" : gouttière 12 px, aucun pas
                <Button
                  size="auto"
                  spacing="free"
                  key={c.id}
                  variant="ghost"
                  block
                  onClick={() => void openConversation(c)}
                  className={`w-full items-center gap-3 rounded-none px-3 py-3 text-left hover:bg-transparent ${
                    active ? 'bg-primary/10' : 'hover:bg-muted/40'
                  } justify-normal`}
                >
                  <Avatar conversation={c} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold truncate">{displayName(c)}</p>
                      {c.lastMessage && (
                        <span className="type-size-micro text-muted-foreground shrink-0">
                          {formatTime(c.lastMessage.createdAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground truncate">
                        {c.lastMessage
                          ? c.lastMessage.senderId === c.participant.id
                            ? c.lastMessage.content
                            : t`Vous : ${c.lastMessage.content}`
                          : handle(c) || t`Conversation vide`}
                      </p>
                      {c.unreadCount > 0 && (
                        <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-primary text-primary-foreground type-size-micro font-bold flex items-center justify-center">
                          {c.unreadCount > 99 ? '99+' : c.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </Button>
              );
            })}
          </div>
        </aside>

        {/* ─── Panneau droit : fil de conversation ─── */}
        <section className="flex flex-col min-w-0 bg-background/60">
          {!selected ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground px-6">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <MessageCircle className="w-8 h-8 text-primary/60" />
              </div>
              <p className="text-sm font-medium text-foreground/70">{t`Vos messages privés`}</p>
              <p className="text-xs text-center max-w-xs">
                {t`Sélectionnez une conversation — ou lancez-en une nouvelle avec le bouton ci-dessus.`}
              </p>
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 px-4 py-3 border-b border-border/60">
                <Button
                  size="md"
                  variant="ghost"
                  shape="icon"
                  onClick={() => setSelectedId(null)}
                  className="-ml-1.5 rounded-lg hover:bg-muted/60 md:hidden"
                  aria-label={t`Retour`}
                  iconSize="lg"
                >
                  <ArrowLeft />
                </Button>
                <Avatar conversation={selected} size={36} />
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate leading-tight">
                    {displayName(selected)}
                  </p>
                  <p className="type-size-xs text-muted-foreground truncate">{handle(selected)}</p>
                </div>
              </header>

              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
                {loadingMessages && (
                  <div className="flex justify-center py-6 text-muted-foreground">
                    <Loader2 className="w-5 h-5 animate-spin" />
                  </div>
                )}
                {!loadingMessages && messages.length === 0 && (
                  <p className="text-center text-xs text-muted-foreground py-10">
                    {t`Aucun message pour l'instant. Dites bonjour 👋`}
                  </p>
                )}
                {messages.map((m) => {
                  // Conversation directe (2 participants) : un message m'appartient
                  // ssi il n'est pas de l'autre participant (optimiste '__me__'
                  // inclus — le poll le remplace par mon vrai senderId).
                  const isMine = m.senderId !== selected.participant.id;
                  const pending = m.id.startsWith('pending-');
                  return (
                    <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-sm leading-relaxed break-words ${
                          isMine
                            ? 'bg-primary text-primary-foreground rounded-br-md'
                            : 'bg-muted/70 text-foreground rounded-bl-md'
                        } ${pending ? 'opacity-60' : ''}`}
                      >
                        {m.content}
                        <div
                          className={`mt-0.5 flex items-center justify-end gap-1 type-size-micro ${
                            isMine ? 'text-primary-foreground/70' : 'text-muted-foreground'
                          }`}
                        >
                          {formatTime(m.createdAt)}
                          {pending && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                          {isMine && !pending && <Check className="w-3 h-3" />}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                className="flex items-end gap-2 p-3 border-t border-border/60"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <Textarea
                  size="auto"
                  spacing="md"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  rows={Math.min(4, Math.max(1, draft.split('\n').length))}
                  placeholder={t`Écrire un message…`}
                  className="flex-1 resize-none rounded-xl border border-border/70 bg-background text-sm outline-none focus:border-primary/60 min-h-[42px] max-h-32 leading-[20px] justify-normal inline-block"
                />
                {/* spacing="free" : carré 40 px imposé, envoi avec icône */}
                <Button
                  size="auto"
                  type="submit"
                  variant="solid"
                  tone="brand"
                  shape="icon"
                  disabled={!draft.trim()}
                  loading={sending}
                  spacing="free"
                  className="px-0 gap-1.5 h-10 w-10 shrink-0 rounded-full justify-normal inline-block"
                  aria-label={t`Envoyer`}
                  iconSize="md"
                >
                  {!sending && <Send />}
                </Button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
