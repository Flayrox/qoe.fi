'use client';

import { useState, useEffect, useRef } from 'react';
import { t } from '@lingui/core/macro';
import {
  subscribeToNewsletterAction,
  getMySubscriptionStatusAction,
} from '@qoe/sdk/actions/tenant';
import { createClient } from '@qoe/supabase/client';
import { getMainAppUrl } from '@qoe/config';
import { Check, ChevronDown, Mail, Sparkles } from 'lucide-react';
import { cn } from '@qoe/utils/cn';
import { Button } from './primitives/button/button';
import { Input } from './primitives/input/input';
import { RecommendationModal, type RecommendedPublisher } from './RecommendationModal';

export interface SubscribeAlternateTarget {
  publisherId: string;
  name: string;
  type?: 'PERSONAL' | 'MEDIA';
  subscribed?: boolean;
}

export interface SubscribeFormProps {
  publisherId: string;
  isBrutalist?: boolean;
  authorName?: string;
  recommendations?: RecommendedPublisher[];
  userEmail?: string | null;
  className?: string;
  accentColor?: string;
  placeholder?: string;
  buttonText?: string;
  helperText?: string;
  disabled?: boolean;
  size?: 'default' | 'compact';
  mainAppUrl?: string;
  initialSubscribed?: boolean;
  alternateTarget?: SubscribeAlternateTarget | null;
}

