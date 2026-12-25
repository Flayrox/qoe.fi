'use client';

import { useState } from 'react';
import { t } from '@lingui/core/macro';
import {
  useNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
} from '@qoe/sdk';
import { Switch } from '@qoe/ui/switch';
import {
  Loader2,
  Heart,
  MessageCircle,
  AtSign,
  UserPlus,
  Repeat,
  Building2,
  UsersRound,
  Mail,
} from 'lucide-react';

export function NotificationSettingsForm() {
  const { data: prefs, isLoading } = useNotificationPreferencesQuery();
  const updateMutation = useUpdateNotificationPreferencesMutation();
  // Le hook jette sur échec (`unwrapActionResult`) : sans ce relais, un refus
  // du serveur était totalement muet — le switch revenait simplement à l'état
  // serveur, comme si le clic n'avait pas eu lieu.
  const [saveError, setSaveError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin mb-2 text-primary" />
        <p className="text-sm">{t`Chargement de vos préférences...`}</p>
      </div>
    );
  }

  const handleToggle = (key: PreferenceKey, value: boolean) => {
    setSaveError(null);
    updateMutation.mutate(
      { [key]: value },
      {
        onError: (e) =>
          setSaveError(e instanceof Error && e.message ? e.message : t`Enregistrement impossible`),
      }
    );
  };

  const sections = [
    {
      title: t`J'aime & Réactions`,
      icon: Heart,
      iconColor: 'text-destructive-text',
      emailKey: 'emailLikes',
      pushKey: 'pushLikes',
      description: t`Alertes lorsque quelqu'un aime l'une de vos pensées ou publications.`,
    },
    {
      title: t`Réponses & Thread`,
      icon: MessageCircle,
      iconColor: 'text-primary',
      emailKey: 'emailReplies',
      pushKey: 'pushReplies',
      description: t`Alertes lorsqu'un membre répond directement à votre pensée.`,
    },
    {
      title: t`Mentions`,
      icon: AtSign,
      iconColor: 'text-highlight',
      emailKey: 'emailMentions',
      pushKey: 'pushMentions',
      description: t`Alertes lorsque votre nom d'utilisateur (@username) est cité.`,
    },
    {
      title: t`Abonnements`,
      icon: UserPlus,
      iconColor: 'text-primary',
      emailKey: 'emailFollows',
      pushKey: 'pushFollows',
      description: t`Alertes lorsqu'un nouveau lecteur s'abonne à votre profil.`,
    },
    {
      title: t`Repartages / Reposts`,
      icon: Repeat,
      iconColor: 'text-success-text',
      emailKey: 'emailReposts',
      pushKey: 'pushReposts',
      description: t`Alertes lorsqu'un membre republie votre pensée sur son fil.`,
    },
    {
      title: t`Commentaires d’articles`,
      icon: MessageCircle,
      iconColor: 'text-primary',
      emailKey: 'emailComments',
      pushKey: 'pushComments',
      description: t`Alertes lorsqu'un lecteur commente l'un de vos écrits publiés.`,
    },
    {
      title: t`Activité des Médias`,
      icon: Building2,
      iconColor: 'text-highlight',
      emailKey: 'emailMedia',
      pushKey: 'pushMedia',
      description: t`Invitations à rejoindre un Média, arrivées de membres, nouvelles publications de vos Médias.`,
    },
    {
      title: t`Collaborations & attributions`,
      icon: UsersRound,
      iconColor: 'text-primary',
      emailKey: 'emailCollaborations',
      pushKey: 'pushCollaborations',
      description: t`Invitations à signer un article, acceptations, refus et retraits de consentement.`,
    },
  ] as const;

  type EmailKey = (typeof sections)[number]['emailKey'];
  type PushKey = (typeof sections)[number]['pushKey'];
  type PreferenceKey = EmailKey | PushKey | 'emailEnabled';
  const emailEnabled = prefs?.emailEnabled ?? true;

  return (
    <div className="w-full max-w-2xl mx-auto p-4 space-y-6">
      <div className="border-b border-border pb-4">
        <h2 className="text-xl font-bold text-foreground">{t`Préférences de Notifications`}</h2>
        <p className="text-sm text-muted-foreground mt-1">
          {t`Personnalisez la façon dont vous souhaitez être informé des activités sur votre réseau.`}
        </p>
      </div>

      {saveError && (
        <p role="alert" className="text-xs font-semibold text-destructive-text">
          {t`Préférence non enregistrée :`} {saveError}
        </p>
      )}

      <div className="p-4 bg-card border border-border rounded-xl space-y-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-muted text-primary">
            <Mail className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-foreground text-base">{t`E-mails de notification`}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t`Activez ou coupez tous les e-mails de notification. Les préférences par catégorie ci-dessous ne s'appliquent que si les e-mails sont activés ; les e-mails de sécurité et les avis légaux restent envoyés.`}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-4">
          <Switch
            size="sm"
            isSelected={emailEnabled}
            isDisabled={updateMutation.isPending}
            onChange={(val) => handleToggle('emailEnabled', val)}
            label={t`Recevoir les e-mails de notification`}
            className="items-center gap-2.5"
          />

          <button
            type="button"
            onClick={() => handleToggle('emailEnabled', false)}
            disabled={!emailEnabled || updateMutation.isPending}
            className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t`Tout couper`}
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {sections.map((section) => {
          const Icon = section.icon;
          const emailVal = prefs?.[section.emailKey] ?? true;
          const pushVal = prefs?.[section.pushKey] ?? true;

          return (
            <div
              key={section.title}
              className="p-4 bg-card border border-border rounded-xl space-y-3 transition-colors hover:border-border/80"
            >
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg bg-muted ${section.iconColor}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-foreground text-base">{section.title}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">{section.description}</p>
                </div>
              </div>

              <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-4">
                <Switch
                  size="sm"
                  isSelected={pushVal}
                  onChange={(val) => handleToggle(section.pushKey, val)}
                  label={t`Notifications App / Push`}
                  className="items-center gap-2.5"
                />

                <Switch
                  size="sm"
                  isSelected={emailVal}
                  isDisabled={!emailEnabled || updateMutation.isPending}
                  onChange={(val) => handleToggle(section.emailKey, val)}
                  label={t`Alertes Email`}
                  className="items-center gap-2.5"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
