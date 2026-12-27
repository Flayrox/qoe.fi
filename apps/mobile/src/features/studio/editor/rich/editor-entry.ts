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
import { Editor, Node, mergeAttributes } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import { Image } from '@tiptap/extension-image';
import { Placeholder } from '@tiptap/extensions';
import { StarterKit } from '@tiptap/starter-kit';
import * as Y from 'yjs';

import { countEditorWords, markdownToHtml, safeEditorUrl } from './editor-format';

// Parité exacte avec apps/studio/src/features/editor/extensions/PaywallDivider.ts
const PaywallDivider = Node.create({
  name: 'paywallDivider',
  group: 'block',
  selectable: true,
  atom: true,
  parseHTML() {
    return [{ tag: 'div[data-type="paywall-divider"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ class: 'paywall-divider' }, HTMLAttributes, {
        'data-type': 'paywall-divider',
      }),
    ];
  },
});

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
  h3: boolean;
  quote: boolean;
  list: boolean;
  orderedList: boolean;
  codeBlock: boolean;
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
    h3: instance.isActive('heading', { level: 3 }),
    quote: instance.isActive('blockquote'),
    list: instance.isActive('bulletList'),
    orderedList: instance.isActive('orderedList'),
    codeBlock: instance.isActive('codeBlock'),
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
      wordCount: countEditorWords(text),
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
          isAllowedUri: (url) => safeEditorUrl(url) !== null,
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
      PaywallDivider,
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
    case 'h3':
      chain.toggleHeading({ level: 3 }).run();
      break;
    case 'quote':
      chain.toggleBlockquote().run();
      break;
    case 'list':
      chain.toggleBulletList().run();
      break;
    case 'orderedList':
      chain.toggleOrderedList().run();
      break;
    case 'codeBlock':
      chain.toggleCodeBlock().run();
      break;
    case 'paywall':
      chain.insertContent({ type: 'paywallDivider' }).run();
      break;
    case 'link': {
      const rawUrl = typeof payload?.url === 'string' ? payload.url : '';
      if (!rawUrl.trim()) {
        chain.extendMarkRange('link').unsetLink().run();
        break;
      }
      const safe = safeEditorUrl(rawUrl);
      if (safe) {
        chain.extendMarkRange('link').setLink({ href: safe }).run();
      }
      break;
    }
    case 'image': {
      const rawUrl = typeof payload?.url === 'string' ? payload.url : '';
      const alt = typeof payload?.alt === 'string' ? payload.alt : '';
      const safe = safeEditorUrl(rawUrl);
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