export function SubscribeForm({
  publisherId,
  isBrutalist,
  authorName,
  recommendations = [],
  userEmail,
  className = '',
  accentColor,
  placeholder,
  buttonText,
  helperText,
  disabled = false,
  size = 'default',
  mainAppUrl,
  initialSubscribed,
  alternateTarget = null,
}: SubscribeFormProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [isDirectActive, setIsDirectActive] = useState(false);
  const [showModal, setShowModal] = useState(false);

  // Choix contextuel Média / Auteur (Lot C)
  const hasAlternate = Boolean(
    alternateTarget && alternateTarget.publisherId && alternateTarget.publisherId !== publisherId
  );
  const [selectedTarget, setSelectedTarget] = useState<'primary' | 'alternate'>('primary');
  const activeTarget = hasAlternate ? selectedTarget : 'primary';
  const activePublisherId =
    activeTarget === 'alternate' && alternateTarget ? alternateTarget.publisherId : publisherId;

  // Statut d'abonnement par publisherId (garde « Déjà abonné »)
  const [subscribedByPublisher, setSubscribedByPublisher] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {};
      if (initialSubscribed !== undefined) {
        initial[publisherId] = initialSubscribed;
      }
      if (alternateTarget?.publisherId && alternateTarget.subscribed !== undefined) {
        initial[alternateTarget.publisherId] = alternateTarget.subscribed;
      }
      return initial;
    }
  );

  // 1-Click Subscription State
  const [connectedEmail, setConnectedEmail] = useState<string | null>(userEmail ?? null);
  const [isOtherEmailMode, setIsOtherEmailMode] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Client host / current URL for redirecting to Qoefi 1-click
  const [currentHostname, setCurrentHostname] = useState('');
  const [currentUrl, setCurrentUrl] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCurrentHostname(window.location.hostname);
      setCurrentUrl(window.location.href);
    }
  }, []);

  const mainApp = mainAppUrl || getMainAppUrl(currentHostname || undefined);
  const qoefiSubscribeUrl = `${mainApp}/subscribe-with-qoefi?publication=${encodeURIComponent(
    activePublisherId
  )}${currentUrl ? `&return=${encodeURIComponent(currentUrl)}` : ''}`;
  const manageSubscriptionsUrl = `${mainApp}/settings/subscriptions`;

  // Auto-detect connected user if not passed explicitly as prop
  useEffect(() => {
    if (userEmail !== undefined) {
      setConnectedEmail(userEmail);
      return;
    }

    let isMounted = true;
    try {
      const supabase = createClient();
      supabase.auth
        .getUser()
        .then(({ data, error }) => {
          if (!isMounted) return;
          if (!error && data?.user?.email) {
            setConnectedEmail(data.user.email);
          }
        })
        .catch(() => {
          // Client or auth context not available, stay in anonymous mode
        });
    } catch {
      // Ignored in test/offline environments
    }

    return () => {
      isMounted = false;
    };
  }, [userEmail]);

  const activePropSubscribed =
    activeTarget === 'alternate' && alternateTarget
      ? alternateTarget.subscribed
      : initialSubscribed;

  // Vérification du statut d'abonnement pour l'utilisateur connecté
  useEffect(() => {
    if (!connectedEmail || activePropSubscribed !== undefined) return;
    if (!activePublisherId) return;
    if (subscribedByPublisher[activePublisherId] !== undefined) return;

    let cancelled = false;
    Promise.resolve(getMySubscriptionStatusAction(activePublisherId))
      .then((res) => {
        if (cancelled) return;
        if (res?.ok && res.data) {
          setSubscribedByPublisher((prev) => ({
            ...prev,
            [activePublisherId]: Boolean(res.data?.subscribed),
          }));
        }
      })
      .catch(() => {
        // Repli silencieux : le formulaire reste utilisable.
      });

    return () => {
      cancelled = true;
    };
  }, [connectedEmail, activePublisherId, activePropSubscribed, subscribedByPublisher]);

  const isPrimarySubscribed = subscribedByPublisher[publisherId] ?? initialSubscribed ?? false;
  const isAlternateSubscribed = alternateTarget?.publisherId
    ? (subscribedByPublisher[alternateTarget.publisherId] ?? alternateTarget.subscribed ?? false)
    : false;
  const isSubscribed = subscribedByPublisher[activePublisherId] ?? activePropSubscribed ?? false;

  const handleSelectTarget = (target: 'primary' | 'alternate') => {
    if (target === selectedTarget) return;
    setSelectedTarget(target);
    setStatus('idle');
    setMessage('');
    setIsDropdownOpen(false);
  };

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  async function executeSubscribe(email: string) {
    if (disabled || !email || !email.includes('@')) return;

    setStatus('loading');
    setMessage('');
    setSubmittedEmail(email);

    const res = await subscribeToNewsletterAction({ email, publisherId: activePublisherId });

    if (res.ok) {
      setStatus('success');
      if (res.data?.active) {
        setIsDirectActive(true);
        setMessage(t`Vous êtes désormais abonné à la newsletter !`);
      } else {
        setIsDirectActive(false);
        // Double opt-in (fiche 01) : l'abonnement n'est actif qu'après le clic
        // sur le lien envoyé — ne jamais promettre une réception immédiate.
        setMessage(
          t`Vérifiez votre boîte mail : un lien de confirmation vient de partir. L'abonnement ne sera actif qu'après votre clic.`
        );
      }
      if (recommendations && recommendations.length > 0) {
        setShowModal(true);
      }
    } else {
      setStatus('error');
      setMessage(res.error?.message || t`Une erreur est survenue lors de la souscription.`);
    }
  }

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (disabled) return;
    const formData = new FormData(e.currentTarget);
    const email = String(formData.get('email') || '').trim();
    void executeSubscribe(email);
  }

  const targetSelector =
    hasAlternate && alternateTarget ? (
      <div
        role="group"
        aria-label={t`Choisir la newsletter`}
        className="mb-3 inline-flex items-center gap-1 rounded-xl border border-border/60 bg-muted/40 p-1"
      >
        <Button
          type="button"
          variant={activeTarget === 'primary' ? 'soft' : 'ghost'}
          tone={activeTarget === 'primary' ? 'brand' : 'neutral'}
          size="xs"
          aria-pressed={activeTarget === 'primary'}
          onClick={() => handleSelectTarget('primary')}
          className="gap-1.5 cursor-pointer"
        >
          {isPrimarySubscribed && <Check className="w-3 h-3 shrink-0" />}
          <span className="truncate max-w-[160px]">{authorName || t`Publication`}</span>
        </Button>
        <Button
          type="button"
          variant={activeTarget === 'alternate' ? 'soft' : 'ghost'}
          tone={activeTarget === 'alternate' ? 'brand' : 'neutral'}
          size="xs"
          aria-pressed={activeTarget === 'alternate'}
          onClick={() => handleSelectTarget('alternate')}
          className="gap-1.5 cursor-pointer"
        >
          {isAlternateSubscribed && <Check className="w-3 h-3 shrink-0" />}
          <span className="truncate max-w-[160px]">{alternateTarget.name}</span>
        </Button>
      </div>
    ) : null;

  if (status === 'success') {
    return (
      <div className={cn('w-full max-w-md mx-auto', className)}>
        {targetSelector}
        {recommendations.length > 0 && (
          <RecommendationModal
            isOpen={showModal}
            onClose={() => setShowModal(false)}
            authorName={authorName}
            recommendations={recommendations}
            subscriberEmail={submittedEmail}
          />
        )}
        <div
          className={`p-6 text-center ${
            isBrutalist
              ? 'border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] bg-background'
              : 'bg-success/10 border border-success/20 rounded-xl'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-success/20 text-success-text flex items-center justify-center mx-auto mb-3">
            <Check className="w-5 h-5 stroke-[2.5]" />
          </div>
          <h4 className="text-lg font-bold text-success-text mb-1">
            {isDirectActive ? t`Abonnement confirmé !` : t`Plus qu'une étape !`}
          </h4>
          <p className="text-sm text-muted-foreground">{message}</p>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              setStatus('idle');
              setIsOtherEmailMode(true);
            }}
            className="mt-4 h-auto px-0 py-0 text-xs font-semibold hover:bg-transparent hover:underline cursor-pointer"
            style={accentColor ? { color: accentColor } : undefined}
          >
            {t`S'abonner avec une autre adresse`}
          </Button>
        </div>
      </div>
    );
  }

  if (isSubscribed) {
    return (
      <div className={cn('w-full max-w-md mx-auto font-[family:inherit]', className)}>
        {targetSelector}
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-left',
            isBrutalist
              ? 'border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] bg-background'
              : size === 'compact'
                ? 'rounded-lg border border-success/25 bg-success/10'
                : 'rounded-xl border border-success/25 bg-success/10'
          )}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-success-text">
            <Check className="w-4 h-4 shrink-0 stroke-[2.5]" />
            <span>{t`Abonné à la newsletter`}</span>
          </div>
          <a
            href={manageSubscriptionsUrl}
            className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            {t`Gérer mes abonnements`}
          </a>
        </div>
      </div>
    );
  }

  // 1-Click Subscription Mode for connected Qoefi user
  const isOneClickMode = Boolean(connectedEmail && !isOtherEmailMode);

  return (
    <div className={cn('w-full max-w-md mx-auto font-[family:inherit]', className)}>
      {targetSelector}
      {isOneClickMode ? (
        <div className="relative" ref={dropdownRef}>
          <div
            className={`flex items-stretch overflow-hidden transition-all ${
              isBrutalist
                ? 'border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] bg-background'
                : size === 'compact'
                  ? 'rounded-lg shadow-2xs border border-border/60'
                  : 'rounded-xl shadow-xs border border-border/60'
            }`}
          >
            {/* Primary 1-Click Subscribe Action */}
            <Button
              type="button"
              variant="solid"
              tone="neutral"
              disabled={disabled}
              loading={status === 'loading'}
              onClick={() => void executeSubscribe(connectedEmail!)}
              className={cn(
                'flex-1 min-w-0 rounded-none font-semibold font-[family:inherit] gap-2.5 cursor-pointer',
                size === 'compact' ? 'h-10 px-3.5 text-xs' : 'h-13 px-5 text-base',
                accentColor
                  ? 'bg-transparent text-on-media hover:bg-transparent hover:opacity-95'
                  : 'bg-foreground text-background hover:bg-foreground/90 dark:bg-paper dark:text-paper-foreground dark:hover:bg-paper/90',
                isBrutalist && 'uppercase tracking-wider'
              )}
              style={accentColor ? { backgroundColor: accentColor } : undefined}
              title={t`S'abonner immédiatement avec ${connectedEmail || ''}`}
            >
              {/* Le spinner ne remplace jamais le nom accessible : sans ce
                  texte, le bouton devenait « bouton, vide » pendant l'envoi. */}
              {status === 'loading' ? (
                <span className="sr-only">{t`S'abonner avec ${connectedEmail || ''}`}</span>
              ) : (
                <>
                  <Mail className="w-3.5 h-3.5 shrink-0 opacity-85" />
                  <span className="truncate">
                    {t`S'abonner avec`}{' '}
                    <span className="font-bold underline decoration-current/40 underline-offset-2">
                      {connectedEmail}
                    </span>
                  </span>
                </>
              )}
            </Button>

            {/* Chevron Dropdown Trigger - explicit width and shrink-0 to remain visible */}
            <Button
              type="button"
              variant="solid"
              tone="neutral"
              disabled={disabled || status === 'loading'}
              onClick={() => setIsDropdownOpen((prev) => !prev)}
              className={cn(
                'shrink-0 w-11 h-auto px-0 rounded-none border-l cursor-pointer',
                accentColor
                  ? 'bg-transparent border-on-media/20 text-on-media hover:bg-scrim/10'
                  : 'border-background/20 dark:border-scrim/20 bg-foreground text-background hover:bg-foreground/90 dark:bg-paper dark:text-paper-foreground dark:hover:bg-paper/90'
              )}
              style={accentColor ? { backgroundColor: accentColor } : undefined}
              title={t`Plus d'options d'inscription`}
              aria-label={t`Options d'inscription`}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`}
              />
            </Button>
          </div>

          {/* Sub-button to easily switch to another email */}
          <div className="flex justify-center mt-2">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setIsOtherEmailMode(true)}
              className="h-auto px-0 py-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground hover:underline cursor-pointer"
            >
              {t`Utiliser une autre adresse email`}
            </Button>
          </div>

          {/* Dropdown Menu */}
          {isDropdownOpen && (
            <div
              className={`absolute right-0 top-full mt-2 w-full sm:w-72 text-popover-foreground p-1.5 z-modal text-left ${
                isBrutalist
                  ? 'border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] bg-background'
                  : 'bg-popover border border-border/60 rounded-xl shadow-xl'
              }`}
            >
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setIsDropdownOpen(false);
                  void executeSubscribe(connectedEmail!);
                }}
                className="w-full h-auto justify-between px-3 py-2 text-xs font-medium rounded-lg hover:bg-muted/70 text-foreground cursor-pointer"
              >
                <div className="flex flex-col min-w-0 pr-2 text-left">
                  <span className="font-semibold">{t`Utiliser mon compte Qoefi`}</span>
                  <span className="text-muted-foreground truncate">{connectedEmail}</span>
                </div>
                <Check className="w-3.5 h-3.5 text-primary shrink-0" />
              </Button>

              <div className="h-px bg-border/40 my-1" />

              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setIsDropdownOpen(false);
                  setIsOtherEmailMode(true);
                }}
                className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-medium rounded-lg hover:bg-muted/70 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>{t`S'abonner avec une autre adresse...`}</span>
              </Button>
            </div>
          )}
        </div>
      ) : !connectedEmail && !isOtherEmailMode ? (
        /* Guest Mode: 1-Click with Qoefi button + Divider + Standard Email Form */
        <div className="flex flex-col gap-3">
          <a
            href={qoefiSubscribeUrl}
            className={`w-full font-semibold font-[family:inherit] transition-all flex items-center justify-center gap-2.5 cursor-pointer no-underline ${
              size === 'compact' ? 'h-10 px-3.5 text-xs' : 'h-13 px-5 text-sm sm:text-base'
            } ${
              isBrutalist
                ? 'border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] uppercase tracking-wider bg-background text-foreground hover:bg-muted'
                : `${size === 'compact' ? 'rounded-lg' : 'rounded-xl'} ${
                    accentColor
                      ? 'text-on-media shadow-xs hover:opacity-95'
                      : 'bg-foreground text-background shadow-xs hover:bg-foreground/90 dark:bg-paper dark:text-paper-foreground dark:hover:bg-paper/90'
                  }`
            }`}
            style={!isBrutalist && accentColor ? { backgroundColor: accentColor } : undefined}
          >
            <Sparkles className="w-4 h-4 shrink-0 opacity-85" />
            <span>{t`S'abonner en 1 clic avec Qoefi`}</span>
          </a>

          <div className="flex items-center gap-3 my-0.5">
            <div className="flex-1 h-px bg-border/50" />
            <span className="type-size-xs font-medium uppercase tracking-wider text-muted-foreground/70 select-none">
              {t`ou avec votre adresse email`}
            </span>
            <div className="flex-1 h-px bg-border/50" />
          </div>

          <form onSubmit={handleFormSubmit} className="flex flex-col gap-2">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input type="hidden" name="publisherId" value={activePublisherId} />
              <Input
                type="email"
                name="email"
                required
                disabled={disabled || status === 'loading'}
                aria-busy={status === 'loading'}
                placeholder={placeholder || t`Votre adresse email`}
                className={cn(
                  'flex-1 font-[family:inherit] transition-all',
                  size === 'compact'
                    ? 'h-10 px-3.5 text-sm rounded-lg border-border shadow-2xs focus-visible:ring-1 focus-visible:ring-foreground focus-visible:border-foreground'
                    : isBrutalist
                      ? 'h-13 px-4 text-base rounded-none border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] bg-background text-foreground focus-visible:ring-0 focus-visible:border-foreground'
                      : 'h-13 px-4 text-base rounded-xl border-input shadow-xs focus-visible:ring-2 focus-visible:ring-foreground/20 focus-visible:border-input'
                )}
              />
              <Button
                type="submit"
                variant="solid"
                tone="neutral"
                disabled={disabled}
                loading={status === 'loading'}
                className={cn(
                  'font-semibold font-[family:inherit] gap-2 cursor-pointer shrink-0',
                  size === 'compact'
                    ? 'h-10 px-4 text-sm rounded-lg shadow-2xs whitespace-nowrap'
                    : isBrutalist
                      ? 'h-13 px-7 text-base rounded-none border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] uppercase tracking-wider'
                      : 'h-13 px-7 text-base rounded-xl shadow-xs',
                  accentColor
                    ? 'bg-transparent text-on-media hover:bg-transparent hover:opacity-95'
                    : 'bg-foreground text-background hover:bg-foreground/90 dark:bg-paper dark:text-paper-foreground dark:hover:bg-paper/90'
                )}
                style={accentColor ? { backgroundColor: accentColor } : undefined}
              >
                {status === 'loading' ? (
                  <span className="sr-only">{buttonText || t`S'abonner`}</span>
                ) : (
                  buttonText || t`S'abonner`
                )}
              </Button>
            </div>
          </form>
        </div>
      ) : (
        /* Explicit Other Email Input Mode for connected user */
        <form onSubmit={handleFormSubmit} className="flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input type="hidden" name="publisherId" value={activePublisherId} />
            <Input
              type="email"
              name="email"
              required
              disabled={disabled || status === 'loading'}
              autoFocus={isOtherEmailMode}
              placeholder={placeholder || t`Votre adresse email`}
              className={cn(
                'flex-1 transition-all',
                size === 'compact'
                  ? 'h-10 px-3.5 text-sm rounded-lg border-border shadow-2xs focus-visible:ring-1 focus-visible:ring-foreground focus-visible:border-foreground'
                  : isBrutalist
                    ? 'h-13 px-4 text-base rounded-none border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] bg-background text-foreground focus-visible:ring-0 focus-visible:border-foreground'
                    : 'h-13 px-4 text-base rounded-xl border-input shadow-xs focus-visible:ring-2 focus-visible:ring-foreground/20 focus-visible:border-input'
              )}
            />
            <Button
              type="submit"
              variant="solid"
              tone="neutral"
              disabled={disabled}
              loading={status === 'loading'}
              className={cn(
                'font-semibold gap-2 cursor-pointer shrink-0',
                size === 'compact'
                  ? 'h-10 px-4 text-sm rounded-lg shadow-2xs whitespace-nowrap'
                  : isBrutalist
                    ? 'h-13 px-7 text-base rounded-none border-2 border-foreground shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] uppercase tracking-wider'
                    : 'h-13 px-7 text-base rounded-xl shadow-xs',
                accentColor
                  ? 'bg-transparent text-on-media hover:bg-transparent hover:opacity-95'
                  : 'bg-foreground text-background hover:bg-foreground/90 dark:bg-paper dark:text-paper-foreground dark:hover:bg-paper/90'
              )}
              style={accentColor ? { backgroundColor: accentColor } : undefined}
            >
              {status === 'loading' ? (
                <span className="sr-only">{buttonText || t`S'abonner`}</span>
              ) : (
                buttonText || t`S'abonner`
              )}
            </Button>
          </div>

          {connectedEmail && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setIsOtherEmailMode(false)}
              className="self-center h-auto px-0 py-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground mt-1 cursor-pointer"
            >
              {t`Revenir à mon compte Qoefi (${connectedEmail})`}
            </Button>
          )}
        </form>
      )}

      {helperText && <p className="mt-2 type-size-sm text-muted-foreground/70">{helperText}</p>}

      {status === 'error' && (
        // `role="alert"` : le refus du serveur apparaît hors du parcours de
        // lecture — sans annonce, un lecteur d'écran ne l'entend jamais.
        <p role="alert" className="mt-3 text-sm text-destructive-text text-center">
          {message}
        </p>
      )}
    </div>
  );
}
