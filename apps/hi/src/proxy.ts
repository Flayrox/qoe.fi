// =====================================================================
// 🔄 apps/hi/src/proxy.ts — mode maintenance de la vitrine
// =====================================================================
// Next 16 : l'interception vit dans `src/proxy.ts` et s'exporte `proxy`.
// Hors maintenance, la vitrine reste strictement inchangée. En maintenance,
// les pages utiles (statut, légal, support, assets) restent accessibles.
// =====================================================================

import { NextResponse, type NextRequest } from 'next/server';
import {
  MAINTENANCE_PATH,
  isMaintenanceModeEnabled,
  shouldBypassMaintenance,
} from '@qoe/config/service-status';

export function proxy(request: NextRequest) {
  if (!isMaintenanceModeEnabled()) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (shouldBypassMaintenance(pathname)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = MAINTENANCE_PATH;
  url.search = '';
  return NextResponse.rewrite(url, {
    status: 503,
    headers: { 'Retry-After': '3600' },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
