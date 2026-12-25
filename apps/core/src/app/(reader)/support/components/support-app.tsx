'use client';

import React, { useEffect, useState } from 'react';
import { toast } from '@qoe/ui/toast';
import { Select } from '@qoe/ui/select';
import { LifeBuoy, ShieldCheck } from 'lucide-react';
import { DossierThread } from '@/components/dossiers/DossierThread';
import { URLS, getMonorepoUrl } from '@qoe/config';
import { Button } from '@qoe/ui/button';
import { formatDateTime } from '@qoe/formatters';
import { Input, Textarea } from '@qoe/ui/input';
import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';

// Centre d'aide public (vitrine) : réponses immédiates avant d'ouvrir un
// dossier. URLS.LANDING = hi.qoe.fi (env-aware : dev/staging/prod).
const SSR_LANDING_URL = getMonorepoUrl('landing', '');
import {
  openSupportTicketAction,
  addSupportMessageAction,
  getMySupportTicketAction,
  listMySupportTicketsAction,
  SUPPORT_KINDS,
  type SupportTicketDTO,
} from '@qoe/sdk';

interface SupportAppProps {
  initialItems: SupportTicketDTO[];
}

/** Descripteurs résolus au rendu : pas de `t` figé au niveau module. */
const STATUS_LABEL: Record<string, MessageDescriptor> = {
  open: msg`Ouvert — en attente`,
  under_review: msg`Pris en main`,
  closed: msg`Clos`,
};

export function SupportApp({ initialItems }: SupportAppProps) {
  const [helpCenterUrl, setHelpCenterUrl] = useState(`${SSR_LANDING_URL}/support`);
  useEffect(() => {
    setHelpCenterUrl(`${URLS.LANDING}/support`);
  }, []);
  const [items, setItems] = useState<SupportTicketDTO[]>(initialItems ?? []);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SupportTicketDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [kind, setKind] = useState<string>('other');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const refreshList = async () => {
    const res = await listMySupportTicketsAction({ limit: 20 });
    if (res.ok) setItems(res.data?.items ?? []);
  };

  const openDetail = async (id: string) => {
    if (openId === id) {
      setOpenId(null);
      setDetail(null);
      return;
    }
    setOpenId(id);
    const res = await getMySupportTicketAction(id);
    if (res.ok) setDetail(res.data.ticket);
  };

  const submitOpen = async () => {
    if (subject.trim().length < 5 || message.trim().length < 1) return;
    setLoading(true);
    try {
      const res = await openSupportTicketAction({
        kind,
        subject: subject.trim(),
        message: message.trim(),
      });
      if (res.ok) {
        toast.success('Dossier ouvert — le staff va le prendre en main.');
        setSubject('');
        setMessage('');
        await refreshList();
      } else {
        toast.error(
          typeof res.error === 'string'
            ? res.error
            : t`Ouverture impossible (un dossier est peut-être déjà ouvert pour ce motif).`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const submitMessage = async (id: string, text: string): Promise<boolean> => {
    setLoading(true);
    try {
      const res = await addSupportMessageAction({ ticketId: id, body: text });
      if (res.ok) {
        const d = await getMySupportTicketAction(id);
        if (d.ok) setDetail(d.data.ticket);
        return true;
      }
      toast.error(typeof res.error === 'string' ? res.error : t`Envoi impossible.`);
      return false;
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-8">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
          <LifeBuoy className="w-4 h-4" />
          {t`Aide`}
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{t`Support`}</h1>
        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
          {t`Un problème de compte, de contenu, d'API, d'import ou de livraison ? D'abord, le`}{' '}
          <a href={helpCenterUrl} className="underline underline-offset-2 font-semibold">
            {t`centre d'aide`}
          </a>{' '}
          {t`(réponses immédiates) — sinon ouvrez un dossier, un par motif, le reste s'écrit dedans. Pour contester une mesure anti-abus,`}{' '}
          <a href="/appeals" className="underline underline-offset-2 font-semibold">
            {t`voyez vos recours`}
          </a>
          .
        </p>
      </div>

      <div className="bg-muted/40 border border-border/40 rounded-xl p-4 space-y-2">
        <h2 className="text-sm font-semibold">{t`Ouvrir un dossier`}</h2>
        <div className="flex gap-2">
          <Select
            label={t`Type de demande`}
            hideLabel
            size="sm"
            className="w-48"
            value={kind}
            onValueChange={setKind}
            options={SUPPORT_KINDS.map((supportKind) => ({
              id: supportKind.id,
              label: supportKind.label,
            }))}
          />
          <Input
            size="auto"
            spacing="md"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={t`Sujet (5-200 caractères)…`}
            className="flex-1 text-xs py-2 rounded-xl border border-border bg-background outline-none leading-[16px] justify-normal inline-block"
          />
        </div>
        <Textarea
          size="auto"
          spacing="md"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t`Décrivez le problème…`}
          rows={3}
          className="w-full text-sm rounded-xl border border-border bg-background outline-none leading-[20px] justify-normal inline-block"
        />
        <Button
          variant="solid"
          size="auto"
          loading={loading}
          disabled={subject.trim().length < 5 || message.trim().length < 1}
          onClick={() => void submitOpen()}
          spacing="lg"
          className="items-center rounded-xl bg-foreground py-2 text-xs font-bold text-background leading-[16px] justify-normal"
        >
          {t`Ouvrir`}
        </Button>
      </div>

      <div className="space-y-3">
        {(items ?? []).length === 0 ? (
          <div className="border border-border/40 rounded-xl p-10 text-center text-muted-foreground space-y-2">
            <ShieldCheck className="w-7 h-7 mx-auto opacity-60" />
            <p className="text-sm font-semibold">{t`Aucun dossier`}</p>
            <p className="text-xs">{t`Vos demandes d'aide apparaîtront ici, avec les réponses.`}</p>
          </div>
        ) : (
          (items ?? []).map((ticket) => {
            const expanded = openId === ticket.id;
            const shown = expanded && detail?.id === ticket.id ? detail : ticket;
            return (
              <div key={ticket.id} className="border border-border/40 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-muted">
                    {STATUS_LABEL[ticket.status]
                      ? i18n._(STATUS_LABEL[ticket.status])
                      : ticket.status}
                  </span>
                  <span className="type-size-xs text-muted-foreground">
                    {formatDateTime(ticket.createdAt)}
                  </span>
                </div>
                <p className="text-sm font-semibold">{ticket.subject}</p>
                <Button
                  variant="link"
                  onClick={() => void openDetail(ticket.id)}
                  className="gap-1.5 text-xs font-semibold underline underline-offset-2 leading-[16px]"
                >
                  {expanded ? t`Refermer` : t`Voir le dossier`}
                </Button>
                {expanded && (
                  <DossierThread
                    messages={shown.messages ?? []}
                    viewerId={ticket.openedBy}
                    canWrite={ticket.status !== 'closed'}
                    closedHint={t`Dossier clos — ouvrez-en un nouveau si besoin.`}
                    placeholder={t`Écrire au dossier…`}
                    sending={loading}
                    onSend={(text) => submitMessage(ticket.id, text)}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
