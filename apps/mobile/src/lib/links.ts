// Hôte de la vitrine publique pour les liens légaux / statut / support.
// En développement on laisse le Domain Hub résoudre localhost/lvh.me ; en
// build de production on cible explicitement qoe.fi (hi.qoe.fi).
import { isProductionBuild } from './env';

export function platformHostname(): string | undefined {
  const location = (globalThis as { location?: { hostname?: string } }).location;
  if (location?.hostname) return location.hostname;
  return isProductionBuild() ? 'qoe.fi' : undefined;
}
