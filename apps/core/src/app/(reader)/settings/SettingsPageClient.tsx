'use client';

import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { t } from '@lingui/core/macro';
import { useI18n } from '@qoe/i18n';
import Link from 'next/link';
import { routes } from '@qoe/config/routes';
import { useTheme } from 'next-themes';
import { Badge } from '@qoe/ui/badge';
import { Button, buttonClasses } from '@qoe/ui/button';
import { Checkbox } from '@qoe/ui/checkbox';
import { Input } from '@qoe/ui/input';
import { Select } from '@qoe/ui/select';
import { Switch } from '@qoe/ui/switch';
import { Tag, TagGroup, TagList } from '@qoe/ui/tag-group';
import {
  hasReadingLanguage,
  READING_LANGUAGE_OPTIONS,
  readingLanguageBase,
  readingLanguageLabel,
} from '@qoe/ui';
import {
  Accessibility,
  Bell,
  Check,
  ChevronRight,
  Download,
  FileText,
  Globe,
  KeyRound,
  LifeBuoy,
  Lock,
  LogOut,
  ShieldCheck,
  Palette,
  Shield,
  Trash2,
  UserRound,
  X,
  Plus,
  AtSign,
  Mail,
  Pencil,
} from 'lucide-react';
import { NotificationSettingsForm } from '@/components/notifications/NotificationSettingsForm';
import {
  useReadingPreferences,
  type ReadingPreferences,
} from '@/components/providers/ReadingPreferencesProvider';
import SecuritySettings from './SecuritySettings';
import { SubscriptionsClient } from './subscriptions/SubscriptionsClient';
import {
  cancelAccountDeletionAction,
  changeEmailAction,
  changePasswordAction,
  changeUsernameAction,
  exportAccountDataAction,
  logoutAccountAction,
  requestAccountDeletionAction,
  toggleMutedWordAction,
  updateAccountSettingsAction,
  updateReadingLanguagesAction,
  getBlockedUsersAction,
  getMutedUsersAction,
  getFollowRequestsAction,
  acceptFollowRequestAction,
  rejectFollowRequestAction,
  toggleBlockedUserAction,
  toggleMutedUserAction,
  type AccountSettingsPatch,
  type FollowRequestItem,
} from './actions';

export type AccountSettingsData = Awaited<
  ReturnType<typeof import('./actions').getAccountSettingsAction>
>;

type SettingsSection =
  'account' | 'subscriptions' | 'notifications' | 'privacy' | 'appearance' | 'data' | 'security';

// Libellés résolus au rendu pour suivre la langue active (tableau au module = figé).
const sections: Array<{ id: SettingsSection; label: () => string; icon: typeof UserRound }> = [
  { id: 'account', label: () => t`Compte`, icon: UserRound },
  { id: 'subscriptions', label: () => t`Newsletters`, icon: Mail },
  { id: 'notifications', label: () => t`Notifications`, icon: Bell },
  { id: 'privacy', label: () => t`Confidentialité`, icon: Shield },
  { id: 'appearance', label: () => t`Apparence & lecture`, icon: Palette },
  { id: 'data', label: () => t`Données & sécurité`, icon: Lock },
  { id: 'security', label: () => t`Sécurité`, icon: ShieldCheck },
];

const roleLabel = (role: string): string => {
  if (role === 'user') return t`Lecteur`;
  if (role === 'creator') return t`Créateur`;
  if (role === 'admin') return t`Administrateur`;
  if (role === 'superadmin') return t`Super administrateur`;
  return role;
};

