// =====================================================================
// ✍️ editor-entry.ts — Runtime Tiptap v3 + Hocuspocus/Yjs pour WebView
// =====================================================================
// Compilé en un unique bundle JS/HTML auto-contenu par :
//   node apps/mobile/scripts/build-editor-bundle.mjs
//
// Compatibilité exacte avec le Studio web (apps/studio) :
//   - Collaboration.configure({ document: doc, field: 'default' })
//   - Room Hocuspocus : `article:{articleId}`
//   - Auth JWT Supabase rafraîchi fourni par l'app React Native
//   - Rendu WYSIWYG sans `**` visibles (avec conversion auto à l'ouverture
//     si le contenu existant en base est en Markdown).
// =====================================================================

import { HocuspocusProvider } from '@hocuspocus/provider';
import { Editor } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import { Image } from '@tiptap/extension-image';
import { Placeholder } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';
import * as Y from 'yjs';

type CollabStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

interface PeerInfo {
  name: string;
  color: string;
}

interface EditorPalette {
  bg: string;
  fg: string;
  muted: string;
  border: string;
  accent: string;
  quoteBg: string;
}

interface EditorInitPayload {
  content?: string;
  placeholder?: string;
  theme?: 'dark' | 'light';
  palette?: EditorPalette;
  editable?: boolean;
  collabUrl?: string;
  roomId?: string;
  token?: string;
  user?: PeerInfo | null;
}

interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  h2: boolean;
  quote: boolean;
  list: boolean;
  link: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

interface BridgeHost {
  postMessage: (message: string) => void;
}

declare global {
  interface Window {
    ReactNativeWebView?: BridgeHost;
    __QOE_EDITOR__?: {
      init: (payload: EditorInitPayload) => void;
      setTheme: (theme: 'dark' | 'light', palette?: EditorPalette) => void;
      setEditable: (editable: boolean) => void;
      setToken: (token: string) => void;
      setContent: (rawContent: string) => void;
      exec: (command: string, payload?: Record<string, unknown>) => void;
      focus: () => void;
    };
  }
}

let editor: Editor | null = null;
let ydoc: Y.Doc | null = null;
let provider: HocuspocusProvider | null = null;
let resizeObserver: ResizeObserver | null = null;
let currentToken = '';
let initialized = false;
let suppressNextChange = false;
let changeTimer: number | null = null;
let heightFrame: number | null = null;
let lastPostedHeight = 0;
let pendingInitialHtml = '';

function post(payload: Record<string, unknown>) {
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(payload));
  } catch {
    // Hors WebView RN (ex. aperçu navigateur local)
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

function formatInlineMarkdown(line: string): string {
  let out = escapeHtml(line);
  // Images ![alt](url)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt: string, url: string) => {
    const safe = safeUrl(url);
    return safe ? `<img src="${escapeHtml(safe)}" alt="${alt}" />` : alt;
  });
  // Liens [label](url)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => {
    const safe = safeUrl(url);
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

function looksLikeHtml(value: string): boolean {
  return /<\s*(p|h[1-6]|ul|ol|li|blockquote|strong|em|img|a|pre|code|br)\b/i.test(value);
}

