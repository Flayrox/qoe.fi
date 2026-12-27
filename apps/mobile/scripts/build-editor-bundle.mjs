// =====================================================================
// 📦 build-editor-bundle.mjs — Compile l'éditeur riche Tiptap + Yjs
// =====================================================================
// Produit `apps/mobile/src/features/studio/editor/rich/editor-bundle.generated.ts`
// (un unique HTML auto-contenu, zéro dépendance réseau, compatible hors-ligne).
// Résout les paquets Tiptap / Yjs / Hocuspocus depuis `apps/studio/node_modules`.
// =====================================================================

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const require = createRequire(import.meta.url);
const esbuild = require(path.join(repoRoot, 'node_modules/esbuild'));

const entry = path.join(repoRoot, 'apps/mobile/src/features/studio/editor/rich/editor-entry.ts');
const outFile = path.join(
  repoRoot,
  'apps/mobile/src/features/studio/editor/rich/editor-bundle.generated.ts'
);

const result = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020', 'safari15'],
  platform: 'browser',
  write: false,
  nodePaths: [path.join(repoRoot, 'apps/studio/node_modules'), path.join(repoRoot, 'node_modules')],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const html = `<!doctype html>
<html lang="fr" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  :root {
    --bg: #000000;
    --fg: #f4f4f5;
    --muted: #a1a1aa;
    --border: rgba(255,255,255,0.14);
    --accent: #ea580c;
    --quote-bg: rgba(255,255,255,0.04);
  }
  html[data-theme="light"] {
    --bg: #ffffff;
    --fg: #18181b;
    --muted: #71717a;
    --border: rgba(0,0,0,0.12);
    --accent: #ea580c;
    --quote-bg: rgba(0,0,0,0.03);
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
    font-size: 17px;
    line-height: 1.62;
    min-height: 100%;
    overflow-x: hidden;
  }
  #editor {
    min-height: 280px;
    padding: 4px 0 28px 0;
  }
  .ProseMirror {
    outline: none;
    min-height: 260px;
    word-wrap: break-word;
    caret-color: var(--accent);
  }
  .ProseMirror p { margin: 0 0 0.85em 0; }
  .ProseMirror h2 {
    font-family: Georgia, "New York", serif;
    font-size: 24px;
    line-height: 1.25;
    margin: 1.2em 0 0.45em 0;
    letter-spacing: -0.02em;
  }
  .ProseMirror h3 {
    font-family: Georgia, "New York", serif;
    font-size: 20px;
    line-height: 1.3;
    margin: 1em 0 0.4em 0;
  }
  .ProseMirror blockquote {
    margin: 0.9em 0;
    padding: 0.25em 0 0.25em 14px;
    border-left: 3px solid var(--accent);
    color: var(--muted);
    background: var(--quote-bg);
    border-radius: 0 6px 6px 0;
  }
  .ProseMirror ul, .ProseMirror ol { padding-left: 22px; margin: 0.6em 0; }
  .ProseMirror li { margin: 0.25em 0; }
  .ProseMirror a { color: var(--accent); text-decoration: underline; }
  .ProseMirror code {
    font-family: ui-monospace, SFMono-Regular, monospace;
    font-size: 0.88em;
    padding: 1px 5px;
    border-radius: 5px;
    background: var(--quote-bg);
  }
  .ProseMirror pre {
    margin: 0.9em 0;
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--quote-bg);
    overflow-x: auto;
  }
  .ProseMirror pre code {
    background: transparent;
    padding: 0;
    font-size: 14px;
    line-height: 1.5;
  }
  .ProseMirror .paywall-divider {
    position: relative;
    margin: 22px 0;
    border-top: 1.5px dashed var(--accent);
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .ProseMirror .paywall-divider::after {
    content: "Réservé aux abonnés payants";
    position: absolute;
    top: -10px;
    padding: 2px 10px;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent);
    background: var(--bg);
    border: 1px solid var(--accent);
    border-radius: 999px;
  }
  .ProseMirror img {
    display: block;
    max-width: 100%;
    height: auto;
    border-radius: 12px;
    margin: 14px 0;
    border: 1px solid var(--border);
  }
  .ProseMirror p.is-editor-empty:first-child::before {
    content: attr(data-placeholder);
    color: var(--muted);
    float: left;
    height: 0;
    pointer-events: none;
  }
  /* Curseurs de collaboration temps réel (Hocuspocus/Yjs) */
  .collaboration-carets__caret {
    border-left: 2px solid;
    border-right: 1px solid transparent;
    margin-left: -1px;
    margin-right: -1px;
    pointer-events: none;
    position: relative;
    word-break: normal;
  }
  .collaboration-carets__label {
    border-radius: 4px 4px 4px 0;
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    padding: 2px 5px;
    position: absolute;
    top: -1.45em;
    left: -1px;
    white-space: nowrap;
    user-select: none;
  }
</style>
</head>
<body>
  <div id="editor"></div>
  <script>${js}</script>
</body>
</html>`;

const ts = `// Fichier généré par apps/mobile/scripts/build-editor-bundle.mjs — ne pas éditer à la main.
export const RICH_EDITOR_HTML = ${JSON.stringify(html)};
`;

writeFileSync(outFile, ts, 'utf8');
console.log(
  `[build-editor-bundle] OK → ${path.relative(repoRoot, outFile)} (${Math.round(html.length / 1024)} Ko)`
);
