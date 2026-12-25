import type { NextConfig } from 'next';
import { linguiMacroSwcPlugin } from '@lingui/swc-plugin/options';
import { withSentryConfig } from '@sentry/nextjs/config';
import { mediaRemotePatterns } from '@qoe/supabase/storage';

/**
 * ⚙️ apps/tenants — Config Next.js pour le site public
 *
 * Sert : start.qoe.fi (landing) + qoe.fi/*.qoe.fi (tenants) + custom domains
 */
const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  reactCompiler: true,
  // 🧾 `next dev` écrit un bloc « agent rules » dans `AGENTS.md` : la clé
  // top-level `agentRules` le contrôle (voir apps/core/next.config.ts).
  agentRules: false,
  experimental: {
    swcPlugins: [linguiMacroSwcPlugin()],
    // 🧹 Sans ce garde-fou, Turbopack met son graphe en cache dans
    // `.next/dev/cache/turbopack` (RocksDB) : 19 Go mesurés pour core, sans
    // élagage, et un cache empoisonné par un `next dev` interrompu faisait
    // échouer le démarrage suivant (`Loading persistence directory failed` /
    // `invalid digit found in string`) — donc toute la stack e2e. Le cache de
    // build (`turbopackFileSystemCacheForBuild`) reste actif.
    turbopackFileSystemCacheForDev: false,
    // 🧾 `next dev` réécrit un `AGENTS.md` à chaque démarrage et resalit
    // l'arbre — voir apps/core/next.config.ts.
    agentUpgrade: false,
  },
  allowedDevOrigins: [
    'localhost',
    '192.168.1.86',
    '*.qoe.fi',
    '127.0.0.1',
    'qoe.test',
    '*.qoe.test',
    'lvh.me',
    '*.lvh.me',
  ],
  transpilePackages: [
    '@qoe/auth',
    '@qoe/config',
    '@qoe/db',
    '@qoe/flags',
    '@qoe/i18n',
    '@qoe/supabase',
    '@qoe/ui',
    '@qoe/utils',
    '@qoe/analytics',
    '@qoe/theme',
    '@qoe/observability',
  ],
  images: {
    dangerouslyAllowSVG: true,
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== 'production', // 🧪 Allow 127.0.0.1:54321 (Supabase local) — SSRF guard Next 16
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
    // 🖼️ Hôtes dérivés de l'environnement (`NEXT_PUBLIC_MEDIA_CDN_URL`,
    // `NEXT_PUBLIC_SUPABASE_URL`) + tiers connus : changer de CDN ne demande
    // plus de toucher à ce fichier (voir `@qoe/supabase/storage`).
    remotePatterns: mediaRemotePatterns(),
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "frame-ancestors 'self' http://*.lvh.me:* http://*.qoe.test:* http://localhost:* https://*.qoe.fi https://qoe.fi;",
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          {
            key: 'Content-Security-Policy-Report-Only',
            value:
              "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; img-src 'self' data: blob: https:; font-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self' https: wss:;",
          },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: 'qoe',
  project: 'javascript-nextjs',
  silent: !process.env.CI,
  widenClientFileUpload: true,
});
