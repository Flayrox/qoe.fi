// =====================================================================
// 🖥️ Server Component — apps/admin/src/app/(admin)/admin/oauth/page.tsx
// =====================================================================
// Console superadmin : audit et approbation des applications OAuth 2.1 / OIDC.
// =====================================================================

import React from 'react';
import { getOAuthClients } from '@/lib/admin-data';
import { OAuthAppsClient, type OAuthClientAdmin } from './components/oauth-apps-client';
import { getAdminIdentity, requireCapability } from '@/lib/admin-identity';

export default async function AdminOAuthAppsPage() {
  requireCapability(await getAdminIdentity(), 'admin.oauth.read');

  // Applications OAuth (Go en primaire : aucune écriture locale).
  const clients = await getOAuthClients();

  const serialized: OAuthClientAdmin[] = clients.map((c) => ({
    id: c.id,
    clientId: c.clientId,
    name: c.name,
    description: c.description,
    logoUrl: c.logoUrl,
    homepageUrl: c.homepageUrl,
    redirectUris: c.redirectUris,
    scopes: c.scopes,
    clientType: c.clientType,
    status: c.status,
    ownerName: c.ownerName,
    ownerEmail: c.ownerEmail,
    ownerUsername: c.ownerUsername,
    createdAt: c.createdAt,
  }));

  return (
    <div className="w-full max-w-6xl mx-auto space-y-10">
      <div>
        <h1 className="text-[17px] font-semibold tracking-tight text-foreground">
          Applications OAuth
        </h1>
        <p className="mt-1 max-w-3xl type-size-sm leading-5 text-muted-foreground">
          Auditez et activez les applications « Se connecter avec qoefi » créées par les
          développeurs du réseau.
        </p>
      </div>

      <OAuthAppsClient initialClients={serialized} />
    </div>
  );
}
