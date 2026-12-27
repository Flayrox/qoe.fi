// =====================================================================
// 🔤 editor-format.ts — Conversion HTML/Markdown & sûreté des URLs
// =====================================================================
// Source unique partagée entre le bundle WebView TipTap (`editor-entry.ts`),
// l'aperçu natif (`article-markdown-preview.tsx`) et l'écran éditeur.
// =====================================================================

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Autorise uniquement http(s)/mailto ou des domaines nus (préfixés https://). */
export function safeEditorUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export function looksLikeHtml(value: string): boolean {
  return /<\s*(p|h[1-6]|ul|ol|li|blockquote|strong|em|img|a|pre|code|br)\b/i.test(value);
}

function formatInlineMarkdown(line: string): string {
  let out = escapeHtml(line);
  // Images ![alt](url)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt: string, url: string) => {
    const safe = safeEditorUrl(url);
    return safe ? `<img src="${escapeHtml(safe)}" alt="${alt}" />` : alt;
  });
  // Liens [label](url)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => {
    const safe = safeEditorUrl(url);
    return safe
      ? `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`
      : label;
  });
  // Code inline
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  // Gras / italique
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?;:]|$)/g, '$1<em>$2</em>');
  out = out.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?;:]|$)/g, '$1<em>$2</em>');
  return out;
}

export function markdownToHtml(raw: string): string {
  const input = (raw ?? '').trim();
  if (!input) return '';
  if (looksLikeHtml(input)) return input;

  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inList = false;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    html.push(`<p>${paragraph.map(formatInlineMarkdown).join('<br />')}</p>`);
    paragraph = [];
  };
  const closeList = () => {
    if (!inList) return;
    html.push('</ul>');
    inList = false;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      closeList();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      closeList();
      const level = Math.min(Math.max(heading[1].length, 2), 4);
      html.push(`<h${level}>${formatInlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(trimmed);
    if (quote) {
      flushParagraph();
      closeList();
      html.push(`<blockquote><p>${formatInlineMarkdown(quote[1])}</p></blockquote>`);
      continue;
    }
    const listItem = /^[-*]\s+(.*)$/.exec(trimmed);
    if (listItem) {
      flushParagraph();
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li><p>${formatInlineMarkdown(listItem[1])}</p></li>`);
      continue;
    }
    const standaloneImg = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (standaloneImg) {
      flushParagraph();
      closeList();
      const safe = safeEditorUrl(standaloneImg[2]);
      if (safe) {
        html.push(`<img src="${escapeHtml(safe)}" alt="${escapeHtml(standaloneImg[1])}" />`);
      }
      continue;
    }
    closeList();
    paragraph.push(line);
  }
  flushParagraph();
  closeList();
  return html.join('');
}

export function countEditorWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}
