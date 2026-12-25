'use client';

// =====================================================================
// 👋 WelcomeFlow — visite guidée de première visite (pages publiques)
// =====================================================================
// Parcours court et mémorisé : présentation, choix du thème (appliqué
// immédiatement, partagé entre les apps par le cookie de thème) et quelques
// centres d'intérêt. La dernière étape mène au fil public. Tout est local :
// aucune donnée n'est envoyée avant que le visiteur choisisse de créer un
// compte. Le dialogue repose sur `Dialog` (react-aria) : piège du focus,
// fermeture à Échap et restitution du focus.
// =====================================================================

import React, { useState } from 'react';
import { Check, Moon, Sun, X, Sparkles, ArrowRight, Compass } from 'lucide-react';
import { useTheme } from 'next-themes';
import {
  WELCOME_INTERESTS,
  WELCOME_MAX_INTERESTS,
  WELCOME_VERSION,
  toggleWelcomeInterest,
  welcomeInterestLabel,
  type WelcomeLocale,
} from '@qoe/config/welcome';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../primitives/dialog/dialog';
import { Button } from '../primitives/button/button';
import { IconButton } from '../primitives/icon-button/icon-button';
import { readWelcomeState, writeWelcomeState } from './welcome-storage';

type Step = 'intro' | 'theme' | 'interests';

const COPY = {
  fr: {
    dialogLabel: 'Bienvenue sur qoefi',
    dismiss: 'Plus tard',
    close: 'Fermer la visite guidée',
    eyebrow: 'Bienvenue sur qoefi',
    introTitle: 'Un espace calme pour lire et écrire.',
    introBody:
      'qoefi réunit des auteurs indépendants, des médias et des lecteurs sur une plateforme européenne, sans publicité ni algorithme marchand.',
    introPoints: [
      'Des articles de fond, des pensées et des newsletters.',
      'Des abonnements directs aux auteurs que vous suivez.',
      'Un lecteur qui respecte votre attention et vos données.',
    ],
    introCta: 'Choisir mon thème',
    skip: 'Passer pour l’instant',
    themeTitle: 'Choisissez votre ambiance.',
    themeBody:
      'Le thème s’applique tout de suite et vous suit d’une page à l’autre. Vous pourrez en changer à tout moment.',
    light: 'Clair',
    lightHint: 'Fond clair, texte sombre',
    dark: 'Sombre',
    darkHint: 'Fond sombre, texte clair',
    back: 'Retour',
    next: 'Continuer',
    interestsTitle: 'Quels sujets vous intéressent ?',
    interestsBody:
      'Choisissez jusqu’à 4 sujets pour personnaliser votre découverte. Vous pourrez les modifier plus tard.',
    interestsCount: (count: number, max: number) =>
      `${count}/${max} sélectionné${count > 1 ? 's' : ''}`,
    interestsMax: 'Maximum atteint : retirez un sujet pour en ajouter un autre.',
    openFeed: 'Ouvrir le fil',
    stepLabel: (step: number) => `Étape ${step} sur 3`,
  },
  en: {
    dialogLabel: 'Welcome to qoefi',
    dismiss: 'Later',
    close: 'Close the guided tour',
    eyebrow: 'Welcome to qoefi',
    introTitle: 'A calm space to read and write.',
    introBody:
      'qoefi brings together independent writers, media and readers on a European platform, with no advertising and no commercial algorithm.',
    introPoints: [
      'In-depth articles, thoughts and newsletters.',
      'Direct subscriptions to the authors you follow.',
      'A reader that respects your attention and your data.',
    ],
    introCta: 'Choose my theme',
    skip: 'Skip for now',
    themeTitle: 'Choose your mood.',
    themeBody:
      'The theme applies right away and follows you from page to page. You can change it at any time.',
    light: 'Light',
    lightHint: 'Light background, dark text',
    dark: 'Dark',
    darkHint: 'Dark background, light text',
    back: 'Back',
    next: 'Continue',
    interestsTitle: 'Which topics interest you?',
    interestsBody: 'Pick up to 4 topics to shape your discovery. You can change them later.',
    interestsCount: (count: number, max: number) => `${count}/${max} selected`,
    interestsMax: 'Limit reached: remove a topic to add another one.',
    openFeed: 'Open the feed',
    stepLabel: (step: number) => `Step ${step} of 3`,
  },
} as const;

