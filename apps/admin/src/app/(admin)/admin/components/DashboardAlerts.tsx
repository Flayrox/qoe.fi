// =====================================================================
// 🚨 DashboardAlerts — ce qui ne va pas, visible dès le tableau de bord
// =====================================================================
// Le tableau de bord ne doit pas obliger à ouvrir `/admin/health` pour savoir
// qu'une surface dérive. Ce composant réutilise le rapport SLO déjà produit
// par Go (`GET /v1/admin/slo`) : mêmes alertes, mêmes seuils, aucune règle
// recopiée côté Next.js.
//
// Trois états, jamais confondus :
//   - rapport absent  → « surveillance indisponible » (pas un faux « tout va
//     bien ») ;
//   - alertes actives → liste triée critique d'abord, chacune avec le lien
//     vers l'écran détaillé ;
//   - aucune alerte   → ligne verte compacte + état des 5 surfaces.
// =====================================================================

import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ChevronRight, ShieldAlert } from 'lucide-react';
import { Badge } from '@qoe/ui/badge';
import type { AlertSeverity, PlatformAlert, PlatformSLOReport } from '@/lib/admin-infra-data';

/** Écran détaillé d'une alerte selon sa surface. */
export function dashboardAlertHref(surface: string): string {
  switch (surface) {
    case 'outbox':
      return '/admin/notifications';
    case 'email_deliverability':
      return '/admin/email-health';
    default:
      return '/admin/health';
  }
}

const SEVERITY_ORDER: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };

/** Trie les alertes : critique d'abord, puis avertissement, puis info. */
export function sortDashboardAlerts(alerts: PlatformAlert[]): PlatformAlert[] {
  return [...alerts].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
  );
}

const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  critical: 'Critique',
  warning: 'Dégradé',
  info: 'Info',
};

function surfaceLabel(status: PlatformSLOReport['surfaces'][number]['status']): {
  label: string;
  tone: 'success' | 'vivid' | 'danger';
} {
  if (status === 'critical') return { label: 'Critique', tone: 'danger' };
  if (status === 'warning') return { label: 'Dégradé', tone: 'vivid' };
  return { label: 'Nominal', tone: 'success' };
}

export function DashboardAlerts({ report }: { report: PlatformSLOReport | null }) {
  if (!report) {
    return (
      <section
        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2"
        aria-label="Alertes de la plateforme"
        data-testid="dashboard-alerts"
      >
        <span className="inline-flex items-center gap-1.5 type-size-sm font-medium text-foreground">
          <ShieldAlert className="size-4 text-destructive-text" aria-hidden />
          Surveillance des alertes indisponible
        </span>
        <Link
          href="/admin/health"
          className="inline-flex items-center gap-1 type-size-xs font-medium text-primary hover:underline"
        >
          Ouvrir Santé
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </section>
    );
  }

  const alerts = sortDashboardAlerts(report.alerts);

  if (alerts.length === 0) {
    return (
      <section
        className="space-y-2 rounded-md border border-success/30 bg-success/5 px-3 py-2"
        aria-label="Alertes de la plateforme"
        data-testid="dashboard-alerts"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 type-size-sm font-medium text-foreground">
            <CheckCircle2 className="size-4 text-success-text" aria-hidden />
            Aucune alerte active
          </span>
          <Link
            href="/admin/health"
            className="inline-flex items-center gap-1 type-size-xs font-medium text-primary hover:underline"
          >
            Détail santé
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 type-size-xs text-muted-foreground">
          {report.surfaces.map((surface) => {
            const state = surfaceLabel(surface.status);
            return (
              <li key={surface.id} className="inline-flex items-center gap-1.5">
                <Badge variant="soft" tone={state.tone} size="xs">
                  {state.label}
                </Badge>
                <span>
                  {surface.name} · {surface.currentValue}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <section
      className="space-y-2 rounded-md border border-border bg-card p-3"
      aria-label="Alertes de la plateforme"
      data-testid="dashboard-alerts"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 type-size-sm font-semibold text-foreground">
          <AlertTriangle className="size-4 text-destructive-text" aria-hidden />
          Alertes actives ({alerts.length})
        </span>
        <Link
          href="/admin/health"
          className="inline-flex items-center gap-1 type-size-xs font-medium text-primary hover:underline"
        >
          Détail santé
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <ul className="space-y-1.5">
        {alerts.map((alert) => (
          <li
            key={alert.id}
            className={`rounded border px-2.5 py-1.5 ${
              alert.severity === 'critical'
                ? 'border-destructive/40 bg-destructive/10'
                : 'border-highlight/40 bg-highlight/10'
            }`}
            data-testid={`dashboard-alert-${alert.id}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 type-size-xs font-medium text-foreground">
                <Badge
                  variant="soft"
                  tone={alert.severity === 'critical' ? 'danger' : 'vivid'}
                  size="xs"
                >
                  {SEVERITY_LABEL[alert.severity] ?? alert.severity}
                </Badge>
                {alert.title}
              </span>
              <Link
                href={dashboardAlertHref(alert.surface)}
                className="inline-flex items-center gap-1 type-size-xs font-medium text-primary hover:underline"
                data-testid={`dashboard-alert-link-${alert.id}`}
              >
                Voir le détail
                <ChevronRight className="size-3.5" aria-hidden />
              </Link>
            </div>
            <p className="mt-0.5 type-size-xs text-muted-foreground">{alert.message}</p>
            {alert.recommendation && (
              <p className="mt-0.5 type-size-xs text-foreground">Action : {alert.recommendation}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
