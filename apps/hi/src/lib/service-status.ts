// =====================================================================
// 🩺 service-status — sonde publique de l'état du service (apps/hi)
// =====================================================================
// Lit `/healthz` de l'API Go avec un délai borné. Jamais d'exception : la
// page /statut doit toujours s'afficher, même quand l'API ne répond pas.
// =====================================================================

export type ApiStatus = 'operational' | 'degraded' | 'unavailable';

export function parseApiStatus(raw: unknown): ApiStatus {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'degraded';
  const record = raw as Record<string, unknown>;
  return record.status === 'ok' ? 'operational' : 'degraded';
}

export interface CheckApiStatusOptions {
  apiUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export async function checkApiStatus(options: CheckApiStatusOptions = {}): Promise<ApiStatus> {
  const base = (options.apiUrl ?? process.env.QOE_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) return 'unavailable';

  const doFetch = options.fetchImpl ?? fetch;
  try {
    const init: RequestInit & { cache: 'no-store' } = {
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? 3000),
    };
    const res = await doFetch(`${base}/healthz`, init);
    if (!res.ok) return 'degraded';
    return parseApiStatus(await res.json());
  } catch {
    return 'unavailable';
  }
}