export interface WelcomeDonePayload {
  theme: 'light' | 'dark';
  interests: string[];
}

export interface WelcomeDialogProps {
  open: boolean;
  locale?: string;
  feedHref: string;
  onDone?: (payload: WelcomeDonePayload) => void;
  onDismiss?: () => void;
  navigate?: (href: string) => void;
}

function resolveLocale(locale?: string): WelcomeLocale {
  return locale?.toLowerCase().startsWith('en') ? 'en' : 'fr';
}

export function WelcomeDialog({
  open,
  locale,
  feedHref,
  onDone,
  onDismiss,
  navigate = (href) => window.location.assign(href),
}: WelcomeDialogProps) {
  const copy = COPY[resolveLocale(locale)];
  const { resolvedTheme, setTheme } = useTheme();
  const [step, setStep] = useState<Step>('intro');
  const [themeChoice, setThemeChoice] = useState<'light' | 'dark'>(
    resolvedTheme === 'dark' ? 'dark' : 'light'
  );
  const [interests, setInterests] = useState<string[]>([]);

  const stepNumber = step === 'intro' ? 1 : step === 'theme' ? 2 : 3;

  const chooseTheme = (next: 'light' | 'dark') => {
    setThemeChoice(next);
    setTheme(next);
  };

  const finish = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onDone?.({ theme: themeChoice, interests });
    try {
      const target = new URL(feedHref, window.location.origin);
      const samePage =
        target.origin === window.location.origin &&
        target.pathname === window.location.pathname &&
        target.search === window.location.search;
      if (!samePage) navigate(feedHref);
    } catch {
      navigate(feedHref);
    }
  };

  return (
    <Dialog
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onDismiss?.();
      }}
      isDismissable
      size="xl"
    >
      <DialogContent
        size="xl"
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 sm:max-w-2xl sm:p-0"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3 sm:px-6">
          <p className="flex items-center gap-1.5 type-size-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="size-3.5" aria-hidden />
            {copy.eyebrow}
          </p>
          <div className="flex items-center gap-2">
            <span className="type-size-micro text-muted-foreground" aria-hidden>
              {stepNumber}/3
            </span>
            <IconButton
              label={copy.close}
              tooltip={false}
              size="sm"
              onClick={() => onDismiss?.()}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </IconButton>
          </div>
        </div>

        <div className="px-5 py-6 sm:px-6">
          <p className="sr-only" aria-live="polite">
            {copy.stepLabel(stepNumber)}
          </p>

          {step === 'intro' && (
            <div className="space-y-4">
              <DialogTitle className="text-2xl font-bold tracking-tight sm:text-3xl">
                {copy.introTitle}
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                {copy.introBody}
              </DialogDescription>
              <ul className="space-y-2 pt-1">
                {copy.introPoints.map((point) => (
                  <li key={point} className="flex items-start gap-2 text-sm text-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {step === 'theme' && (
            <div className="space-y-4">
              <DialogTitle className="text-2xl font-bold tracking-tight sm:text-3xl">
                {copy.themeTitle}
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                {copy.themeBody}
              </DialogDescription>
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                {(['light', 'dark'] as const).map((option) => {
                  const selected = themeChoice === option;
                  const label = option === 'light' ? copy.light : copy.dark;
                  const Icon = option === 'light' ? Sun : Moon;
                  return (
                    <Button
                      key={option}
                      type="button"
                      variant={selected ? 'solid' : 'outline'}
                      tone="neutral"
                      size="lg"
                      aria-pressed={selected}
                      onClick={() => chooseTheme(option)}
                      className="h-auto w-full justify-start gap-3 py-3"
                    >
                      <span
                        className={
                          option === 'light'
                            ? 'flex size-9 items-center justify-center rounded-lg border border-border bg-background text-foreground'
                            : 'flex size-9 items-center justify-center rounded-lg border border-border bg-foreground text-background'
                        }
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="flex flex-col items-start text-left">
                        <span className="text-sm font-semibold">{label}</span>
                        <span className="type-size-micro font-normal opacity-80">
                          {option === 'light' ? copy.lightHint : copy.darkHint}
                        </span>
                      </span>
                      {selected && <Check className="ml-auto size-4" aria-hidden />}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 'interests' && (
            <div className="space-y-4">
              <DialogTitle className="text-2xl font-bold tracking-tight sm:text-3xl">
                {copy.interestsTitle}
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed">
                {copy.interestsBody}
              </DialogDescription>
              <div className="flex flex-wrap gap-2 pt-2">
                {WELCOME_INTERESTS.map((interest) => {
                  const selected = interests.includes(interest.id);
                  return (
                    <Button
                      key={interest.id}
                      type="button"
                      variant={selected ? 'solid' : 'outline'}
                      tone={selected ? 'brand' : 'neutral'}
                      size="sm"
                      aria-pressed={selected}
                      onClick={() =>
                        setInterests((current) => toggleWelcomeInterest(current, interest.id))
                      }
                      className="rounded-full"
                    >
                      {selected && <Check className="size-3.5" aria-hidden />}
                      {welcomeInterestLabel(interest.id, resolveLocale(locale))}
                    </Button>
                  );
                })}
              </div>
              <p className="flex items-center justify-between gap-3 type-size-xs text-muted-foreground">
                <span>{copy.interestsCount(interests.length, WELCOME_MAX_INTERESTS)}</span>
                {interests.length >= WELCOME_MAX_INTERESTS && (
                  <span className="text-foreground" role="status">
                    {copy.interestsMax}
                  </span>
                )}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-4 sm:px-6">
          {step === 'intro' ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => onDismiss?.()}>
              {copy.skip}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStep(step === 'interests' ? 'theme' : 'intro')}
            >
              {copy.back}
            </Button>
          )}

          {step === 'intro' && (
            <Button
              type="button"
              variant="solid"
              tone="brand"
              size="md"
              onClick={() => setStep('theme')}
            >
              {copy.introCta}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          )}
          {step === 'theme' && (
            <Button
              type="button"
              variant="solid"
              tone="brand"
              size="md"
              onClick={() => setStep('interests')}
            >
              {copy.next}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          )}
          {step === 'interests' && (
            <Button asChild variant="solid" tone="brand" size="md">
              <a href={feedHref} onClick={finish}>
                <Compass className="size-4" aria-hidden />
                {copy.openFeed}
                <ArrowRight className="size-4" aria-hidden />
              </a>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export interface WelcomeGateProps {
  feedHref: string;
  locale?: string;
  /** Permet de ne pas ouvrir la visite pour un visiteur déjà connecté. */
  enabled?: boolean;
  navigate?: (href: string) => void;
}

/**
 * Ouvre automatiquement la visite guidée à la première visite, puis mémorise
 * le choix (terminée ou passée) pour ne pas la réafficher à chaque page.
 */
export function WelcomeGate({ feedHref, locale, enabled = true, navigate }: WelcomeGateProps) {
  const [open, setOpen] = useState(false);

  React.useEffect(() => {
    if (!enabled) {
      setOpen(false);
      return;
    }
    const stored = readWelcomeState();
    if (stored && (stored.status === 'done' || stored.status === 'dismissed')) return;
    setOpen(true);
  }, [enabled]);

  if (!open) return null;

  const rememberDismissed = () => {
    writeWelcomeState({
      version: WELCOME_VERSION,
      status: 'dismissed',
      interests: [],
    });
    setOpen(false);
  };

  return (
    <WelcomeDialog
      open
      locale={locale}
      feedHref={feedHref}
      navigate={navigate}
      onDismiss={rememberDismissed}
      onDone={({ theme, interests }) => {
        writeWelcomeState({
          version: WELCOME_VERSION,
          status: 'done',
          theme,
          interests,
        });
        setOpen(false);
      }}
    />
  );
}
