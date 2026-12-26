'use client';

// =====================================================================
// 📨 Client « S'abonner avec qoe.fi » — confirmation explicite + résultat
// =====================================================================
// - Le clic sur le site tiers n'a jamais inscrit : c'est CE bouton qui
//   déclenche l'abonnement, pour la publication affichée uniquement.
// - Après succès/annulation : postMessage minimal ({ ok: true } /
//   { cancelled: true }) vers l'origine de `returnUrl` si la fenêtre a une
//   opener — jamais session, token ni email. Sans opener (repli redirection),
//   succès affiché + bouton de retour explicite (pas de redirect auto).
// =====================================================================

import { useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { subscribeWithQoeFiAction } from './actions';
import { Button } from '@qoe/ui/button';
import { t } from '@lingui/core/macro';

interface Props {
  email: string;
  publisherSlug: string;
  publisherId: string | null;
  publisherName: string | null;
  returnUrl: string | null;
  alreadySubscribed?: boolean;
}

function returnOrigin(returnUrl: string | null): string | null {
  if (!returnUrl) return null;
  try {
    return new URL(returnUrl).origin;
  } catch {
    return null;
  }
}

export function SubscribeWithQoeFiClient({
  email,
  publisherSlug,
  publisherId,
  publisherName,
  returnUrl,
  alreadySubscribed = false,
}: Props) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState('');
  const [cancelled, setCancelled] = useState(false);

  const displayName = publisherName ?? publisherSlug;
  const hasOpener = typeof window !== 'undefined' && !!window.opener;

  const notify = (result: { ok: true } | { cancelled: true }) => {
    // Résultat minimal uniquement. L'origine cible est celle de l'URL de
    // retour validée côté serveur ; à défaut, '*' est inacceptable — on
    // n'émet rien (le bouton de retour explicite prend le relais).
    const origin = returnOrigin(returnUrl);
    if (!hasOpener || !origin) return;
    try {
      window.opener.postMessage(result, origin);
    } catch {
      // Opener déjà fermée : le résultat reste affiché ici.
    }
  };

  const confirm = async () => {
    if (!publisherId) {
      setStatus('error');
      setMessage(t`Publication introuvable. Revenez sur le site du créateur et réessayez.`);
      return;
    }
    setStatus('loading');
    setMessage('');
    const res = await subscribeWithQoeFiAction({ email, publisherId });
    if (res.ok) {
      setStatus('done');
      setActive(!!res.active);
      notify({ ok: true });
    } else {
      setStatus('error');
      setMessage(res.error ?? t`Abonnement impossible pour le moment.`);
    }
  };

  const cancel = () => {
    setCancelled(true);
    notify({ cancelled: true });
  };

  if (alreadySubscribed) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-success/15 text-success-text">
          <Check className="size-5 stroke-[2.5]" />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          qoe.fi
        </p>
        <h1 className="mt-2 text-xl font-bold">{t`Vous êtes déjà abonné à ${displayName}`}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t`Votre compte ${email} est déjà inscrit à cette newsletter.`}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {returnUrl && (
            <Button asChild variant="solid" tone="neutral" size="md">
              <a href={returnUrl}>{t`Retourner sur le site`}</a>
            </Button>
          )}
          <Button asChild variant="outline" size="md">
            <Link href="/settings/subscriptions">{t`Gérer mes abonnements`}</Link>
          </Button>
        </div>
      </main>
    );
  }

  if (cancelled) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <h1 className="text-lg font-semibold">{t`Abonnement annulé`}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t`Rien n'a été inscrit. Vous pouvez fermer cette fenêtre.`}
        </p>
        {returnUrl && (
          <a
            href={returnUrl}
            className="mt-4 rounded-xl bg-foreground px-5 py-2.5 text-sm font-semibold text-background"
          >
            Retourner sur le site
          </a>
        )}
      </main>
    );
  }

  if (status === 'done') {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <h1 className="text-lg font-semibold">
          {active ? t`Abonnement confirmé !` : t`Plus qu’une étape !`}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {active ? (
            <>{t`Vous recevrez la newsletter de ${displayName} à ${email}.`}</>
          ) : (
            <>{t`Un lien vient de partir vers ${email} — cliquez dessus pour activer l'abonnement à ${displayName}.`}</>
          )}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {returnUrl
            ? t`Vous pouvez fermer cette fenêtre ou retourner sur le site.`
            : t`Vous pouvez fermer cette fenêtre.`}
        </p>
        {returnUrl && (
          <a
            href={returnUrl}
            className="mt-4 rounded-xl bg-foreground px-5 py-2.5 text-sm font-semibold text-background"
          >
            Retourner sur le site
          </a>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">qoe.fi</p>
      <h1 className="mt-2 text-xl font-bold">{t`Confirmer l'abonnement à ${displayName} ?`}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t`Avec votre compte`} <span className="font-semibold text-foreground">{email}</span>.
        <br />
        {t`Le site tiers ne recevra ni votre session, ni votre adresse — seulement le résultat.`}
      </p>
      {status === 'error' && <p className="mt-3 text-sm text-destructive-text">{message}</p>}
      <div className="mt-6 flex gap-3">
        {/* spacing="free" : padding 24 px hors échelle (CTA de confirmation) */}
        <Button
          size="auto"
          spacing="free"
          variant="solid"
          onClick={() => void confirm()}
          loading={status === 'loading'}
          className="gap-1.5 rounded-xl bg-foreground px-6 py-2.5 text-sm font-semibold text-background leading-[20px]"
        >
          {status === 'loading' ? 'Confirmation…' : "Oui, m'abonner"}
        </Button>
        {/* spacing="free" : padding 24 px hors échelle (CTA de confirmation) */}
        <Button
          size="auto"
          spacing="free"
          variant="outline"
          onClick={cancel}
          disabled={status === 'loading'}
          className="gap-1.5 rounded-xl px-6 py-2.5 text-sm font-semibold leading-[20px]"
        >
          {t`Annuler`}
        </Button>
      </div>
    </main>
  );
}
