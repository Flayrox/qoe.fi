'use client';

// =====================================================================
// 📏 Limites serveur lues par les formulaires (web)
// =====================================================================
// GET /v1/home/config expose CONTENT_LIMITS. On garde la dernière valeur
// reçue en mémoire de module et on retombe sur DEFAULT_SERVER_CONTENT_LIMITS
// tant que la réponse n'est pas là (ou en cas d'échec) : un formulaire ne
// bloque jamais sur le réseau, mais suit toujours la borne du serveur.
// =====================================================================

import { useEffect, useState } from 'react';
import {
  DEFAULT_SERVER_CONTENT_LIMITS,
  parseServerContentLimits,
  URLS,
  type ServerContentLimits,
} from '@qoe/config';

let cached: ServerContentLimits | null = null;
let pending: Promise<ServerContentLimits> | null = null;

export function loadServerContentLimits(): Promise<ServerContentLimits> {
  if (cached) return Promise.resolve(cached);
  if (pending) return pending;
  pending = fetch(`${URLS.API}/v1/home/config`)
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
