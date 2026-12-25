// =====================================================================
// 🔄 apps/core/src/proxy.ts — Auth + Session Refresh pour qoe.fi (Lecteurs)
//
// ⚠️ Next 16 : l'interception vit dans `src/proxy.ts` et s'exporte `proxy`.
// Un `middleware.ts` racine, avec une app sous `src/`, est compilé puis
// **ignoré** — sans erreur : canonicalisation d'hôte et rafraîchissement de
// session tombaient en silence (mesuré le 2026-12-08).
// =====================================================================

import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@qoe/supabase/middleware';
import { getSafeRedirectUrl, isCrossOriginServerAction } from '@qoe/utils';
import {
  MAINTENANCE_PATH,
  isMaintenanceModeEnabled,
  shouldBypassMaintenance,
} from '@qoe/config/service-status';

export async function proxy(request: NextRequest) {
  // 0. Server actions : refus explicite d'une origine tierce avant toute
  //    lecture de session (voir packages/utils/server-action-origin).
  if (isCrossOriginServerAction(request)) {
    return new NextResponse(null, { status: 403 });
  }

  // 0.5 Maintenance pilotée par variable d'environnement : les pages utiles
  // (statut, légal, support, assets, auth, API) restent accessibles.
  if (isMaintenanceModeEnabled() && !shouldBypassMaintenance(request.nextUrl.pathname)) {
    const maintenanceUrl = request.nextUrl.clone();
    maintenanceUrl.pathname = MAINTENANCE_PATH;
    maintenanceUrl.search = '';
    return NextResponse.rewrite(maintenanceUrl, {
      status: 503,
      headers: { 'Retry-After': '3600' },
    });
  }

  const host = request.headers.get('host') || '';
  const hostname = host.split(':')[0];
  const url = request.nextUrl.clone();
  const pathname = url.pathname;

  // 1. Étape 0 Absolue : Canonicalisation immédiate de localhost -> lvh.me
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    url.hostname = 'lvh.me';
    return NextResponse.redirect(url);
  }

  // Read language cookie
  const localeCookie = request.cookies.get('x-locale')?.value || 'fr';

  // Forward language as a request header for Server Components
  request.headers.set('x-locale', localeCookie);

  // Refresh Supabase session (toujours)
  const { supabaseResponse, user } = await updateSession(request);
  if (supabaseResponse.status === 307 || supabaseResponse.status === 308) {
    return supabaseResponse;
  }

  // Set the locale header on the response
  supabaseResponse.headers.set('x-locale', localeCookie);

  // 2. Protection des routes privées des lecteurs
  const protectedRoutes = ['/settings', '/library', '/highlights', '/billing', '/onboarding'];
  const isProtectedRoute = protectedRoutes.some((route) => pathname.startsWith(route));

  if (isProtectedRoute && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('redirect', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(redirectUrl);
  }

  // 3. Si connecté et qu'on va sur /login, redirige vers la cible de retour (ou /home)
  if ((pathname === '/login' || pathname === '/register') && user) {
    const customRedirect =
      request.nextUrl.searchParams.get('redirect') || request.nextUrl.searchParams.get('next');
    if (customRedirect) {
      const safeRedirect = getSafeRedirectUrl(customRedirect, '');
      if (safeRedirect) {
        try {
          return NextResponse.redirect(new URL(safeRedirect, request.url));
        } catch {
          // Fallback si l'URL est invalide
        }
      }
    }
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/home';
    homeUrl.searchParams.delete('redirect');
    homeUrl.searchParams.delete('next');
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Skip Next.js internals + static files
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
