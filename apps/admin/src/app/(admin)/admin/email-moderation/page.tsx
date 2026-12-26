import React from 'react';
import {
  getAdminEmailModerationLog,
  getAdminEmailPendingReviews,
  getAdminEmailPolicy,
  getAdminEmailPublishers,
} from '@/lib/admin-email-moderation-data';
import { getAdminIdentity, requireCapability } from '@/lib/admin-identity';
import { UnavailableNotice } from '@/components/shell/UnavailableNotice';
import { EmailModerationConsole } from './email-moderation-console';

export default async function AdminEmailModerationPage() {
  const identity = await getAdminIdentity();
  requireCapability(identity, 'admin.deliveries.read');
  const caps = identity?.capabilities ?? [];
  const canModerate = caps.includes('admin.campaigns.write');
  const canExclude = caps.includes('admin.subscriptions.write');
  const canConfig = caps.includes('admin.config.write');
  const canRetry = caps.includes('admin.deliveries.retry');

  const [publishersRead, pendingRead, logRead, policyRead] = await Promise.all([
    getAdminEmailPublishers(),
    getAdminEmailPendingReviews(),
    getAdminEmailModerationLog(),
    getAdminEmailPolicy(),
  ]);

  return (
    <div className="space-y-4">
      <div className="border-b border-border pb-3">
        <h1 className="text-base font-semibold tracking-tight text-foreground">
          Modération e-mail
        </h1>
        <p className="type-size-sm text-muted-foreground">
          Couper les envois d’une publication, valider ou refuser sa première newsletter, suivre
          plaintes et rebonds par publication, gérer la liste d’exclusion et les réglages e-mail.
          Les mails de compte (confirmation, réinitialisation) ne sont jamais coupés par ces
          boutons.
        </p>
      </div>

      {!publishersRead.ok && <UnavailableNotice what="L’état e-mail des publications" />}
      {!pendingRead.ok && <UnavailableNotice what="La file de revue des newsletters" />}
      {!logRead.ok && <UnavailableNotice what="Le journal de modération e-mail" />}
      {!policyRead.ok && <UnavailableNotice what="Les réglages de modération e-mail" />}

      <EmailModerationConsole
        initialPublishers={publishersRead.ok ? publishersRead.data : []}
        initialPending={pendingRead.ok ? pendingRead.data : []}
        initialLog={logRead.ok ? logRead.data : []}
        initialPolicy={policyRead.ok ? policyRead.data : null}
        publishersUnavailable={!publishersRead.ok}
        pendingUnavailable={!pendingRead.ok}
        logUnavailable={!logRead.ok}
        policyUnavailable={!policyRead.ok}
        canModerate={canModerate}
        canExclude={canExclude}
        canConfig={canConfig}
        canRetry={canRetry}
      />
    </div>
  );
}