function markdownToHtml(raw: string): string {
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
      const safe = safeUrl(standaloneImg[2]);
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

function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

function emitHeight() {
  if (heightFrame !== null) return;
  heightFrame = window.requestAnimationFrame(() => {
    heightFrame = null;
    const root = document.getElementById('editor');
    const measured = Math.max(320, Math.ceil((root?.scrollHeight ?? 320) + 48));
    if (Math.abs(measured - lastPostedHeight) < 2) return;
    lastPostedHeight = measured;
    post({ type: 'height', height: measured });
  });
}

function emitSelection(instance: Editor) {
  const activeFormats: ActiveFormats = {
    bold: instance.isActive('bold'),
    italic: instance.isActive('italic'),
    h2: instance.isActive('heading', { level: 2 }),
    quote: instance.isActive('blockquote'),
    list: instance.isActive('bulletList'),
    link: instance.isActive('link'),
    canUndo: instance.can().undo(),
    canRedo: instance.can().redo(),
  };
  post({ type: 'selection', activeFormats });
}

function emitChange(instance: Editor) {
  if (suppressNextChange) {
    suppressNextChange = false;
    return;
  }
  if (changeTimer !== null) window.clearTimeout(changeTimer);
  changeTimer = window.setTimeout(() => {
    changeTimer = null;
    const html = instance.getHTML();
    const text = instance.getText();
    post({
      type: 'change',
      html,
      text,
      wordCount: countWords(text),
    });
  }, 120);
}

function emitPeersAndStatus(
  status: CollabStatus,
  connected: boolean,
  synced: boolean,
  error: string | null = null
) {
  const peers: PeerInfo[] = [];
  const states = provider?.awareness?.getStates();
  const localClientId = provider?.awareness?.clientID;
  if (states) {
    states.forEach((state, clientId) => {
      if (clientId === localClientId) return;
      const u = (state as { user?: PeerInfo } | undefined)?.user;
      if (u && typeof u.name === 'string') {
        peers.push({ name: u.name, color: u.color || 'hsl(21, 90%, 48%)' });
      }
    });
  }
  post({
    type: 'collab',
    status,
    connected,
    synced,
    peerCount: peers.length,
    peers: peers.slice(0, 5),
    error,
  });
}

function teardown() {
  if (changeTimer !== null) {
    window.clearTimeout(changeTimer);
    changeTimer = null;
  }
  if (heightFrame !== null) {
    window.cancelAnimationFrame(heightFrame);
    heightFrame = null;
  }
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (editor) {
    editor.destroy();
    editor = null;
  }
  if (provider) {
    provider.destroy();
    provider = null;
  }
  if (ydoc) {
    ydoc.destroy();
    ydoc = null;
  }
}

function applyTheme(theme: 'dark' | 'light', palette?: EditorPalette) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (palette) {
    root.style.setProperty('--bg', palette.bg);
    root.style.setProperty('--fg', palette.fg);
    root.style.setProperty('--muted', palette.muted);
    root.style.setProperty('--border', palette.border);
    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--quote-bg', palette.quoteBg);
  }
}

function applyContent(rawContent: string) {
  if (!editor) return;
  const html = markdownToHtml(rawContent ?? '');
  suppressNextChange = true;
  editor.commands.setContent(html, { emitUpdate: false });
  emitSelection(editor);
  emitHeight();
}

function seedIfEmptyAfterSync(instance: Editor) {
  if (!pendingInitialHtml || !ydoc) return;
  const fragment = ydoc.getXmlFragment('default');
  if (fragment.length === 0 && instance.isEmpty) {
    suppressNextChange = true;
    instance.commands.setContent(pendingInitialHtml, { emitUpdate: false });
  }
  pendingInitialHtml = '';
}

