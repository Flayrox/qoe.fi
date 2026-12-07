import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import { defineConfig, type Plugin } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const THEME_ENTRY = here('../../packages/theme/src/styles/index.css');

/**
 * `index.css` place ses `@source` avant ses `@import` — Tailwind le tolère
 * dans Next, pas le parseur CSS du navigateur, qui jette alors les tokens.
 * On remet les imports en tête pour que le banc charge le vrai thème.
 */
const hoistThemeImports = (): Plugin => ({
  name: 'qoe-hoist-theme-imports',
  enforce: 'pre',
  transform(code, id) {
    if (id.split('?')[0] !== THEME_ENTRY) return null;
    const imports = code.match(/^@import .*;$/gm) ?? [];
    const rest = code.replace(/^@import .*;$/gm, '');
    return `${imports.join('\n')}\n${rest}`;
  },
});

export default defineConfig({
  root: here('./'),
  plugins: [react(), hoistThemeImports()],
  resolve: {
    alias: [
      { find: /^next\/image$/, replacement: here('./stubs/next-image.tsx') },
      { find: /^@qoe\/sdk$/, replacement: here('./stubs/qoe-sdk.ts') },
      { find: /^@lingui\/core\/macro$/, replacement: here('./stubs/lingui-macro.ts') },
    ],
  },
  css: { postcss: { plugins: [tailwindcss()] } },
  // Le navigateur n'a pas `process` : le thème et la config lisent l'env.
  define: {
    'process.env': JSON.stringify({
      NODE_ENV: 'development',
      NEXT_PUBLIC_SUPABASE_URL: 'https://browser-harness.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'browser-harness-anon-key',
    }),
    global: 'globalThis',
  },
  server: { host: '127.0.0.1', port: 4317, strictPort: true },
});
