import React from 'react';
import { getAdminEmailHealth, getAdminEmailSuppressions } from '@/lib/admin-email-data';
import { getAdminIdentity, requireCapability } from '@/lib/admin-identity';
import { UnavailableNotice } from '@/components/shell/UnavailableNotice';
import { EmailHealthConsole } from './email-health-console';

export default async function AdminEmailHealthPage() {
  const identity = await getAdminIdentity();
  requireCapability(identity, 'admin.deliveries.read');
  const canWrite = (identity?.capabilities ?? []).includes('admin.subscriptions.write');

  const [healthRead, suppressionsRead] = await Promise.all([
    getAdminEmailHealth(),
    getAdminEmailSuppressions(),
  ]);

  return (
    <div className="space-y-4">
      <div className="border-b border-border pb-3">
        <h1 className="text-base font-semibold tracking-tight text-foreground">
          Santé des e-mails
        </h1>
        <p className="type-size-sm text-muted-foreground">
          Envois, rebonds durs et mous, plaintes, clics suivis, abonnés en pause et liste de
          suppression — à partir des données déjà stockées, sans source externe ni pixel.
        </p>
      </div>

      {!healthRead.ok && <UnavailableNotice what="La santé des e-mails" />}
      {!suppressionsRead.ok && <UnavailableNotice what="La liste de suppression e-mail" />}

      <EmailHealthConsole
        health={healthRead.ok ? healthRead.data : null}
        initialSuppressions={suppressionsRead.ok ? suppressionsRead.data.items : []}
        total={suppressionsRead.ok ? suppressionsRead.data.total : 0}
        canWrite={canWrite}
        suppressionsUnavailable={!suppressionsRead.ok}
      />
    </div>
  );
}