export default function AccountSettingsPage({
  initialData,
}: {
  initialData?: AccountSettingsData;
}) {
  // The server page wrapper supplies this in production; keeping a small loading
  // fallback makes the component easy to mount in isolated UI tests.
  const [data, setData] = useState<AccountSettingsData | null>(initialData || null);
  const pathname = usePathname();
  const router = useRouter();
  const sectionFromPath = pathname.match(/^\/settings(?:\/([^/]+))?/)?.[1] as
    SettingsSection | undefined;
  const [activeSection, setActiveSection] = useState<SettingsSection>(sectionFromPath ?? 'account');

  useEffect(() => {
    const nextSection = sectionFromPath ?? 'account';
    if (nextSection !== activeSection) setActiveSection(nextSection);
  }, [sectionFromPath, activeSection]);

  const navigateToSection = (section: SettingsSection) => {
    setActiveSection(section);
    router.push(section === 'account' ? '/settings' : `/settings/${section}`);
  };
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const i18n = useI18n();
  const locale = i18n.getLanguage() || 'fr';
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (activeSection !== 'privacy') return;
    Promise.all([getBlockedUsersAction(), getMutedUsersAction(), getFollowRequestsAction()])
      .then(([blocked, muted, requests]) => {
        setSocialUsers({ blocked: blocked.users, muted: muted.users });
        setFollowRequests(requests.items);
      })
      .catch((error) => {
        showMessage(
          error instanceof Error ? error.message : t`Impossible de charger vos contrôles sociaux.`
        );
      });
  }, [activeSection]);

  const [deletionConfirmation, setDeletionConfirmation] = useState('');

  // Langues de lecture préférées (multi-sélection, Lot C).
  const [readingLanguages, setReadingLanguages] = useState<string[]>(
    () => initialData?.user.readingLanguages ?? []
  );
  const [detectedLanguages] = useState<string[]>(() => initialData?.languages?.detected ?? []);

  // Mots masqués (section Confidentialité).
  const [mutedWords, setMutedWords] = useState<string[]>(() => initialData?.mutedWords ?? []);
  const [mutedInput, setMutedInput] = useState('');
  const [socialUsers, setSocialUsers] = useState<{
    blocked: Array<{ id: string; username: string | null; name: string | null }>;
    muted: Array<{ id: string; username: string | null; name: string | null }>;
  }>({ blocked: [], muted: [] });
  const [followRequests, setFollowRequests] = useState<FollowRequestItem[]>([]);

  // Sécurité / mot de passe.
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwMessage, setPwMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  // Changement d'email (réauthentification par mot de passe actuel).
  const [em, setEm] = useState({ current: '', next: '' });
  const [emMessage, setEmMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  // Changement d'username (inline).
  const [un, setUn] = useState<{ value: string; editing: boolean }>({
    value: initialData?.user.username ?? '',
    editing: false,
  });
  const [unMessage, setUnMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { update: updateReadingPreferences } = useReadingPreferences();

  const showMessage = (value: string) => {
    setMessage(value);
    window.setTimeout(() => setMessage(null), 3500);
  };

  const patchSettings = (patch: AccountSettingsPatch) => {
    if (!data) return;
    startTransition(async () => {
      try {
        const result = await updateAccountSettingsAction(patch);
        setData((current) => (current ? { ...current, settings: result.settings } : current));
        // Application INSTANTANÉE des préférences de lecture (parité mobile) :
        // les attributs data-* / font-size suivent sans attendre un rechargement.
        const readingPatch: Partial<ReadingPreferences> = {};
        if (typeof patch.reduceMotion === 'boolean') readingPatch.reduceMotion = patch.reduceMotion;
        if (typeof patch.highContrast === 'boolean') readingPatch.highContrast = patch.highContrast;
        if (typeof patch.autoplayMedia === 'boolean')
          readingPatch.autoplayMedia = patch.autoplayMedia;
        if (typeof patch.fontScale === 'number') readingPatch.fontScale = patch.fontScale;
        if (Object.keys(readingPatch).length > 0) updateReadingPreferences(readingPatch);
        showMessage(t`Réglage enregistré.`);
      } catch (error) {
        showMessage(
          error instanceof Error ? error.message : t`Impossible d’enregistrer ce réglage.`
        );
      }
    });
  };

  const toggleReadingLanguage = (code: string, selected: boolean) => {
    const previous = readingLanguages;
    const base = readingLanguageBase(code);
    const next = selected
      ? hasReadingLanguage(previous, code)
        ? previous
        : [...previous, code]
      : previous.filter((item) => readingLanguageBase(item) !== base);
    setReadingLanguages(next);
    startTransition(async () => {
      try {
        const res = await updateReadingLanguagesAction(next);
        setReadingLanguages(res.readingLanguages);
        setData((current) =>
          current
            ? { ...current, user: { ...current.user, readingLanguages: res.readingLanguages } }
            : current
        );
        showMessage(t`Langues de lecture enregistrées.`);
      } catch (error) {
        setReadingLanguages(previous);
        showMessage(
          error instanceof Error
            ? error.message
            : t`Impossible d'enregistrer vos langues de lecture.`
        );
      }
    });
  };

  const addMutedWord = () => {
    const word = mutedInput.trim();
    if (!word) return;
    startTransition(async () => {
      try {
        const res = await toggleMutedWordAction(word);
        setMutedWords((cur) =>
          res.muted
            ? [res.word, ...cur.filter((w) => w !== res.word)]
            : cur.filter((w) => w !== res.word)
        );
        setMutedInput('');
        showMessage(res.muted ? t`Mot masqué ajouté.` : t`Mot retiré de la liste.`);
      } catch (error) {
        showMessage(error instanceof Error ? error.message : t`Impossible de gérer ce mot masqué.`);
      }
    });
  };

  const removeMutedWord = (word: string) => {
    startTransition(async () => {
      try {
        const res = await toggleMutedWordAction(word);
        setMutedWords((cur) => cur.filter((w) => w !== res.word));
      } catch (error) {
        showMessage(error instanceof Error ? error.message : t`Impossible de retirer ce mot.`);
      }
    });
  };

  const decideFollowRequest = (requestId: string, decision: 'accept' | 'reject') => {
    startTransition(async () => {
      try {
        if (decision === 'accept') await acceptFollowRequestAction(requestId);
        else await rejectFollowRequestAction(requestId);
        setFollowRequests((cur) => cur.filter((r) => r.requestId !== requestId));
        showMessage(decision === 'accept' ? t`Demande acceptée.` : t`Demande refusée.`);
      } catch (error) {
        showMessage(
          error instanceof Error ? error.message : t`Impossible de traiter cette demande.`
        );
      }
    });
  };

  const changePassword = () => {
    if (pw.next !== pw.confirm) {
      setPwMessage({ type: 'err', text: t`Les mots de passe ne correspondent pas.` });
      return;
    }
    if (!pw.current) {
      setPwMessage({ type: 'err', text: t`Saisissez votre mot de passe actuel pour confirmer.` });
      return;
    }
    startTransition(async () => {
      try {
        await changePasswordAction(pw.current, pw.next);
        setPw({ current: '', next: '', confirm: '' });
        setPwMessage({ type: 'ok', text: t`Mot de passe mis à jour.` });
      } catch (error) {
        setPwMessage({
          type: 'err',
          text: error instanceof Error ? error.message : t`Impossible de changer le mot de passe.`,
        });
      }
    });
  };

  const changeEmail = () => {
    if (!em.current) {
      setEmMessage({ type: 'err', text: t`Saisissez votre mot de passe actuel pour confirmer.` });
      return;
    }
    if (em.next.trim().toLowerCase() === data?.user.email?.toLowerCase()) {
      setEmMessage({ type: 'err', text: t`Cette adresse est déjà la vôtre.` });
      return;
    }
    startTransition(async () => {
      try {
        await changeEmailAction(em.current, em.next);
        setEm({ current: '', next: '' });
        setEmMessage({
          type: 'ok',
          text: t`Vérification envoyée : confirmez votre nouvelle adresse depuis votre boîte mail.`,
        });
      } catch (error) {
        setEmMessage({
          type: 'err',
          text: error instanceof Error ? error.message : t`Impossible de changer l’email.`,
        });
      }
    });
  };

  const changeUsername = () => {
    startTransition(async () => {
      try {
        const res = await changeUsernameAction(un.value);
        if (!res.success) {
          setUnMessage({
            type: 'err',
            text: (res as { error?: string }).error || t`Identifiant indisponible.`,
          });
          return;
        }
        setUn({ value: res.username, editing: false });
        setData((prev) =>
          prev
            ? {
                ...prev,
                user: {
                  ...prev.user,
                  username: res.username,
                },
              }
            : prev
        );
        setUnMessage({ type: 'ok', text: t`Identifiant mis à jour.` });
      } catch (error) {
        setUnMessage({
          type: 'err',
          text: error instanceof Error ? error.message : t`Identifiant indisponible.`,
        });
      }
    });
  };

  const exportData = () => {
    startTransition(async () => {
      try {
        const payload = await exportAccountDataAction();
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `qoe-fi-export-${new Date().toISOString().slice(0, 10)}.json`;
        // Lien monté dans le document (Firefox ignore un nœud détaché) et
        // révocation différée : dans le même tick, Safari/Firefox annulent
        // le téléchargement.
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        showMessage(t`Export téléchargé.`);
      } catch (error) {
        showMessage(error instanceof Error ? error.message : t`Export impossible.`);
      }
    });
  };

  const cancelDeletion = () => {
    startTransition(async () => {
      try {
        await cancelAccountDeletionAction();
        setData((current) => (current ? { ...current, deletionRequest: null } : current));
        showMessage(t`Demande de suppression annulée.`);
      } catch (error) {
        showMessage(error instanceof Error ? error.message : t`Impossible d’annuler la demande.`);
      }
    });
  };

  const requestDeletion = () => {
    startTransition(async () => {
      try {
        await requestAccountDeletionAction(deletionConfirmation);
        setDeletionConfirmation('');
        setData((current) =>
          current
            ? {
                ...current,
                deletionRequest: {
                  id: 'local-pending',
                  status: 'PENDING',
                  requestedAt: new Date().toISOString(),
                },
              }
            : current
        );
        showMessage(t`Demande de suppression enregistrée.`);
      } catch (error) {
        showMessage(error instanceof Error ? error.message : t`Demande refusée.`);
      }
    });
  };

  if (!data) {
    return (
      <div className="mx-auto max-w-5xl p-8 text-sm text-muted-foreground">
        {t`Chargement de vos réglages…`}
      </div>
    );
  }

  const settings = data.settings;
  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <main className="mx-auto flex w-full max-w-7xl gap-8 px-4 py-6 pb-32 sm:px-6">
      <aside className="hidden w-56 shrink-0 md:block">
        <div className="sticky top-6 space-y-5">
          <div>
            <Link
              href="/home"
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              ← {t`Retour au feed`}
            </Link>
            <h1 className="mt-4 text-lg sm:text-xl font-bold tracking-tight text-foreground">{t`Réglages`}</h1>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {t`Votre compte, votre espace, vos règles.`}
            </p>
          </div>
          <nav className="space-y-1" aria-label={t`Sections des réglages`}>
            {sections.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <Button
                  key={section.id}
                  variant={isActive ? 'soft' : 'ghost'}
                  tone={isActive ? 'brand' : 'neutral'}
                  size="sm"
                  block
                  onClick={() => navigateToSection(section.id)}
                  className="justify-start gap-2.5"
                >
                  <Icon strokeWidth={1.7} />
                  <span>{section.label()}</span>
                </Button>
              );
            })}
          </nav>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="mb-6 flex items-start justify-between gap-4 border-b border-border/40 pb-4 md:hidden">
          <div>
            <Link href="/home" className="text-xs text-muted-foreground hover:text-foreground">
              ← {t`Retour au feed`}
            </Link>
            <h1 className="mt-2 text-lg sm:text-xl font-bold tracking-tight text-foreground">{t`Réglages`}</h1>
          </div>
          <Select
            label={t`Section des réglages`}
            hideLabel
            size="sm"
            className="w-44"
            value={activeSection}
            onValueChange={(value) => navigateToSection(value as SettingsSection)}
            options={sections.map((section) => ({
              id: section.id,
              label: section.label(),
            }))}
          />
        </div>

        {message && (
          <div className="mb-5 flex items-center gap-2 rounded-xl border border-success/20 bg-success/10 px-4 py-3 text-sm text-success-text">
            <Check className="h-4 w-4" /> {message}
          </div>
        )}

        {activeSection === 'security' && <SecuritySettings />}

        {activeSection === 'subscriptions' && <SubscriptionsClient />}

        {activeSection === 'account' && (
          <SettingsPanel
            title={t`Compte`}
            description={t`Les informations de base et les accès à votre compte.`}
          >
            {/* Identifiant (@username) éditable — via /v1/me/username (2–30, unique). */}
            <div className="rounded-xl border border-border/60 px-4 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <AtSign className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t`Identifiant`}</p>
                  <p className="text-xs text-muted-foreground">
                    {t`Votre nom d'utilisateur unique, visible publiquement.`}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                {un.editing ? (
                  <>
                    <div className="relative flex items-center sm:w-72">
                      <span className="pointer-events-none absolute left-3 text-sm text-muted-foreground">
                        @
                      </span>
                      <Input
                        value={un.value}
                        maxLength={24}
                        onChange={(event) =>
                          setUn({
                            ...un,
                            value: event.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''),
                          })
                        }
                        className="pl-7 pr-8"
                        placeholder="ephe"
                        autoFocus
                      />
                      <Button
                        variant="ghost"
                        size="xs"
                        shape="icon"
                        onClick={() => setUn({ value: data.user.username ?? '', editing: false })}
                        className="absolute right-1 size-6 text-muted-foreground hover:text-foreground"
                        aria-label={t`Annuler`}
                      >
                        <X />
                      </Button>
                    </div>
                    <Button
                      variant="solid"
                      tone="brand"
                      size="sm"
                      disabled={isPending || un.value.length < 3 || un.value === data.user.username}
                      onClick={changeUsername}
                    >
                      {t`Enregistrer`}
                    </Button>
                  </>
                ) : (
                  <>
                    <code className="rounded-control bg-muted px-2.5 py-1.5 text-sm sm:w-72">
                      @{data.user.username || '—'}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setUn({ value: data.user.username ?? '', editing: true })}
                    >
                      <Pencil /> {t`Modifier`}
                    </Button>
                  </>
                )}
              </div>
              {unMessage && (
                <p
                  className={`mt-2 text-xs ${
                    unMessage.type === 'ok' ? 'text-success-text' : 'text-destructive-text'
                  }`}
                >
                  {unMessage.text}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <ReadOnlyField label={t`Adresse email`} value={data.user.email} />
              <ReadOnlyField label={t`Type de compte`} value={roleLabel(data.user.role)} />
              <ReadOnlyField label={t`Membre depuis`} value={formatDate(data.user.createdAt)} />
              <ReadOnlyField
                label={t`Identifiant technique`}
                value={data.user.id.slice(0, 12) + '…'}
              />
            </div>

            {/* Changement d'adresse email — vérification par mot de passe actuel,
                puis email de confirmation (Supabase GoTrue). */}
            <div className="rounded-xl border border-border/60 px-4 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <Mail className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t`Changer d'adresse email`}</p>
                  <p className="text-xs text-muted-foreground">
                    {t`Actuelle :`} {data.user.email}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t`Mot de passe actuel`}</span>
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={em.current}
                    onChange={(event) => setEm({ ...em, current: event.target.value })}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t`Nouvelle adresse email`}</span>
                  <Input
                    type="email"
                    autoComplete="email"
                    value={em.next}
                    onChange={(event) => setEm({ ...em, next: event.target.value })}
                  />
                </label>
              </div>
              {emMessage && (
                <p
                  className={`mt-3 text-xs ${
                    emMessage.type === 'ok' ? 'text-success-text' : 'text-destructive-text'
                  }`}
                >
                  {emMessage.text}
                </p>
              )}
              <div className="mt-4 flex justify-end">
                <Button
                  variant="solid"
                  tone="brand"
                  size="sm"
                  disabled={isPending || !em.next.includes('@')}
                  onClick={changeEmail}
                >
                  {t`Envoyer la vérification`}
                </Button>
              </div>
            </div>

            {/* Mot de passe : réauthentification par le mot de passe ACTUEL obligatoire. */}
            <div className="rounded-xl border border-border/60 px-4 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <KeyRound className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t`Mot de passe`}</p>
                  <p className="text-xs text-muted-foreground">
                    {t`Mettez à jour le mot de passe de votre compte.`}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid gap-3">
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t`Mot de passe actuel`}</span>
                  <Input
                    type="password"
                    autoComplete="current-password"
                    value={pw.current}
                    onChange={(event) => setPw({ ...pw, current: event.target.value })}
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">{t`Nouveau mot de passe`}</span>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={pw.next}
                      onChange={(event) => setPw({ ...pw, next: event.target.value })}
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">{t`Confirmer le mot de passe`}</span>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={pw.confirm}
                      onChange={(event) => setPw({ ...pw, confirm: event.target.value })}
                    />
                  </label>
                </div>
              </div>
              {pw.next.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[
                    { ok: pw.next.length >= 10, label: t`10 caractères minimum` },
                    { ok: /[A-ZÀ-Þ]/.test(pw.next), label: t`Une majuscule` },
                    { ok: /[a-zß-ÿ]/.test(pw.next), label: t`Une minuscule` },
                    { ok: /\d/.test(pw.next), label: t`Un chiffre` },
                  ].map(({ ok, label }) => (
                    <Badge
                      key={label}
                      variant={ok ? 'soft' : 'outline'}
                      tone={ok ? 'success' : 'neutral'}
                      shape="pill"
                      size="xs"
                    >
                      {ok ? '✓ ' : ''}
                      {label}
                    </Badge>
                  ))}
                </div>
              )}
              {pwMessage && (
                <p
                  className={`mt-3 text-xs ${
                    pwMessage.type === 'ok' ? 'text-success-text' : 'text-destructive-text'
                  }`}
                >
                  {pwMessage.text}
                </p>
              )}
              <div className="mt-4 flex justify-end">
                <Button
                  variant="solid"
                  tone="brand"
                  size="sm"
                  disabled={isPending || !pw.current || pw.next.length < 8}
                  onClick={changePassword}
                >
                  {t`Changer le mot de passe`}
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/60 px-4 py-3">
              <div>
                <p className="text-sm font-medium">{t`Session actuelle`}</p>
                <p className="text-xs text-muted-foreground">
                  {t`Connectée avec`} {data.user.email}
                </p>
              </div>
              <form action={logoutAccountAction}>
                <Button type="submit" variant="ghost" tone="danger" size="sm">
                  <LogOut /> {t`Se déconnecter`}
                </Button>
              </form>
            </div>

            {/* Aide : support général + recours (tranche 6) — les pages
             * existent, elles doivent être trouvables depuis les réglages. */}
            <div className="rounded-xl border border-border/60 px-4 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <LifeBuoy className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t`Aide & recours`}</p>
                  <p className="text-xs text-muted-foreground">
                    {t`Un problème, une mesure à contester : ouvrez un dossier, le staff répond.`}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <a href="/support" className={buttonClasses({ variant: 'outline', size: 'sm' })}>
                  {t`Contacter le support`}
                </a>
                <a href="/appeals" className={buttonClasses({ variant: 'outline', size: 'sm' })}>
                  {t`Mes recours`}
                </a>
              </div>
            </div>
          </SettingsPanel>
        )}

        {activeSection === 'notifications' && (
          <div>
            <SettingsHeader
              title={t`Notifications`}
              description={t`Choisissez ce qui mérite votre attention.`}
            />
            <NotificationSettingsForm />
          </div>
        )}

        {activeSection === 'privacy' && (
          <SettingsPanel
            title={t`Confidentialité`}
            description={t`Décidez qui peut vous trouver, vous mentionner et vous inviter.`}
          >
            <SelectRow
              label={t`Visibilité du profil`}
              description={t`Contrôle la visibilité de votre profil public.`}
              value={settings.profileVisibility}
              options={[
                ['PUBLIC', t`Public`],
                ['FOLLOWERS', t`Abonnés uniquement`],
                ['PRIVATE', t`Privé`],
              ]}
              onChange={(value) =>
                patchSettings({
                  profileVisibility: value as AccountSettingsPatch['profileVisibility'],
                })
              }
            />
            <ToggleRow
              label={t`Autoriser les mentions`}
              description={t`Les autres membres peuvent vous mentionner dans une pensée.`}
              checked={settings.allowMentions}
              onChange={(value) => patchSettings({ allowMentions: value })}
            />
            <SelectRow
              label={t`Qui peut m'inviter à collaborer`}
              description={t`Contrôlez qui a le droit de vous inviter comme co-auteur sur un article.`}
              value={
                settings.collaborationInvitePermission ||
                (settings.allowCollaborationInvites ? 'EVERYONE' : 'NOBODY')
              }
              options={[
                ['EVERYONE', t`Tout le monde`],
                ['MUTUALS', t`Amis (abonnements mutuels)`],
                ['FOLLOWING', t`Personnes que je suis`],
                ['MEDIA_ONLY', t`Membres de mes médias`],
                ['NOBODY', t`Personne`],
              ]}
              onChange={(value) =>
                patchSettings({
                  collaborationInvitePermission:
                    value as AccountSettingsPatch['collaborationInvitePermission'],
                  allowCollaborationInvites: value !== 'NOBODY',
                })
              }
            />
            <ToggleRow
              label={t`Afficher les contenus sensibles`}
              description={t`Masque les avertissements uniquement lorsque vous le désactivez.`}
              checked={settings.showSensitiveContent}
              onChange={(value) => patchSettings({ showSensitiveContent: value })}
            />
            <SelectRow
              label={t`Visibilité de mes likes`}
              description={t`Choisissez si votre identité apparaît dans les listes de personnes ayant aimé une pensée.`}
              value={settings.likeVisibility}
              options={[
                ['PUBLIC', t`Publique`],
                ['PRIVATE', t`Privée`],
              ]}
              onChange={(value) =>
                patchSettings({ likeVisibility: value as AccountSettingsPatch['likeVisibility'] })
              }
            />

            <div className="rounded-xl border border-border/60 p-4">
              <h3 className="text-sm font-semibold">{t`Contrôles sociaux`}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{t`Gérez les personnes dont le contenu ou les interactions doivent être limités.`}</p>
              <div className="mt-3 space-y-2">
                {[
                  ['blocked', t`Utilisateurs bloqués`],
                  ['muted', t`Utilisateurs masqués`],
                ].map(([kind, label]) => (
                  <div
                    key={kind}
                    className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2 text-sm"
                  >
                    <span>{label}</span>
                    <span className="text-xs text-muted-foreground">
                      {socialUsers[kind as 'blocked' | 'muted'].length}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {socialUsers.blocked.map((user) => (
                  <Button
                    key={`b-${user.id}`}
                    variant="outline"
                    tone="danger"
                    size="xs"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          const result = await toggleBlockedUserAction(user.id);
                          if (!result.blocked) {
                            setSocialUsers((s) => ({
                              ...s,
                              blocked: s.blocked.filter((u) => u.id !== user.id),
                            }));
                          }
                          showMessage(t`Utilisateur débloqué.`);
                        } catch (error) {
                          showMessage(
                            error instanceof Error
                              ? error.message
                              : t`Impossible de modifier le blocage.`
                          );
                        }
                      })
                    }
                  >
                    {user.name ||
                      (user.username ? `@${user.username.replace(/^@/, '')}` : t`Utilisateur`)}{' '}
                    ×
                  </Button>
                ))}
                {socialUsers.muted.map((user) => (
                  <Button
                    key={`m-${user.id}`}
                    variant="outline"
                    size="xs"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          const result = await toggleMutedUserAction(user.id);
                          if (!result.muted) {
                            setSocialUsers((s) => ({
                              ...s,
                              muted: s.muted.filter((u) => u.id !== user.id),
                            }));
                          }
                          showMessage(t`Utilisateur masqué retiré.`);
                        } catch (error) {
                          showMessage(
                            error instanceof Error
                              ? error.message
                              : t`Impossible de modifier le masquage.`
                          );
                        }
                      })
                    }
                  >
                    {user.name ||
                      (user.username ? `@${user.username.replace(/^@/, '')}` : t`Utilisateur`)}{' '}
                    ×
                  </Button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border/60 p-4">
              <h3 className="text-sm font-semibold">{t`Demandes d'abonnement`}</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {t`Les comptes privés doivent approuver chaque nouvelle demande avant de partager leur contenu.`}
              </p>
              {followRequests.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  {t`Aucune demande en attente.`}
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {followRequests.map((request) => (
                    <div
                      key={request.requestId}
                      className="flex items-center justify-between gap-3 rounded-lg bg-muted/30 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {request.name ||
                            (request.username
                              ? `@${request.username.replace(/^@/, '')}`
                              : t`Utilisateur`)}
                        </p>
                        {request.username && (
                          <p className="truncate text-xs text-muted-foreground">
                            @{request.username}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          variant="solid"
                          tone="brand"
                          size="xs"
                          disabled={isPending}
                          onClick={() => decideFollowRequest(request.requestId, 'accept')}
                        >
                          <Check /> {t`Accepter`}
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={isPending}
                          onClick={() => decideFollowRequest(request.requestId, 'reject')}
                        >
                          <X /> {t`Refuser`}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border/60 p-4">
              <div className="flex items-start gap-3">
                <Accessibility className="mt-0.5 h-4 w-4 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold">{t`Mots masqués`}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t`Le contenu contenant ces mots sera filtré de votre fil d’actualité et de vos recommandations.`}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <Input
                  size="sm"
                  value={mutedInput}
                  onChange={(event) => setMutedInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') addMutedWord();
                  }}
                  placeholder={t`Ajouter un mot à masquer`}
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="solid"
                  tone="brand"
                  size="sm"
                  disabled={isPending || mutedInput.trim() === ''}
                  onClick={addMutedWord}
                >
                  <Plus /> {t`Ajouter`}
                </Button>
              </div>
              {mutedWords.length > 0 ? (
                <TagGroup
                  aria-label={t`Mots masqués`}
                  selectionMode="none"
                  size="sm"
                  onRemove={(keys) => {
                    for (const key of keys) removeMutedWord(String(key));
                  }}
                  className="mt-4"
                >
                  <TagList>
                    {mutedWords.map((word) => (
                      <Tag key={word} id={word}>
                        {word}
                      </Tag>
                    ))}
                  </TagList>
                </TagGroup>
              ) : (
                <p className="mt-4 text-xs text-muted-foreground">
                  {t`Aucun mot masqué pour le moment.`}
                </p>
              )}
            </div>
          </SettingsPanel>
        )}

        {activeSection === 'appearance' && (
          <SettingsPanel
            title={t`Apparence & lecture`}
            description={t`Une expérience calme, lisible et adaptée à votre attention.`}
          >
            <SelectRow
              label={t`Thème`}
              description={t`Choisissez la teinte de l’interface (clair ou sombre).`}
              value={mounted ? (theme ?? 'light') : 'light'}
              options={[
                ['light', t`Clair`],
                ['dark', t`Sombre`],
              ]}
              onChange={(value) => setTheme(value)}
            />
            <SelectRow
              label={t`Feed par défaut`}
              description={t`La vue ouverte lorsque vous arrivez sur l’accueil.`}
              value={settings.defaultFeed}
              options={[
                ['FOLLOWING', t`Abonnements`],
                ['DISCOVER', t`Découvrir`],
              ]}
              onChange={(value) =>
                patchSettings({ defaultFeed: value as AccountSettingsPatch['defaultFeed'] })
              }
            />
            <SelectRow
              label={t`Taille du texte`}
              description={t`Ajuste la taille de lecture dans l’application.`}
              value={String(settings.fontScale)}
              options={[
                ['90', t`Petite`],
                ['100', t`Standard`],
                ['110', t`Grande`],
                ['125', t`Très grande`],
              ]}
              onChange={(value) => patchSettings({ fontScale: Number(value) })}
            />
            <div className="rounded-xl border border-border/60 bg-muted/20 px-4 py-4">
              <p className="text-xs font-medium text-muted-foreground">{t`Aperçu de la lecture`}</p>
              <article className="mt-2 space-y-2" style={{ fontSize: `${settings.fontScale}%` }}>
                <h4 className="font-bold">{t`Le temps long de la lecture attentive.`}</h4>
                <p className="leading-relaxed text-muted-foreground">
                  {t`Une taille de texte confortable réduit la fatigue et prolonge l’attention portée à chaque idée.`}
                </p>
                {settings.highContrast && (
                  <p className="text-xs font-medium text-primary">
                    {t`Contraste renforcé activé.`}
                  </p>
                )}
              </article>
            </div>
            <ToggleRow
              label={t`Lecture automatique des médias`}
              description={t`Lance automatiquement les vidéos et contenus animés.`}
              checked={settings.autoplayMedia}
              onChange={(value) => patchSettings({ autoplayMedia: value })}
            />
            <ToggleRow
              label={t`Réduire les animations`}
              description={t`Respecte votre préférence pour une interface plus stable.`}
              checked={settings.reduceMotion}
              onChange={(value) => patchSettings({ reduceMotion: value })}
            />
            <ToggleRow
              label={t`Contraste renforcé`}
              description={t`Améliore la lisibilité des éléments d’interface.`}
              checked={settings.highContrast}
              onChange={(value) => patchSettings({ highContrast: value })}
            />
            <div className="rounded-xl border border-border/60 p-4">
              <div className="flex items-start gap-3">
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold">{t`Langues de lecture`}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t`Cochez les langues dans lesquelles vous souhaitez découvrir et lire des publications.`}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {READING_LANGUAGE_OPTIONS.map((lang) => (
                  <Checkbox
                    key={lang.code}
                    size="sm"
                    tone="brand"
                    isSelected={hasReadingLanguage(readingLanguages, lang.code)}
                    isDisabled={isPending}
                    onChange={(selected) => toggleReadingLanguage(lang.code, selected)}
                    label={lang.label()}
                    className="w-full rounded-lg border border-border/50 px-3 py-2 hover:bg-muted/30"
                  />
                ))}
              </div>
              {detectedLanguages.length > 0 && (
                <div className="mt-3 rounded-lg border border-border/50 bg-muted/20 p-3">
                  <p className="text-xs font-medium">{t`Détectées d’après vos lectures récentes`}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {detectedLanguages.map((code) => {
                      const selected = hasReadingLanguage(readingLanguages, code);
                      return (
                        <Button
                          key={code}
                          size="xs"
                          variant={selected ? 'soft' : 'ghost'}
                          tone={selected ? 'brand' : 'neutral'}
                          disabled={isPending}
                          onClick={() => toggleReadingLanguage(code, !selected)}
                        >
                          {selected ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          {readingLanguageLabel(code)}
                        </Button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                    {t`Elles améliorent le classement de vos découvertes, sans jamais masquer les autres langues.`}
                  </p>
                </div>
              )}
            </div>
          </SettingsPanel>
        )}

        {activeSection === 'data' && (
          <SettingsPanel
            title={t`Données & sécurité`}
            description={t`Exportez vos données ou demandez la suppression de votre compte.`}
          >
            <SettingsLink
              icon={Download}
              title={t`Exporter mes données`}
              description={t`Téléchargez vos pensées, articles, signets, surlignages et préférences.`}
              onClick={exportData}
            />
            <SettingsLink
              icon={Accessibility}
              title={t`Mots masqués`}
              description={t`Gérez les mots filtrés de votre fil d’actualité.`}
              onClick={() => navigateToSection('privacy')}
            />
            <SettingsLink
              icon={Palette}
              title={t`Accessibilité`}
              description={t`Les réglages de lecture sont disponibles dans Apparence & lecture.`}
              onClick={() => navigateToSection('appearance')}
            />
            <SettingsLink
              icon={FileText}
              title={t`Documents légaux`}
              description={t`Conditions, confidentialité, cookies et consentements enregistrés.`}
              onClick={() => {
                window.location.href = routes.landing.legal();
              }}
            />
            {data.deletionRequest?.status === 'PENDING' && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-highlight/25 bg-highlight/[0.05] px-4 py-3 text-sm">
                <div>
                  <p className="font-medium text-foreground">{t`Suppression en attente`}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t`Demandée le`} {formatDate(data.deletionRequest.requestedAt)}.
                  </p>
                </div>
                <Button variant="outline" size="xs" onClick={cancelDeletion} disabled={isPending}>
                  {t`Annuler`}
                </Button>
              </div>
            )}
            <div className="rounded-xl border border-destructive/25 bg-destructive/[0.03] p-4">
              <div className="flex items-start gap-3">
                <Trash2 className="mt-0.5 h-4 w-4 text-destructive-text" />
                <div>
                  <h3 className="text-sm font-semibold text-destructive-text">
                    {t`Supprimer le compte`}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t`Votre demande sera traitée par l’équipe. Cette action est irréversible après validation.`}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Input
                  size="sm"
                  value={deletionConfirmation}
                  onChange={(event) => setDeletionConfirmation(event.target.value)}
                  placeholder={t`Écrivez DELETE`}
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="solid"
                  tone="danger"
                  size="sm"
                  disabled={isPending || deletionConfirmation !== 'DELETE'}
                  onClick={requestDeletion}
                >
                  {t`Demander la suppression`}
                </Button>
              </div>
            </div>
          </SettingsPanel>
        )}

        {isPending && (
          <p className="mt-4 text-center text-xs text-muted-foreground">{t`Enregistrement…`}</p>
        )}

        <nav
          aria-label={t`Navigation rapide des réglages`}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-2 py-2 backdrop-blur md:hidden"
        >
          <div className="mx-auto flex max-w-2xl items-center justify-around gap-1">
            {sections.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <Button
                  key={section.id}
                  variant={isActive ? 'soft' : 'ghost'}
                  tone={isActive ? 'brand' : 'neutral'}
                  size="xs"
                  onClick={() => navigateToSection(section.id)}
                  aria-label={section.label()}
                  aria-current={isActive ? 'page' : undefined}
                  className="h-auto min-w-0 flex-1 flex-col gap-1 px-1 py-1.5 text-[10px]"
                >
                  <Icon className="h-4 w-4" />
                  <span className="max-w-full truncate">{section.label()}</span>
                </Button>
              );
            })}
          </div>
        </nav>
      </div>
    </main>
  );
}

function SettingsHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-6 border-b border-border pb-5">
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
function SettingsPanel({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-5">
      <SettingsHeader title={title} description={description} />
      <div className="space-y-3">{children}</div>
    </div>
  );
}
function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-muted/20 px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-medium">{value}</p>
    </div>
  );
}
function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Switch
      isSelected={checked}
      onChange={onChange}
      label={<span className="text-sm font-medium">{label}</span>}
      description={description}
      className="items-center rounded-xl border border-border/60 px-4 py-3 hover:bg-muted/30"
    />
  );
}
function SelectRow({
  label,
  description,
  value,
  options,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  options: string[][];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 rounded-xl border border-border/60 px-4 py-3">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      </span>
      <Select
        label={label}
        hideLabel
        size="sm"
        className="w-[170px] shrink-0"
        value={value}
        onValueChange={onChange}
        options={options.map(([option, optionLabel]) => ({
          id: option,
          label: optionLabel,
        }))}
      />
    </label>
  );
}
function SettingsLink({
  icon: Icon,
  title,
  description,
  onClick,
  disabled = false,
}: {
  icon: typeof FileText;
  title: string;
  description: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      block
      disabled={disabled}
      onClick={onClick}
      className="h-auto items-center justify-start gap-3 rounded-xl border border-border/60 px-4 py-3 text-left font-normal whitespace-normal hover:bg-muted/30"
    >
      <Icon className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
      </span>
      {!disabled && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
    </Button>
  );
}
