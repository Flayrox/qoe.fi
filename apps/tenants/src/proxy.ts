// =====================================================================
// 🔄 apps/tenants/src/proxy.ts — Auth + Session Refresh & Multi-tenancy
// =====================================================================

import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@qoe/supabase/middleware';
import { parseTenantHost, getMainAppUrl } from '@qoe/config';
import {
  MAINTENANCE_PATH,
  isMaintenanceModeEnabled,
  shouldBypassMaintenance,
} from '@qoe/config/service-status';

export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const pathname = url.pathname;

  // 0. Maintenance pilotée par variable d'environnement : toutes les pages
  // (publications comprises) renvoient la page stable /maintenance, sauf les
  // pages utiles et les assets (bypass dans shouldBypassMaintenance).
  if (isMaintenanceModeEnabled() && !shouldBypassMaintenance(pathname)) {
    url.pathname = MAINTENANCE_PATH;
    url.search = '';
    return NextResponse.rewrite(url, {
      status: 503,
      headers: { 'Retry-After': '3600' },
    });
  }

  // 1. Skip Next.js internals, API, static files, already-rewritten tenant routes and SSO auth routes.
  // `/rss.xml` est une route tenant : elle doit être réécrite comme le reste du site
  // (sinon elle tombe sur le 404 global à cause du filtre d'extensions).
  const isTenantFeed = pathname === '/rss.xml';
  if (
    pathname === '/hors-ligne' ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/auth/sso') ||
    pathname.startsWith('/tenant/') ||
    (!isTenantFeed &&
      /\.(ico|png|jpg|jpeg|svg|css|js|webp|json|txt|xml|woff|woff2|ttf|eot)$/i.test(pathname))
  ) {
    return NextResponse.next();
  }

  // 1.5 Forward language cookie as request header
  const localeCookie = request.cookies.get('x-locale')?.value || 'fr';
  request.headers.set('x-locale', localeCookie);

  // 2. Refresh Supabase session (toujours)
  const { supabaseResponse, user } = await updateSession(request);
  if (supabaseResponse.status === 307 || supabaseResponse.status === 308) {
    return supabaseResponse;
  }

  // 2.5 Set locale header on response
  supabaseResponse.headers.set('x-locale', localeCookie);

  // 3. Multi-tenancy check via @qoe/config
  const hostname = request.headers.get('host') || '';
  const { subdomain, isSystemDomain } = parseTenantHost(hostname);

  if (!isSystemDomain && subdomain) {
    // ⚡ Redirige les liens de pensées vers l'application principale (feed / lecteur)
    // Résout le cas où un visiteur arrive sur (nomdutenant).qoe.fi/thought/... ou /:username/thought/...
    if (
      pathname === '/thought' ||
      pathname.startsWith('/thought/') ||
      pathname.includes('/thought/')
    ) {
      const mainAppUrl = getMainAppUrl(hostname);
      return NextResponse.redirect(`${mainAppUrl}${pathname}${url.search}`);
    }

    // ⚡ Passive SSO: Never redirect anonymous visitors or bots.
    // Redirection is strictly opt-in if explicitly requested via query param (?sso=sync).
    const isExplicitSync = url.searchParams.get('sso') === 'sync';
    if (isExplicitSync && !user) {
      const mainAppUrl = getMainAppUrl(hostname);
      const host = request.headers.get('host') || 'localhost:3000';
      const protocol = request.headers.get('x-forwarded-proto') || 'http';
      url.searchParams.delete('sso');
      // `state` lie le retour au navigateur qui a initié le flux : sans ce
      // cookie, un lien contenant le jeton SSO d'un attaquant pourrait fixer
      // la session de la victime (login CSRF).
      const state = crypto.randomUUID();
      const callbackPath = `/auth/sso/callback?state=${encodeURIComponent(state)}&redirect_to=${encodeURIComponent(pathname + url.search)}`;
      const callbackUrl = `${protocol}://${host}${callbackPath}`;

      const ssoSyncUrl = new URL(`${mainAppUrl}/auth/sso/sync`);
      ssoSyncUrl.searchParams.set('return_to', callbackUrl);
      ssoSyncUrl.searchParams.set('state', state);
      const redirect = NextResponse.redirect(ssoSyncUrl.toString());
      redirect.cookies.set('sso_state', state, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 300,
      });
      return redirect;
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-tenant-domain', subdomain);

    // Rewrite path to /tenant/[domain]/[path]
    url.pathname = `/tenant/${subdomain}${pathname}`;

    // Return rewritten path with session headers
    const rewriteResponse = NextResponse.rewrite(url, {
      request: {
        headers: requestHeaders,
      },
    });

    // Sync cookies from Supabase session refresh
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      rewriteResponse.cookies.set(cookie.name, cookie.value, cookie);
    });

    // Also forward locale header on rewrite
    rewriteResponse.headers.set('x-locale', localeCookie);

    return rewriteResponse;
  }

  return supabaseResponse;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};

export { proxy as middleware };
