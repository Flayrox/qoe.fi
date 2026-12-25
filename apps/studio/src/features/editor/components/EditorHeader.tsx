'use client';

import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  CloudOff,
  ExternalLink,
  GitCompare,
  History,
  Loader2,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Unlock,
  UsersRound,
} from 'lucide-react';
import { cn } from '@qoe/utils';
import { routes } from '@qoe/config';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';
import { Tooltip } from '@qoe/ui/tooltip';
import type { EditorCapabilities } from '@qoe/sdk/actions/articles';
import type { AutoSaveStatus } from '@qoe/sdk';
import { useModKey } from '../hooks/useModKey';
import type { CollaborationStatus } from '../hooks/useCollaborationSession';

export interface EditorHeaderProps {
  isNew: boolean;
  isPremium: boolean;
  published: boolean;
  status: string;
  scheduledAt: string | null;
  previewHref?: string;
  capabilities?: EditorCapabilities;
  collaborationConnected: boolean;
  collaborationPeerCount: number;
  collaborationStatus: CollaborationStatus;
  collaborationSynced: boolean;
  collaborationUnsyncedChanges: number;
  collaborationError: string | null;
  onRetryCollaboration: () => void;
  showCollaboration: boolean;
  isSaving: boolean;
  autoSaveStatus: AutoSaveStatus;
  autoSaveError: string | null;
  hasUnsavedChanges: boolean;
  hasUnpublishedChanges?: boolean;
  lastSaved: Date | null;
  settingsOpen: boolean;
  onBack?: () => void;
  onOpenAnalytics: () => void;
  onOpenHistory?: () => void;
  onOpenReaderPreview: () => void;
  onToggleSettings: () => void;
  onOpenSchedule: () => void;
  onTogglePremium: () => void;
  onPublish: () => void;
  onUpdateLive: () => void;
  onSubmitReview: () => void;
  onOpenDiff?: () => void;
  onSave: () => void;
  onRetryAutoSave: () => void;
}

/** « 25 oct. 09:00 » — date de programmation lisible dans le badge d'état. */
function formatScheduleDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SaveState({
  isSaving,
  autoSaveStatus,
  autoSaveError,
  hasUnsavedChanges,
  lastSaved,
  onRetryAutoSave,
}: Pick<
  EditorHeaderProps,
  | 'isSaving'
  | 'autoSaveStatus'
  | 'autoSaveError'
  | 'hasUnsavedChanges'
  | 'lastSaved'
  | 'onRetryAutoSave'
>) {
  const MOD = useModKey();
  if (isSaving || autoSaveStatus === 'saving') {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        {t`Enregistrement…`}
      </span>
    );
  }
  if (autoSaveStatus === 'error') {
    return (
      <span className="flex max-w-[320px] items-center gap-1.5 type-size-xs text-destructive-text">
        <AlertCircle className="size-3 shrink-0" />
        <span className="truncate">
          {t`Échec de l'enregistrement`}
          {autoSaveError ? ` — ${autoSaveError}` : ''}
        </span>
        <Button variant="ghost" tone="danger" size="xs" onClick={onRetryAutoSave}>
          <RotateCcw />
          {t`Réessayer`}
        </Button>
      </span>
    );
  }
  if (autoSaveStatus === 'saved') {
    return (
      <span className="flex items-center gap-1.5 type-size-xs text-muted-foreground">
        <Check className="size-3 text-success-text" />
        {t`Brouillon enregistré`}
        {lastSaved ? ' ' + t`à ${lastSaved.toLocaleTimeString()}` : ''}
      </span>
    );
  }
  if (hasUnsavedChanges) {
    return (
      <span className="type-size-xs whitespace-nowrap text-muted-foreground">
        {t`Modifications en cours… (${MOD}S)`}
      </span>
    );
  }
  if (lastSaved) {
    return (
      <span className="flex items-center gap-1.5 type-size-xs whitespace-nowrap text-muted-foreground">
        <Check className="size-3.5" />
        {t`Sauvegardé à`} {lastSaved.toLocaleTimeString()}
      </span>
    );
  }
  return null;
}

