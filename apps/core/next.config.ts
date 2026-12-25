import type { NextConfig } from 'next';
import { linguiMacroSwcPlugin } from '@lingui/swc-plugin/options';
import { withSentryConfig } from '@sentry/nextjs/config';
import { mediaRemotePatterns } from '@qoe/supabase/storage';

/**
 * ⚙️ apps/core — Config Next.js pour le flux lecteur (qoe.fi)
 */
const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  reactCompiler: true,
  // 🧾 `next dev` écrit un bloc « agent rules » dans un `AGENTS.md` à chaque
  // démarrage : c'est la clé **top-level** `agentRules` qui le contrôle
  // (`experimental.agentUpgrade`, lui, ne coupe que les rappels de mise à
  // jour). Le dépôt a son propre guide, et deux `next dev` concurrents en
  // écrivaient même des copies « AGENTS 2.md ». Même réglage dans les autres apps.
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
    // 🧾 Les rappels de mise à jour de Next (`next dev`) ne s'affichent pas
    // dans un dépôt dont les versions sont pilotées par pnpm.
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
    '@qoe/moderation',
    '@qoe/supabase',
    '@qoe/ui',
    '@qoe/utils',
    '@qoe/analytics',
    '@qoe/theme',
    '@qoe/observability',
  ],
  // Isole du bundling RSC les paquets serveur lourds / CJS qui peuvent
  // déclencher des `require is not defined` intermittents à froid sous
  // Turbopack (ex. Sentry, dotenv). Chargés par le runtime Node au besoin.
  serverExternalPackages: ['@sentry/nextjs', '@sentry/node', 'dotenv'],
  // Slugs EN (l'app démarre en FR mais les routes sont anglaises) :
  // /recours → /appeals (301 — bookmarks et liens en vol préservés).
  //
  // Les documents légaux vivent sur la vitrine publique (apps/hi) : les
  // anciennes URL de l'app lecteur y renvoient définitivement.
  async redirects() {
    const landingUrl = (process.env.NEXT_PUBLIC_LANDING_URL || 'https://hi.qoe.fi').replace(
      /\/$/,
      ''
    );
    return [
      { source: '/recours', destination: '/appeals', permanent: true },
      { source: '/legal', destination: `${landingUrl}/legal`, permanent: true },
      { source: '/legal/:slug*', destination: `${landingUrl}/legal/:slug*`, permanent: true },
    ];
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
            key: 'Supports-Loading-Mode',
            value: 'credentialed-prerender',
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
};

export default withSentryConfig(nextConfig, {
  org: 'qoe',
  project: 'javascript-nextjs',
  silent: !process.env.CI,
  widenClientFileUpload: true,
});
