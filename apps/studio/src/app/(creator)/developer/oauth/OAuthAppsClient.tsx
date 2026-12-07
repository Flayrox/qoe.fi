'use client';

import React, { useEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from '@qoe/ui/confirm-dialog';

import { useConfirmAction } from '@/lib/use-confirm-action';
import {
  Plus,
  Trash2,
  Loader2,
  Shield,
  Copy,
  Check,
  AlertCircle,
  KeyRound,
  Globe,
} from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import { Button } from '@qoe/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@qoe/ui/dialog';
import { Input, Textarea } from '@qoe/ui/input';
import { Tooltip } from '@qoe/ui/tooltip';
import { toast } from '@qoe/ui/toast';
import { ImageUploader } from '@qoe/ui/ui/ImageUploader';
import { uploadImageToRoute, IMAGE_FOLDERS } from '@qoe/supabase/storage';
import {
  createOAuthClientAction,
  listOAuthClientsAction,
  rotateOAuthClientSecretAction,
  deleteOAuthClientAction,
  type OAuthClientDTO,
} from './actions';
import { DeveloperAccessState } from '@/features/developer/components/developer-access-state';
import { DeveloperShell } from '@/features/developer/components/developer-shell';
import { hasDeveloperGrant, type DeveloperAccess } from '@/features/developer/types';

const OAUTH_SCOPES = [
  {
    name: 'openid',
    required: true,
    desc: () => t`Identifiant de connexion (obligatoire pour l'OpenID Connect)`,
  },
  { name: 'profile', required: false, desc: () => t`Nom, pseudo et photo de profil` },
  { name: 'email', required: false, desc: () => t`Adresse e-mail` },
  { name: 'media', required: false, desc: () => t`Statut de membre et permissions du média` },
] as const;

// Fabrique : les libellés sont résolus au rendu, jamais au chargement du module.
const STATUS_META = (): Record<
  OAuthClientDTO['status'],
  { label: string; tone: 'vivid' | 'success' | 'danger' | 'neutral' }
> => ({
  PENDING: { label: t`En attente`, tone: 'vivid' },
  APPROVED: { label: t`Approuvée`, tone: 'success' },
  REJECTED: { label: t`Rejetée`, tone: 'danger' },
  REVOKED: { label: t`Révoquée`, tone: 'neutral' },
});

interface OAuthAppsClientProps {
  access: DeveloperAccess;
  clients: OAuthClientDTO[];
  error?: string;
  workspace?: {
    type: string;
    name: string;
    publisherId?: string;
  };
}

export function OAuthAppsClient({
  access,
  clients: initialClients,
  error,
  workspace,
}: OAuthAppsClientProps) {
  const hasOAuthGrant = hasDeveloperGrant(access, 'oauth');
  const router = useRouter();
  const [clients, setClients] = useState<OAuthClientDTO[]>(initialClients);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [homepageUrl, setHomepageUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [redirectUrisText, setRedirectUrisText] = useState('');
  const [clientType, setClientType] = useState<'CONFIDENTIAL' | 'PUBLIC'>('CONFIDENTIAL');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(['openid', 'profile', 'email']);
  const [creating, setCreating] = useState(false);

  // Secret reveal
  const [revealed, setRevealed] = useState<{ clientId: string; clientSecret: string } | null>(null);
  // La valeur copiée, pas un booléen : sinon copier le Client ID d'une
  // application affichait la coche sur toutes les autres (et sur le secret).
  const [copied, setCopied] = useState<string | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    []
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const redirectUris = redirectUrisText
    .split('\n')
    .map((u) => u.trim())
    .filter(Boolean);

  const copy = (text: string) => {
    if (typeof window !== 'undefined' && navigator?.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(text);
          toast.success(t`Copié dans le presse-papiers.`);
          if (copiedTimer.current) clearTimeout(copiedTimer.current);
          copiedTimer.current = setTimeout(() => setCopied(null), 2000);
        })
        .catch(() => toast.error(t`Copie impossible.`));
    }
  };

  const refresh = async () => {
    try {
      const res = await listOAuthClientsAction(workspace?.publisherId);
      if (res.success) setClients(res.clients);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t`Réessayez dans un instant.`);
    }
  };

  const toggleScope = (scope: string) => {
    if (scope === 'openid') return; // toujours requis
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error(t`Le nom de l'application est requis.`);
      return;
    }
    if (redirectUris.length === 0) {
      toast.error(t`Ajoutez au moins une URL de redirection (une par ligne).`);
      return;
    }
    setCreating(true);
    try {
      const res = await createOAuthClientAction({
        name: name.trim(),
        description: description.trim(),
        homepageUrl: homepageUrl.trim(),
        logoUrl: logoUrl.trim(),
        redirectUris,
        scopes: selectedScopes,
        clientType,
      });
      if (res.success) {
        toast.success(t`Application créée !`);
        setName('');
        setDescription('');
        setHomepageUrl('');
        setLogoUrl('');
        setRedirectUrisText('');
        setShowCreate(false);
        await refresh();
        if (res.clientSecret) {
          setRevealed({ clientId: res.clientId, clientSecret: res.clientSecret });
        }
      } else {
        toast.error(res.error || t`Échec de la création.`);
      }
    } catch (error) {
      // Sans ce garde, `creating` resterait posé : bouton désactivé et spinner
      // éternel après une simple panne réseau.
      toast.error(error instanceof Error ? error.message : t`Échec de la création.`);
    } finally {
      setCreating(false);
    }
  };

  const handleRotate = async (client: OAuthClientDTO) => {
    setBusyId(client.id);
    try {
      const res = await rotateOAuthClientSecretAction(client.id);
      if (res.success) {
        setRevealed({ clientId: client.clientId, clientSecret: res.clientSecret });
        await refresh();
      } else {
        toast.error(res.error || t`Rotation impossible.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t`Rotation impossible.`);
    } finally {
      setBusyId(null);
    }
  };

  const { action: confirmAction, requestConfirm, closeConfirm } = useConfirmAction();

  const performDelete = async (client: OAuthClientDTO) => {
    setBusyId(client.id);
    try {
      const res = await deleteOAuthClientAction(client.id);
      if (res.success) {
        setClients((prev) => prev.filter((c) => c.id !== client.id));
        toast.success(t`Application supprimée.`);
      } else {
        toast.error(res.error || t`Suppression impossible.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t`Suppression impossible.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (client: OAuthClientDTO) => {
    requestConfirm({
      title: t`Supprimer l'application « ${client.name} » ?`,
      description: t`Tous les tokens et consentements associés seront révoqués.`,
      confirmLabel: t`Supprimer l'application`,
      destructive: true,
      onConfirm: () => performDelete(client),
    });
  };

  const gated = access.status !== 'approved' || !hasOAuthGrant;

  return (
    <DeveloperShell
      access={access}
      description={t`Proposez « Se connecter avec qoefi » via OAuth 2.1 / OpenID Connect.`}
    >
      {error && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive-text">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {gated ? <DeveloperAccessState access={access} capability="oauth" /> : null}

      {!gated && !showCreate ? (
        <div className="flex justify-end">
          <Button variant="solid" tone="brand" size="md" onClick={() => setShowCreate(true)}>
            <Plus />
            {t`Nouvelle application`}
          </Button>
        </div>
      ) : null}

      {/* Create form */}
      {!gated && showCreate && (
        <div className="bg-card border border-border/50 rounded-2xl p-6 md:p-8 space-y-5 shadow-xs">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">{t`Créer une application OAuth`}</h3>
            <p className="text-xs text-muted-foreground">
              {t`Les applications sont examinées avant activation. Utilisez des URL de redirection en HTTPS (http://localhost autorisé en développement).`}
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="oauth-app-name"
                className="block text-xs font-semibold text-foreground"
              >
                {t`Nom de l'application`}
                <span className="text-primary">*</span>
              </label>
              <Input
                id="oauth-app-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t`Ex : Mon portefolio Next.js`}
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="oauth-app-homepage"
                className="block text-xs font-semibold text-foreground"
              >
                {t`URL d'accueil (affichée sur l'écran de consentement)`}
              </label>
              <Input
                id="oauth-app-homepage"
                value={homepageUrl}
                onChange={(e) => setHomepageUrl(e.target.value)}
                placeholder="https://monapp.com"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="oauth-app-description"
                className="block text-xs font-semibold text-foreground"
              >
                {t`Description (facultatif)`}
              </label>
              <Input
                id="oauth-app-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t`À quoi sert votre application ?`}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-foreground">
                {t`Logo (facultatif)`}
              </label>
              <ImageUploader
                value={logoUrl || null}
                onChange={(url) => setLogoUrl(url ?? '')}
                upload={(file) =>
                  uploadImageToRoute(file, '/api/articles/upload', IMAGE_FOLDERS.avatars)
                }
                aspect={1}
                shape="circle"
                maxDimension={512}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="oauth-app-redirect-uris"
              className="block text-xs font-semibold text-foreground"
            >
              {t`URL de redirection (une par ligne)`} <span className="text-primary">*</span>
            </label>
            <Textarea
              id="oauth-app-redirect-uris"
              value={redirectUrisText}
              onChange={(e) => setRedirectUrisText(e.target.value)}
              rows={3}
              placeholder={
                'https://monapp.com/api/auth/callback\nhttp://localhost:3000/api/auth/callback'
              }
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-foreground">{t`Type de client`}</label>
            <div className="flex flex-wrap gap-2">
              {(['CONFIDENTIAL', 'PUBLIC'] as const).map((type) => (
                <Button
                  key={type}
                  variant={clientType === type ? 'soft' : 'outline'}
                  tone={clientType === type ? 'brand' : 'neutral'}
                  size="sm"
                  onClick={() => setClientType(type)}
                >
                  {type === 'CONFIDENTIAL' ? <KeyRound /> : <Globe />}
                  {type === 'CONFIDENTIAL'
                    ? t`Confidentielle (secret client)`
                    : t`Publique (PKCE seul)`}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-foreground">
              {t`Permissions (scopes)`}
            </label>
            <div className="flex flex-wrap gap-2">
              {OAUTH_SCOPES.map((scope) => {
                const active = scope.required || selectedScopes.includes(scope.name);
                return (
                  <Button
                    key={scope.name}
                    variant={active ? 'soft' : 'outline'}
                    tone={active ? 'brand' : 'neutral'}
                    size="xs"
                    disabled={scope.required}
                    onClick={() => toggleScope(scope.name)}
                    title={scope.desc()}
                  >
                    <span>{active ? t`✓` : t`+`}</span> {scope.name}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/60">
            <Button variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
              {t`Annuler`}
            </Button>
            <Button
              variant="solid"
              tone="brand"
              size="md"
              onClick={handleCreate}
              disabled={creating || !name.trim() || redirectUris.length === 0}
            >
              {creating ? <Loader2 className="animate-spin" /> : <Plus />}
              {t`Créer l'application`}
            </Button>
          </div>
        </div>
      )}

      {/* List */}
      {!gated && clients.length === 0 && !showCreate && (
        <div className="py-20 text-center bg-card border border-border/50 rounded-2xl p-8 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-muted/40 text-primary flex items-center justify-center mx-auto mb-4 border border-border/60">
            <Shield className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <h3 className="text-lg font-bold text-foreground">{t`Aucune application OAuth`}</h3>
          <p className="text-xs text-muted-foreground mt-1 mb-6 max-w-sm mx-auto leading-relaxed">
            {t`Créez une application pour permettre à vos utilisateurs de se connecter avec leur compte qoefi.`}
          </p>
          <Button variant="solid" tone="brand" size="md" onClick={() => setShowCreate(true)}>
            <Plus />
            {t`Créer ma première application`}
          </Button>
        </div>
      )}

      {!gated && clients.length > 0 && (
        <div className="bg-card border border-border/50 rounded-2xl shadow-xs overflow-hidden divide-y divide-border/60">
          <div className="px-6 py-4 border-b border-border/50 flex items-center justify-between">
            <h3 className="text-base font-bold text-foreground">{t`Vos applications`}</h3>
            <Badge variant="outline" shape="pill" size="sm">
              {clients.length > 1
                ? t`${clients.length} applications`
                : t`${clients.length} application`}
            </Badge>
          </div>

          {clients.map((client) => {
            const meta = STATUS_META()[client.status] ?? STATUS_META().PENDING;
            return (
              <div
                key={client.id}
                className="p-5 flex flex-col gap-4 hover:bg-muted/10 transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-foreground">{client.name}</p>
                      <Badge variant="outline" tone={meta.tone} shape="pill">
                        {meta.label}
                      </Badge>
                      <Badge variant="soft" shape="pill">
                        {client.clientType === 'CONFIDENTIAL' ? t`Confidentielle` : t`Publique`}
                      </Badge>
                    </div>

                    {client.description && (
                      <p className="text-xs text-muted-foreground">{client.description}</p>
                    )}

                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground shrink-0">{t`Client ID :`}</span>
                      <code className="bg-muted/60 text-muted-foreground px-2 py-0.5 rounded font-sans font-medium type-size-xs border border-border/50 truncate">
                        {client.clientId}
                      </code>
                      <Tooltip content={t`Copier le Client ID`}>
                        <Button
                          variant="ghost"
                          size="xs"
                          shape="icon"
                          onClick={() => copy(client.clientId)}
                          aria-label={t`Copier le Client ID`}
                        >
                          {copied === client.clientId ? (
                            <Check className="text-success-text" />
                          ) : (
                            <Copy />
                          )}
                        </Button>
                      </Tooltip>
                    </div>

                    <div className="space-y-1">
                      {client.redirectUris.map((uri) => (
                        <p
                          key={uri}
                          className="type-size-xs text-muted-foreground font-sans truncate"
                        >
                          ↳ {uri}
                        </p>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {client.scopes.map((scope) => (
                        <Badge key={scope} variant="outline">
                          {scope}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-start">
                    {client.clientType === 'CONFIDENTIAL' && (
                      <Tooltip content={t`Régénérer le secret client`}>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => handleRotate(client)}
                          disabled={busyId === client.id}
                        >
                          {busyId === client.id ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <KeyRound className="text-primary" />
                          )}
                          {t`Régénérer le secret`}
                        </Button>
                      </Tooltip>
                    )}
                    <Tooltip content={t`Supprimer cette application`}>
                      <Button
                        variant="ghost"
                        tone="danger"
                        size="sm"
                        shape="icon"
                        onClick={() => handleDelete(client)}
                        disabled={busyId === client.id}
                        aria-label={t`Supprimer cette application`}
                        className="text-muted-foreground"
                      >
                        <Trash2 />
                      </Button>
                    </Tooltip>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Secret reveal modal */}
      <Dialog
        open={Boolean(revealed)}
        size="lg"
        isDismissable={false}
        onOpenChange={(open) => {
          if (!open) {
            setRevealed(null);
            setCopied(null);
          }
        }}
      >
        <DialogContent role="alertdialog" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-primary" />
              {t`Client Secret généré`}
            </DialogTitle>
            <DialogDescription>
              {t`Copiez ce secret dès maintenant. Pour des raisons de sécurité, nous ne pourrons plus jamais vous le réafficher — vous pourrez uniquement le régénérer.`}
            </DialogDescription>
          </DialogHeader>

          {revealed && (
            <div className="space-y-3">
              <div className="space-y-1">
                <span className="type-size-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {t`Client ID`}
                </span>
                <code className="block bg-muted/50 border border-border rounded-xl p-3 font-sans text-xs break-all">
                  {revealed.clientId}
                </code>
              </div>
              <div className="space-y-1">
                <span className="type-size-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {t`Client Secret`}
                </span>
                <div className="flex items-center gap-2 bg-muted/50 border border-border rounded-xl p-3">
                  <code className="flex-1 font-sans text-xs break-all select-all">
                    {revealed.clientSecret}
                  </code>
                  <Button
                    variant="solid"
                    tone="brand"
                    size="sm"
                    shape="icon"
                    onClick={() => copy(revealed.clientSecret)}
                    aria-label={t`Copier le Client Secret`}
                  >
                    {copied === revealed.clientSecret ? <Check /> : <Copy />}
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-highlight/10 border border-highlight/20 text-xs text-highlight">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed type-size-xs">
              {t`Stockez ce secret côté serveur uniquement (variables d'environnement). Ne l'exposez jamais dans du code client public.`}
            </p>
          </div>

          <DialogFooter>
            <Button
              variant="solid"
              tone="brand"
              size="md"
              block
              onClick={() => {
                setRevealed(null);
                setCopied(null);
              }}
            >
              {t`J'ai sauvegardé mon secret`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog action={confirmAction} onClose={closeConfirm} />
    </DeveloperShell>
  );
}
