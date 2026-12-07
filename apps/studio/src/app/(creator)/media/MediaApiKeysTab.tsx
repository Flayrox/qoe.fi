'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { t } from '@lingui/core/macro';
import {
  Key,
  Plus,
  Loader2,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  AlertCircle,
  PenLine,
} from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import { ConfirmDialog } from '@qoe/ui/confirm-dialog';
import { Button } from '@qoe/ui/button';
import { Checkbox } from '@qoe/ui/checkbox';
import { HoldToDeleteButton } from '@qoe/ui/hold-to-delete';

import { useConfirmAction } from '@/lib/use-confirm-action';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@qoe/ui/dialog';
import { Input } from '@qoe/ui/input';
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@qoe/ui/table';
import { Tooltip } from '@qoe/ui/tooltip';
import { toast } from '@qoe/ui/toast';
import { cn } from '@qoe/utils';
import {
  listMediaApiKeysAction,
  createMediaApiKeyAction,
  updateMediaApiKeyAction,
  rotateMediaApiKeyAction,
  revokeMediaApiKeyAction,
  type MediaApiKeyInfo,
} from './actions';
import { attemptWithStepUp, notifyActionFailure } from '@/lib/authz-feedback';
import { formatDate } from '@qoe/formatters';

const MEDIA_SCOPES = ['READ', 'WRITE', 'ANALYTICS'] as const;
type MediaScope = (typeof MEDIA_SCOPES)[number];

const SCOPE_META: Record<
  MediaScope,
  { label: string; desc: () => string; tone: 'brand' | 'success' | 'vivid' }
> = {
  READ: {
    label: 'READ',
    desc: () => t`Lecture des articles, profils et catégories publiques`,
    tone: 'brand',
  },
  WRITE: {
    label: 'WRITE',
    desc: () => t`Création et publication de contenus au nom du média`,
    tone: 'success',
  },
  ANALYTICS: {
    label: 'ANALYTICS',
    desc: () => t`Accès aux métriques de lecture et d'audience du média`,
    tone: 'vivid',
  },
};

interface MediaApiKeysTabProps {
  mediaId: string;
  mediaName: string;
}

