import { describe, expect, it } from 'vitest';

import { countEditorWords, looksLikeHtml, markdownToHtml, safeEditorUrl } from './editor-format';

describe('editor-format', () => {
  it('détecte le HTML TipTap sans confondre du texte brut', () => {
    expect(looksLikeHtml('<p>Bonjour <strong>monde</strong></p>')).toBe(true);
    expect(looksLikeHtml('<h2>Titre</h2>')).toBe(true);
    expect(looksLikeHtml('Texte en **gras** sans balise')).toBe(false);
    expect(looksLikeHtml('3 < 5 et 7 > 2')).toBe(false);
  });

  it('filtre les URLs dangereuses et complète les domaines nus en https', () => {
    expect(safeEditorUrl('javascript:alert(1)')).toBeNull();
    expect(safeEditorUrl('data:text/html,<script>')).toBeNull();
    expect(safeEditorUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeEditorUrl('https://qoe.fi/article')).toBe('https://qoe.fi/article');
    expect(safeEditorUrl('mailto:test@example.com')).toBe('mailto:test@example.com');
    expect(safeEditorUrl('qoe.fi/guide')).toBe('https://qoe.fi/guide');
    expect(safeEditorUrl('   ')).toBeNull();
  });

  it('convertit le Markdown courant en HTML propre sans balises brutes', () => {
    const html = markdownToHtml(
      '## Chapitre\n\nTexte en **gras** et *italique* avec `code`.\n\n> Citation\n\n- Un\n- Deux'
    );
    expect(html).toContain('<h2>Chapitre</h2>');
    expect(html).toContain('<strong>gras</strong>');
    expect(html).toContain('<em>italique</em>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<blockquote><p>Citation</p></blockquote>');
    expect(html).toContain('<ul><li><p>Un</p></li><li><p>Deux</p></li></ul>');
  });

  it('échappe le HTML brut dans du texte Markdown et bloque les liens javascript:', () => {
    const html = markdownToHtml('Texte <script>x</script> et [piège](javascript:alert(1))');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('piège');
  });

  it('laisse passer un HTML déjà formaté et compte les mots proprement', () => {
    const existing = '<p>Déjà <strong>prêt</strong></p>';
    expect(markdownToHtml(existing)).toBe(existing);
    expect(countEditorWords('')).toBe(0);
    expect(countEditorWords('  Un   deux\ntrois  ')).toBe(3);
  });
});