export function EditorHeader(props: EditorHeaderProps) {
  const {
    isNew,
    isPremium,
    published,
    status,
    scheduledAt,
    previewHref,
    capabilities,
    collaborationConnected,
    collaborationPeerCount,
    collaborationStatus,
    collaborationSynced,
    collaborationUnsyncedChanges,
    collaborationError,
    onRetryCollaboration,
    showCollaboration,
    settingsOpen,
    onBack,
    onOpenAnalytics,
    onOpenHistory,
    onOpenReaderPreview,
    onToggleSettings,
    onOpenSchedule,
    onTogglePremium,
    onPublish,
    onUpdateLive,
    onSubmitReview,
    onSave,
  } = props;

  const isSubmitter = Boolean(capabilities?.isMedia && !capabilities?.canPublish);
  // Une date illisible ne doit pas produire « Programmé · » suivi de rien.
  const scheduleLabel = scheduledAt ? formatScheduleDate(scheduledAt) : '';

  return (
    <div className="@container flex flex-col gap-3 border-b border-border/40 pb-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2">
          {onBack ? (
            <Tooltip content={t`Retour aux articles`}>
              <Button
                variant="ghost"
                size="sm"
                shape="icon"
                onClick={onBack}
                aria-label={t`Retour`}
                className="-ml-1.5"
              >
                <ArrowLeft />
              </Button>
            </Tooltip>
          ) : null}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">
                {isNew ? t`Nouvel écrit` : t`Édition`}
              </h1>
              {showCollaboration ? (
                <>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 type-size-micro font-medium',
                      collaborationStatus === 'error'
                        ? 'bg-destructive/10 text-destructive-text'
                        : collaborationStatus === 'disconnected'
                          ? 'bg-highlight/10 text-highlight'
                          : collaborationConnected && collaborationSynced
                            ? 'bg-primary/10 text-primary'
                            : 'bg-muted text-muted-foreground'
                    )}
                    data-testid="collaboration-status"
                    data-status={collaborationStatus}
                  >
                    <UsersRound className="size-3" />
                    {collaborationStatus === 'error'
                      ? t`Co-édition indisponible`
                      : collaborationStatus === 'disconnected'
                        ? t`Hors ligne`
                        : !collaborationConnected || collaborationStatus === 'connecting'
                          ? t`Connexion…`
                          : !collaborationSynced
                            ? t`Synchronisation…`
                            : collaborationPeerCount > 0
                              ? t`${collaborationPeerCount + 1} éditeurs`
                              : t`Co-édition`}
                  </span>
                  {collaborationUnsyncedChanges > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-highlight/10 px-1.5 py-0.5 type-size-micro font-medium text-highlight">
                      {t`${collaborationUnsyncedChanges} en attente`}
                    </span>
                  ) : null}
                  {(collaborationStatus === 'disconnected' || collaborationStatus === 'error') && (
                    <Tooltip content={t`Reconnecter la co-édition`}>
                      <Button
                        variant="ghost"
                        size="xs"
                        shape="icon"
                        onClick={onRetryCollaboration}
                        aria-label={t`Reconnecter la co-édition`}
                      >
                        <RefreshCw className="size-3" />
                      </Button>
                    </Tooltip>
                  )}
                </>
              ) : null}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 type-size-xs text-muted-foreground">
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5',
                  published
                    ? 'bg-success/10 text-success-text'
                    : status === 'SCHEDULED' || scheduledAt || status === 'SUBMITTED'
                      ? 'bg-highlight/10 text-highlight'
                      : 'bg-muted/60 text-muted-foreground'
                )}
              >
                {published ? (
                  <CheckCircle2 className="size-3" />
                ) : status === 'SUBMITTED' ? (
                  <Clock className="size-3" />
                ) : (
                  <CalendarClock className="size-3" />
                )}
                {published
                  ? t`En ligne`
                  : status === 'SUBMITTED'
                    ? t`En revue`
                    : status === 'SCHEDULED' || scheduledAt
                      ? scheduleLabel
                        ? t`Programmé · ${scheduleLabel}`
                        : t`Programmé`
                      : t`Brouillon`}
              </span>
              <SaveState {...props} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <Tooltip content={t`Statistiques de cet article`}>
            <Button
              variant="outline"
              size="sm"
              shape="icon"
              onClick={onOpenAnalytics}
              aria-label={t`Analyses`}
            >
              <BarChart3 />
            </Button>
          </Tooltip>

          {onOpenHistory ? (
            <Tooltip content={t`Historique de publication`}>
              <Button
                variant="outline"
                size="sm"
                shape="icon"
                onClick={onOpenHistory}
                aria-label={t`Historique de publication`}
              >
                <History />
              </Button>
            </Tooltip>
          ) : null}

          <Tooltip
            content={
              scheduledAt ? t`Programmation active — modifier` : t`Programmer la publication`
            }
          >
            <Button
              variant="outline"
              size="sm"
              shape="icon"
              onClick={onOpenSchedule}
              aria-label={t`Programmer`}
              className={scheduledAt ? 'bg-highlight/10 text-highlight' : undefined}
            >
              <CalendarClock />
            </Button>
          </Tooltip>

          <Tooltip content={t`Ouvrir l'agenda`}>
            <Button
              asChild
              variant="outline"
              size="sm"
              shape="icon"
              aria-label={t`Ouvrir l'agenda`}
            >
              <a href={routes.studio.agenda()}>
                <CalendarDays />
              </a>
            </Button>
          </Tooltip>

          <Tooltip content={isPremium ? t`Article Premium` : t`Article gratuit`}>
            <Button
              variant="outline"
              size="sm"
              shape="icon"
              onClick={onTogglePremium}
              aria-label={isPremium ? t`Article Premium` : t`Article gratuit`}
              className={isPremium ? 'bg-highlight/10 text-highlight' : undefined}
            >
              {isPremium ? <Lock /> : <Unlock />}
            </Button>
          </Tooltip>

          <Button
            variant={settingsOpen ? 'soft' : 'outline'}
            tone={settingsOpen ? 'brand' : 'neutral'}
            size="sm"
            onClick={onToggleSettings}
          >
            <Settings />
            <span className="hidden md:inline">{t`Options`}</span>
          </Button>

          <Tooltip content={t`Aperçu lecteur (bureau, tablette, mobile)`}>
            <Button
              variant="outline"
              size="sm"
              shape="icon"
              onClick={onOpenReaderPreview}
              aria-label={t`Aperçu lecteur`}
            >
              <MonitorSmartphone />
            </Button>
          </Tooltip>

          {previewHref ? (
            <Tooltip content={t`Ouvrir la page publique`}>
              <Button asChild variant="outline" size="sm" shape="icon" aria-label={t`Aperçu`}>
                <a href={previewHref} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                </a>
              </Button>
            </Tooltip>
          ) : null}

          <Button variant="solid" tone="brand" size="sm" onClick={onSave} disabled={props.isSaving}>
            {t`Enregistrer`}
          </Button>

          {published &&
          (props.hasUnpublishedChanges || props.hasUnsavedChanges) &&
          props.onOpenDiff ? (
            <Tooltip content={t`Comparer avec la version publiée`}>
              <Button variant="outline" size="sm" onClick={props.onOpenDiff}>
                <GitCompare />
                <span className="hidden sm:inline">{t`Comparer`}</span>
              </Button>
            </Tooltip>
          ) : null}

          {isSubmitter ? (
            status !== 'SUBMITTED' ? (
              <Button variant="solid" tone="brand" size="sm" onClick={onSubmitReview}>
                <Send />
                <span className="hidden sm:inline">
                  {published ? t`Soumettre les modifications` : t`Soumettre`}
                </span>
              </Button>
            ) : null
          ) : published ? (
            <Button
              variant={props.hasUnsavedChanges ? 'solid' : 'soft'}
              tone="brand"
              size="sm"
              onClick={onUpdateLive}
              disabled={props.isSaving}
            >
              <Send />
              <span className="hidden sm:inline">
                {props.hasUnsavedChanges ? t`Mettre à jour` : t`Version en ligne`}
              </span>
            </Button>
          ) : (
            <Button variant="solid" tone="brand" size="sm" onClick={onPublish}>
              <Send />
              <span className="hidden sm:inline">{t`Publier`}</span>
            </Button>
          )}
        </div>
      </div>

      {showCollaboration &&
      (collaborationStatus === 'disconnected' || collaborationStatus === 'error') ? (
        <div
          role="status"
          className="flex flex-wrap items-start gap-2 rounded-control border border-highlight/25 bg-highlight/10 px-3 py-2 type-size-xs text-highlight"
        >
          <CloudOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {collaborationStatus === 'error'
                ? t`La co-édition est indisponible.`
                : t`Connexion de co-édition interrompue.`}
            </p>
            <p className="mt-0.5 text-highlight/90">
              {collaborationError ??
                t`Vos modifications restent dans le document local et seront fusionnées à la reconnexion.`}
            </p>
          </div>
          <Button variant="outline" size="xs" onClick={onRetryCollaboration}>
            <RefreshCw className="size-3" />
            {t`Réessayer`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