export function MediaApiKeysTab({ mediaId, mediaName }: MediaApiKeysTabProps) {
  const [keys, setKeys] = useState<MediaApiKeyInfo[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal Create
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<MediaScope[]>(['READ', 'WRITE']);
  const [isCreating, setIsCreating] = useState(false);

  // Modal Secret (One-time display)
  const [secretModalData, setSecretModalData] = useState<{
    secret: string;
    mode: 'created' | 'rotated';
    keyName: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  /** Minuteur de la coche : annulé à chaque copie pour ne pas éteindre la
   * confirmation d'un secret plus récent, et au démontage. */
  const copyTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    []
  );

  // Rename modal / inline
  const [renameData, setRenameData] = useState<{ id: string; name: string } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);

  // Rotation & Revocation
  const [rotatingKeyId, setRotatingKeyId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    const res = await listMediaApiKeysAction(mediaId);
    setLoading(false);
    if (res.success) {
      setKeys(res.keys);
    } else {
      notifyActionFailure(res, t`Impossible de charger les clés API`);
    }
  }, [mediaId]);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const handleCopy = async (text: string) => {
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Le secret n'est affiché qu'une fois : une copie refusée doit être
      // annoncée tout de suite, sinon la fenêtre se ferme sans la clé.
      setCopied(false);
      toast.error(t`Copie impossible : sélectionnez le secret à la main.`);
      return;
    }
    setCopied(true);
    toast.success(t`Clé copiée dans le presse-papiers.`);
    copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleScope = (scope: MediaScope) => {
    if (newKeyScopes.includes(scope)) {
      if (newKeyScopes.length === 1) {
        toast.error(t`Une clé API doit comporter au moins un scope.`);
        return;
      }
      setNewKeyScopes(newKeyScopes.filter((s) => s !== scope));
    } else {
      setNewKeyScopes([...newKeyScopes, scope]);
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      toast.error(t`Le nom de la clé est requis.`);
      return;
    }
    if (newKeyScopes.length === 0) {
      toast.error(t`Sélectionnez au moins une permission.`);
      return;
    }

    setIsCreating(true);
    const res = await attemptWithStepUp(
      () => createMediaApiKeyAction(mediaId, newKeyName.trim(), newKeyScopes),
      { fallback: t`Erreur lors de la création de la clé API` }
    );
    setIsCreating(false);

    if (res.success && res.key) {
      setShowCreateModal(false);
      setNewKeyName('');
      setNewKeyScopes(['READ', 'WRITE']);
      setSecretModalData({
        secret: res.key.secret,
        mode: 'created',
        keyName: res.key.name,
      });
      fetchKeys();
    }
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameData || !renameData.name.trim()) return;

    setIsRenaming(true);
    const res = await attemptWithStepUp(
      () => updateMediaApiKeyAction(mediaId, renameData.id, renameData.name.trim()),
      { fallback: t`Erreur de renommage` }
    );
    setIsRenaming(false);

    if (res.success) {
      toast.success(t`Nom de la clé mis à jour.`);
      setRenameData(null);
      fetchKeys();
    }
  };

  const { action: confirmAction, requestConfirm, closeConfirm } = useConfirmAction();

  const performRotate = async (key: MediaApiKeyInfo) => {
    setRotatingKeyId(key.id);
    const res = await attemptWithStepUp(() => rotateMediaApiKeyAction(mediaId, key.id), {
      fallback: t`Erreur lors de la rotation de la clé`,
    });
    setRotatingKeyId(null);

    if (res.success && res.key) {
      setSecretModalData({
        secret: res.key.secret,
        mode: 'rotated',
        keyName: key.name,
      });
      fetchKeys();
    }
  };

  const handleRotate = (key: MediaApiKeyInfo) => {
    requestConfirm({
      title: t`Faire tourner la clé "${key.name}" ?`,
      description: t`L'ancien secret cesse immédiatement de fonctionner.`,
      confirmLabel: t`Faire tourner la clé`,
      destructive: true,
      onConfirm: () => performRotate(key),
    });
  };

  const handleRevoke = async (keyId: string) => {
    setRevokingKeyId(keyId);
    const res = await attemptWithStepUp(() => revokeMediaApiKeyAction(mediaId, keyId), {
      fallback: t`Erreur lors de la révocation de la clé`,
    });
    setRevokingKeyId(null);
    setConfirmRevokeId(null);

    if (res.success) {
      toast.success(t`Clé API révoquée.`);
      fetchKeys();
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
          {t`Ces clés agissent au nom de ${mediaName} : automatiser des publications, connecter un outil éditorial ou alimenter une application.`}
        </p>

        <div className="flex shrink-0 items-center gap-3">
          <span className="text-xs text-muted-foreground tabular-nums">
            {keys.length} {t`/ 10 clés`}
          </span>

          <Button
            variant="solid"
            tone="brand"
            size="sm"
            onClick={() => setShowCreateModal(true)}
            disabled={keys.length >= 10 || loading}
          >
            <Plus />
            {t`Nouvelle clé API`}
          </Button>
        </div>
      </div>

      {/* Notice info */}
      <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        <div className="space-y-0.5 leading-relaxed">
          <span className="font-semibold text-foreground">
            {t`Identité Média & Moindre privilège`} :
          </span>{' '}
          {t`Les requêtes signées avec ces clés ne sont pas rattachées à votre compte personnel mais au média lui-même. Vous pouvez attribuer des rôles délégués aux membres pour administrer ces accès.`}
        </div>
      </div>

      {/* Liste des clés */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
          {t`Chargement des clés API...`}
        </div>
      ) : keys.length === 0 ? (
        <div className="space-y-2 py-16 text-center text-muted-foreground">
          <Key className="mx-auto size-5" strokeWidth={1.5} />
          <p className="text-xs font-medium text-foreground">
            {t`Aucune clé API active pour ce média.`}
          </p>
          <p className="type-size-xs text-muted-foreground max-w-sm mx-auto">
            {t`Générez une première clé API pour connecter vos scripts d'import ou vos intégrations automatisées.`}
          </p>
        </div>
      ) : (
        <Table aria-label={t`Clés API du Média`} size="md">
          <TableHeader>
            <TableColumn isRowHeader>{t`Nom & Préfixe`}</TableColumn>
            <TableColumn>{t`Permissions`}</TableColumn>
            <TableColumn>{t`Créée par`}</TableColumn>
            <TableColumn>{t`Dernière activité`}</TableColumn>
            <TableColumn>{t`Création`}</TableColumn>
            <TableColumn className="text-right">{t`Actions`}</TableColumn>
          </TableHeader>
          <TableBody items={keys}>
            {(key) => {
              const isRecentlyActive =
                key.lastUsedAt && Date.now() - new Date(key.lastUsedAt).getTime() < 86400000;

              return (
                <TableRow id={key.id}>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-foreground">{key.name}</span>
                      <Tooltip content={t`Renommer la clé`}>
                        <Button
                          variant="ghost"
                          size="xs"
                          shape="icon"
                          onClick={() => setRenameData({ id: key.id, name: key.name })}
                          className="size-6 text-muted-foreground hover:text-foreground"
                          aria-label={t`Renommer la clé`}
                        >
                          <PenLine />
                        </Button>
                      </Tooltip>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <code className="bg-muted/60 text-muted-foreground px-2 py-0.5 rounded font-sans font-medium type-size-xs border border-border/50">
                        {key.keyPrefix}
                        {t`••••••••••••••••`}
                      </code>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {(key.scopes || []).map((s) => {
                        const scope = s as MediaScope;
                        const meta = SCOPE_META[scope];
                        return (
                          <Badge
                            key={s}
                            variant="soft"
                            tone={meta ? meta.tone : 'neutral'}
                            size="xs"
                          >
                            {s}
                          </Badge>
                        );
                      })}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground type-size-xs">
                    <span className="font-medium text-foreground">
                      {key.createdByName || key.createdByUsername || t`Membre`}
                    </span>
                  </TableCell>
                  <TableCell>
                    {key.lastUsedAt ? (
                      <span className="flex items-center gap-1.5 text-foreground font-medium type-size-xs">
                        <span
                          className={cn(
                            'w-1.5 h-1.5 rounded-full',
                            isRecentlyActive ? 'bg-success animate-pulse' : 'bg-muted-foreground'
                          )}
                        />
                        {formatDate(new Date(key.lastUsedAt), {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    ) : (
                      <span className="text-muted-foreground type-size-xs flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
                        {t`Jamais utilisée`}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground type-size-xs">
                    {formatDate(new Date(key.createdAt), {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </TableCell>
                  <TableCell className="text-right">
                    {confirmRevokeId === key.id ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setConfirmRevokeId(null)}
                          disabled={revokingKeyId === key.id}
                        >
                          {t`Annuler`}
                        </Button>
                        <HoldToDeleteButton
                          label={t`Révoquer`}
                          doneLabel={t`Révoquée`}
                          holdMs={900}
                          disabled={revokingKeyId === key.id}
                          onHoldComplete={() => handleRevoke(key.id)}
                          className="h-7 px-3 text-xs"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-1">
                        <Tooltip
                          content={t`Faire tourner la clé (régénère le secret et invalide l'ancien)`}
                        >
                          <Button
                            variant="ghost"
                            size="xs"
                            shape="icon"
                            disabled={rotatingKeyId === key.id || revokingKeyId === key.id}
                            onClick={() => handleRotate(key)}
                            aria-label={t`Faire tourner la clé`}
                          >
                            <RefreshCw className={cn(rotatingKeyId === key.id && 'animate-spin')} />
                          </Button>
                        </Tooltip>
                        <Tooltip content={t`Révoquer cette clé d'API`}>
                          <Button
                            variant="ghost"
                            tone="danger"
                            size="xs"
                            shape="icon"
                            onClick={() => setConfirmRevokeId(key.id)}
                            aria-label={t`Révoquer cette clé d'API`}
                          >
                            <Trash2 />
                          </Button>
                        </Tooltip>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            }}
          </TableBody>
        </Table>
      )}

      {/* MODAL CRÉATION DE CLÉ */}
      <Dialog
        open={showCreateModal}
        onOpenChange={(open) => {
          if (!open && !isCreating) {
            setShowCreateModal(false);
            setNewKeyName('');
          }
        }}
        size="md"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="size-4 text-primary" />
              {t`Créer une clé API pour ${mediaName}`}
            </DialogTitle>
            <DialogDescription>
              {t`Choisissez un nom descriptif et limitez les permissions au strict nécessaire.`}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateKey} className="space-y-4">
            <DialogBody className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                  {t`Nom de la clé`}
                </label>
                <Input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder={t`Ex: Zapier Sync, Application Mobile, Bot Discord...`}
                  autoFocus
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-muted-foreground">
                  {t`Permissions accordées (Scopes)`}
                </label>
                <div className="space-y-2">
                  {MEDIA_SCOPES.map((scope) => {
                    const active = newKeyScopes.includes(scope);
                    const meta = SCOPE_META[scope];
                    return (
                      <div
                        key={scope}
                        role="presentation"
                        onClick={() => handleToggleScope(scope)}
                        className="flex cursor-pointer items-start gap-3 border-b border-border/40 py-3 last:border-0"
                      >
                        <Checkbox
                          isSelected={active}
                          onChange={() => handleToggleScope(scope)}
                          aria-label={scope}
                          size="sm"
                          className="mt-0.5 pointer-events-none"
                        />
                        <div className="space-y-0.5">
                          <span className="mr-2 font-mono type-size-micro font-semibold tracking-wider text-foreground uppercase">
                            {scope}
                          </span>
                          <span className="block text-xs text-muted-foreground">{meta.desc()}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </DialogBody>

            <DialogFooter className="border-t border-border/40 pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowCreateModal(false);
                  setNewKeyName('');
                }}
                disabled={isCreating}
              >
                {t`Annuler`}
              </Button>
              <Button
                type="submit"
                variant="solid"
                tone="brand"
                size="sm"
                disabled={isCreating || !newKeyName.trim() || newKeyScopes.length === 0}
              >
                {isCreating ? <Loader2 className="animate-spin" /> : <Plus />}
                {t`Générer la clé`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL RENOMMER */}
      <Dialog
        open={Boolean(renameData)}
        onOpenChange={(open) => {
          if (!open && !isRenaming) setRenameData(null);
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t`Renommer la clé API`}</DialogTitle>
            <DialogDescription>
              {t`Le changement de nom n'affecte pas le secret ni la validité des accès.`}
            </DialogDescription>
          </DialogHeader>

          {renameData && (
            <form onSubmit={handleRename} className="space-y-4">
              <Input
                type="text"
                value={renameData.name}
                onChange={(e) => setRenameData({ ...renameData, name: e.target.value })}
                autoFocus
                required
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRenameData(null)}
                  disabled={isRenaming}
                >
                  {t`Annuler`}
                </Button>
                <Button
                  type="submit"
                  variant="solid"
                  tone="brand"
                  size="sm"
                  disabled={isRenaming || !renameData.name.trim()}
                >
                  {isRenaming && <Loader2 className="animate-spin" />}
                  {t`Enregistrer`}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL SECRET DISPLAY (AFFICHAGE UNIQUE) */}
      <Dialog
        open={Boolean(secretModalData)}
        onOpenChange={(open) => {
          if (!open) {
            setSecretModalData(null);
            setCopied(false);
          }
        }}
        isDismissable={false}
        size="lg"
      >
        <DialogContent showCloseButton={false}>
          {secretModalData && (
            <div className="space-y-5">
              <div className="space-y-2 text-center">
                <DialogTitle className="text-center text-lg">
                  {secretModalData.mode === 'rotated'
                    ? t`Clé API rotatée avec succès`
                    : t`Clé API générée avec succès`}
                </DialogTitle>
                <DialogDescription className="max-w-md mx-auto text-center">
                  {secretModalData.mode === 'rotated'
                    ? t`L'ancien secret est désormais révoqué. Copiez cette nouvelle clé secrète dès maintenant : elle ne sera plus jamais réaffichée.`
                    : t`Copiez cette clé secrète dès maintenant. Pour des raisons de sécurité, nous ne pourrons plus jamais vous la réafficher.`}
                </DialogDescription>
              </div>

              <div className="bg-muted/50 border border-border rounded-xl p-4 flex items-center justify-between gap-3 font-sans text-xs select-all">
                <code className="text-foreground break-all font-semibold font-sans text-xs">
                  {secretModalData.secret}
                </code>
                <Button
                  type="button"
                  variant="solid"
                  tone="brand"
                  size="sm"
                  shape="icon"
                  onClick={() => handleCopy(secretModalData.secret)}
                  aria-label={t`Copier la clé`}
                >
                  {copied ? <Check /> : <Copy />}
                </Button>
              </div>

              <div className="flex gap-3 text-xs text-muted-foreground">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="font-bold">{t`Stockage sécurisé`}</span>
                  <p className="leading-relaxed type-size-xs">
                    {t`Gardez cette clé confidentielle dans vos variables d'environnement serveur. Ne l'exposez jamais dans du code client JavaScript ou sur un dépôt public.`}
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="solid"
                tone="brand"
                block
                onClick={() => setSecretModalData(null)}
              >
                {t`J'ai sauvegardé ma clé d'API`}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog action={confirmAction} onClose={closeConfirm} />
    </div>
  );
}
