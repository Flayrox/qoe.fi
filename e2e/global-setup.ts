// =====================================================================
// 🧭 e2e/global-setup.ts — préflight de la machine, avant le premier test
// =====================================================================
// Un seul implémenteur du préflight (`scripts/e2e-preflight.mjs`), appelé ici
// pour tout `pnpm e2e` : les vagues de `scripts/e2e.sh` le jouent aussi en
// amont (pour échouer avant les cinq builds), et le `globalSetup` couvre les
// invocations directes (`pnpm e2e --project=…`). Le message exact et la
// commande de réparation sont donc identiques quel que soit le point d'entrée.
//
// Pourquoi avant les tests : sans `lvh.me`/sous-domaines résolus, sans relais
// GoTrue sur 127.0.0.1:54321, la suite échoue spec par spec, 40 minutes
// durant, avec `ERR_NAME_NOT_RESOLVED` et des `/login` inattendus au lieu
// d'une cause nommée.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export default function globalSetup(): void {
  execFileSync(process.execPath, [path.join(process.cwd(), 'scripts', 'e2e-preflight.mjs')], {
    stdio: 'inherit',
  });
}
