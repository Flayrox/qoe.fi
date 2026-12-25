// =====================================================================
// 📏 Limites serveur lues par les formulaires (mobile)
// =====================================================================
// Même contrat que le web : CONTENT_LIMITS de GET /v1/home/config, avec
// repli sur DEFAULT_SERVER_CONTENT_LIMITS (aligné sur @qoe/schemas).
// =====================================================================

import { useEffect, useState } from 'react';
import {
  DEFAULT_SERVER_CONTENT_LIMITS,
  parseServerContentLimits,
  type ServerContentLimits,
} from '@qoe/config/content-limits';

import { getApiBaseUrl } from '@/lib/api';

let cached: ServerContentLimits | null = null;
let pending: Promise<ServerContentLimits> | null = null;

export function loadServerContentLimits(): Promise<ServerContentLimits> {
  if (cached) return Promise.resolve(cached);
  if (pending) return pending;
  pending = fetch(`${getApiBaseUrl()}/v1/home/config`)
    .then((res) => (res.ok ? res.json() : null))
    .then((config) => {
      cached = parseServerContentLimits(config);
      return cached;
    })
    .catch(() => DEFAULT_SERVER_CONTENT_LIMITS)
    .finally(() => {
      pending = null;
    });
  return pending;
}

export function useServerContentLimits(): ServerContentLimits {
  const [limits, setLimits] = useState<ServerContentLimits>(
    cached ?? DEFAULT_SERVER_CONTENT_LIMITS
  );

  useEffect(() => {
    if (cached || process.env.NODE_ENV === 'test') return;
    let alive = true;
    void loadServerContentLimits().then((next) => {
      if (alive) setLimits(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  return limits;
}