function initEditor(payload: EditorInitPayload) {
  teardown();
  initialized = true;
  lastPostedHeight = 0;
  applyTheme(payload.theme ?? 'dark', payload.palette);
  currentToken = payload.token ?? '';

  const initialHtml = markdownToHtml(payload.content ?? '');
  const useCollab = Boolean(payload.collabUrl && payload.roomId && currentToken);
  pendingInitialHtml = useCollab ? initialHtml : '';

  let collabStatus: CollabStatus = useCollab ? 'connecting' : 'idle';
  let collabConnected = false;
  let collabSynced = false;

  if (useCollab) {
    ydoc = new Y.Doc();
    provider = new HocuspocusProvider({
      url: payload.collabUrl!,
      name: `article:${payload.roomId!}`,
      document: ydoc,
      token: () => currentToken,
      onStatus: ({ status }) => {
        if (status === 'connected') {
          collabConnected = true;
          collabStatus = 'connected';
        } else if (status === 'connecting') {
          collabConnected = false;
          collabStatus = 'connecting';
        } else {
          collabConnected = false;
          collabStatus = 'disconnected';
        }
        emitPeersAndStatus(collabStatus, collabConnected, collabSynced);
      },
      onSynced: ({ state }) => {
        collabSynced = Boolean(state);
        if (collabSynced && editor) {
          seedIfEmptyAfterSync(editor);
        }
        emitPeersAndStatus(collabStatus, collabConnected, collabSynced);
      },
      onAuthenticationFailed: () => {
        collabConnected = false;
        collabStatus = 'error';
        emitPeersAndStatus('error', false, false, 'Session expirée');
      },
      onAwarenessUpdate: () => {
        emitPeersAndStatus(collabStatus, collabConnected, collabSynced);
      },
    });
    if (payload.user) {
      provider.awareness?.setLocalStateField('user', payload.user);
    }
    emitPeersAndStatus('connecting', false, false);
  } else {
    emitPeersAndStatus('idle', false, false);
  }

  const root = document.getElementById('editor');
  if (!root) return;

  editor = new Editor({
    element: root,
    editable: payload.editable !== false,
    content: useCollab ? '' : initialHtml,
    extensions: [
      StarterKit.configure({
        undoRedo: useCollab ? false : undefined,
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          defaultProtocol: 'https',
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
          isAllowedUri: (url) => safeUrl(url) !== null,
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
      Placeholder.configure({
        placeholder: () => payload.placeholder || 'Commencez à écrire votre article…',
        emptyEditorClass: 'is-editor-empty',
      }),
      ...(ydoc
        ? [
            Collaboration.configure({ document: ydoc, field: 'default' }),
            ...(provider && payload.user
              ? [CollaborationCaret.configure({ provider, user: payload.user })]
              : []),
          ]
        : []),
    ],
    onUpdate: ({ editor: instance }) => {
      emitChange(instance);
      emitHeight();
    },
    onSelectionUpdate: ({ editor: instance }) => {
      emitSelection(instance);
    },
    onCreate: ({ editor: instance }) => {
      emitSelection(instance);
      emitHeight();
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => emitHeight());
        resizeObserver.observe(root);
      }
      post({ type: 'ready' });
    },
  });
}

function execCommand(command: string, payload?: Record<string, unknown>) {
  if (!editor) return;
  const chain = editor.chain().focus();
  switch (command) {
    case 'bold':
      chain.toggleBold().run();
      break;
    case 'italic':
      chain.toggleItalic().run();
      break;
    case 'h2':
      chain.toggleHeading({ level: 2 }).run();
      break;
    case 'quote':
      chain.toggleBlockquote().run();
      break;
    case 'list':
      chain.toggleBulletList().run();
      break;
    case 'link': {
      const rawUrl = typeof payload?.url === 'string' ? payload.url : '';
      if (!rawUrl.trim()) {
        chain.extendMarkRange('link').unsetLink().run();
        break;
      }
      const safe = safeUrl(rawUrl);
      if (safe) {
        chain.extendMarkRange('link').setLink({ href: safe }).run();
      }
      break;
    }
    case 'image': {
      const rawUrl = typeof payload?.url === 'string' ? payload.url : '';
      const alt = typeof payload?.alt === 'string' ? payload.alt : '';
      const safe = safeUrl(rawUrl);
      if (safe) {
        chain.setImage({ src: safe, alt }).run();
      }
      break;
    }
    case 'undo':
      chain.undo().run();
      break;
    case 'redo':
      chain.redo().run();
      break;
    default:
      break;
  }
  emitSelection(editor);
}

window.__QOE_EDITOR__ = {
  init: initEditor,
  setTheme: applyTheme,
  setEditable: (editable: boolean) => {
    editor?.setEditable(editable);
  },
  setToken: (token: string) => {
    currentToken = token;
    if (provider && !provider.isSynced) {
      provider.connect();
    }
  },
  setContent: applyContent,
  exec: execCommand,
  focus: () => {
    editor?.commands.focus();
  },
};

if (!initialized) {
  post({ type: 'boot' });
}
