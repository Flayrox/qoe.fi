'use client';

// =====================================================================
// 🔐 access-mfa-section — exigence de MFA forte et inventaire des comptes
// =====================================================================
// Deux gestes dans un seul endroit :
//   - voir qui ouvre la console (rôles actifs, promotion historique) et qui
//     possède un facteur fort vérifié (TOTP / WebAuthn) ;
//   - activer ou désactiver l'exigence de MFA forte (flag `authz-enforce`),
//     avec confirmation et motif facultatif — chaque changement est audité
//     côté Go (`access.mfa_enforcement`).
//
// L'écran ne promet pas plus que ce qu'il lit : si la table des facteurs
// n'est pas lisible, il l'affiche (`mfaInventoryAvailable = false`) au lieu
// d'annoncer « aucun MFA ».
// =====================================================================

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import { Button } from '@qoe/ui/button';
import { Callout } from '@qoe/ui/callout';
import { Input } from '@qoe/ui/input';
import { SectionHeader } from '@qoe/ui/section-header';
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@qoe/ui/table';
import { setMfaEnforcementAction } from '@/lib/admin-access-actions';
import { useStaffAction } from '@/components/queue/useStaffAction';
import type { AccessMfaOverview } from '@/lib/admin-access-data';

interface AccessMfaSectionProps {
  overview: AccessMfaOverview;
  canGrant: boolean;
}

export function AccessMfaSection({ overview, canGrant }: AccessMfaSectionProps) {
  const router = useRouter();
  const { loadingId, run } = useStaffAction<string>();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');

  const nextEnabled = !overview.enforced;
  const withMfa = overview.staff.filter((person) => person.mfaEnabled).length;

  const submit = async () => {
    const res = await run(
      'mfa-enforcement',
      () => setMfaEnforcementAction({ enabled: nextEnabled, reason }),
      {
        ok: nextEnabled
          ? 'Exigence MFA activée — le garde applique les refus de preuve.'
          : 'Exigence MFA désactivée — le garde repasse en observation.',
      }
    );
    if (res?.ok) {
      setConfirming(false);
      setReason('');
      router.refresh();
    }
  };

  return (
    <section
      className="space-y-4 rounded-panel border border-border/60 bg-card p-5"
      data-testid="access-mfa-section"
    >
      <SectionHeader
        eyebrow="Accès"
        title="Exigence MFA"
        description="Activez l’exigence de preuve forte (TOTP ou passkey) pour les actes sensibles, et vérifiez qui possède déjà un facteur vérifié."
        actions={
          <Badge
            variant="soft"
            tone={overview.enforced ? 'success' : 'neutral'}
            size="sm"
            data-testid="access-mfa-status"
          >
            {overview.enforced ? 'MFA exigée' : 'MFA non exigée'}
          </Badge>
        }
      />

      {!canGrant && (
        <Callout tone="info" live>
          <span data-testid="access-mfa-readonly">
            Vous pouvez lire l’inventaire, pas modifier l’exigence : la capacité admin.access.grant
            est requise.
          </span>
        </Callout>
      )}

      {overview.enforced && overview.mfaInventoryAvailable && withMfa < overview.staff.length && (
        <Callout tone="warning">
          <span>
            {overview.staff.length - withMfa} compte(s) staff sans facteur vérifié : leurs actes
            sensibles seront refusés tant qu’ils n’auront pas enrôlé une application
            d’authentification.
          </span>
        </Callout>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={nextEnabled ? 'solid' : 'outline'}
          tone={nextEnabled ? 'brand' : 'neutral'}
          size="sm"
          disabled={!canGrant || loadingId !== null || confirming}
          onClick={() => setConfirming(true)}
          data-testid="access-mfa-toggle"
        >
          {nextEnabled ? <ShieldCheck /> : <ShieldAlert />}
          {nextEnabled ? 'Activer l’exigence MFA' : 'Désactiver l’exigence MFA'}
        </Button>
      </div>

      {confirming && (
        <div
          className="space-y-3 border-t border-border/40 pt-4"
          data-testid="access-mfa-confirm-form"
        >
          <p className="text-xs text-muted-foreground">
            {nextEnabled
              ? 'Une session sans preuve forte récente ne pourra plus expédier les actes sensibles.'
              : 'Les refus de preuve seront seulement journalisés (mode observation).'}
          </p>
          <Input
            size="sm"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Motif (facultatif) — conservé dans le journal d’audit"
            aria-label="Motif du changement d’exigence MFA"
            data-testid="access-mfa-reason"
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="solid"
              tone={nextEnabled ? 'brand' : 'danger'}
              size="sm"
              loading={loadingId === 'mfa-enforcement'}
              disabled={loadingId !== null}
              onClick={() => void submit()}
              data-testid="access-mfa-confirm"
            >
              Confirmer
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loadingId !== null}
              onClick={() => {
                setConfirming(false);
                setReason('');
              }}
              data-testid="access-mfa-cancel"
            >
              Annuler
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2 border-t border-border/40 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Comptes staff</h3>
          <span className="text-xs text-muted-foreground" data-testid="access-mfa-count">
            {overview.staff.length === 0
              ? 'Aucun compte staff'
              : `${withMfa} / ${overview.staff.length} compte(s) avec MFA vérifiée`}
          </span>
        </div>

        {overview.staff.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-testid="access-mfa-empty">
            Aucun compte ne détient de rôle staff actif pour l’instant.
          </p>
        ) : (
          <Table
            aria-label="Comptes staff et état MFA"
            size="md"
            data-testid="access-mfa-inventory"
          >
            <TableHeader>
              <TableColumn isRowHeader>Personne</TableColumn>
              <TableColumn>Rôles</TableColumn>
              <TableColumn>MFA</TableColumn>
            </TableHeader>
            <TableBody items={overview.staff}>
              {(person) => (
                <TableRow id={person.userId} data-testid={`access-mfa-row-${person.userId}`}>
                  <TableCell>
                    <div className="font-medium text-foreground">
                      {person.name ?? person.username ?? person.email}
                    </div>
                    <div className="text-muted-foreground">{person.email}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {person.legacySuperadmin && (
                        <Badge variant="soft" tone="vivid" size="xs">
                          superadmin historique
                        </Badge>
                      )}
                      {person.roles.map((role) => (
                        <Badge key={role} variant="soft" tone="neutral" size="xs">
                          {role}
                        </Badge>
                      ))}
                      {!person.legacySuperadmin && person.roles.length === 0 && (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {!overview.mfaInventoryAvailable ? (
                      <Badge variant="soft" tone="neutral" size="xs">
                        inconnu
                      </Badge>
                    ) : (
                      <>
                        <Badge
                          variant="soft"
                          tone={person.mfaEnabled ? 'success' : 'danger'}
                          size="xs"
                          data-testid={`access-mfa-state-${person.userId}`}
                        >
                          {person.mfaEnabled ? 'vérifiée' : 'absente'}
                        </Badge>
                        {person.mfaEnabled && person.mfaMethods.length > 0 && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {person.mfaMethods.join(', ')}
                          </span>
                        )}
                      </>
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}

        {!overview.mfaInventoryAvailable && (
          <p
            className="text-xs text-muted-foreground"
            data-testid="access-mfa-inventory-unavailable"
          >
            L’inventaire des facteurs n’est pas lisible (table d’authentification absente ou
            inaccessible) : l’état MFA réel des comptes n’est pas affiché.
          </p>
        )}
      </div>
    </section>
  );
}
