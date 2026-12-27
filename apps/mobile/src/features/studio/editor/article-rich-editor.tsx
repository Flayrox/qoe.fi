// =====================================================================
// ✨ article-rich-editor.tsx — Éditeur riche Tiptap + Yjs temps réel
// =====================================================================
// Embarque le bundle auto-contenu `RICH_EDITOR_HTML` (zéro réseau externe,
// compatible hors-ligne) dans `react-native-webview`.
// - Zéro `**` visibles : vrai rendu WYSIWYG identique au Studio web.
// - Co-édition temps réel via Hocuspocus / Yjs (`article:{id}`, fragment
//   `default`) dès que `collabUrl`, `articleId` et un JWT Supabase frais
//   sont fournis.
// =====================================================================

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentType,
  type RefAttributes,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import { useNativeTheme } from '@/components/ui';

import { RICH_EDITOR_HTML } from './rich/editor-bundle.generated';

interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

// Contourne `class WebView<P = undefined>` de react-native-webview@14 sous TS 6 / React 19
// où `WebViewProps & undefined` se réduit à `never`.
const RichWebView = WebView as unknown as ComponentType<
  WebViewProps & RefAttributes<WebViewHandle>
>;

export type RichCollabStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

export interface RichCollabPeer {
  name: string;
  color: string;
}

export interface RichCollabState {
  status: RichCollabStatus;
  connected: boolean;
  synced: boolean;
  peerCount: number;
  peers: RichCollabPeer[];
  error: string | null;
}

export interface RichActiveFormats {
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

export interface ArticleRichEditorHandle {
  exec: (command: string, payload?: Record<string, unknown>) => void;
  setToken: (token: string) => void;
  setContent: (content: string) => void;
  focus: () => void;
}

export interface ArticleRichEditorProps {
  initialContent: string;
  placeholder: string;
  editable: boolean;
  collabUrl?: string;
  roomId?: string;
  token?: string;
  user?: RichCollabPeer | null;
  onChange: (payload: { html: string; text: string; wordCount: number }) => void;
  onSelectionChange?: (formats: RichActiveFormats) => void;
  onCollabStateChange?: (state: RichCollabState) => void;
}

export const ArticleRichEditor = forwardRef<ArticleRichEditorHandle, ArticleRichEditorProps>(
  function ArticleRichEditor(
    {
      initialContent,
      placeholder,
      editable,
      collabUrl,
      roomId,
      token,
      user,
      onChange,
      onSelectionChange,
      onCollabStateChange,
    },
    ref
  ) {
    const { palette, scheme } = useNativeTheme();
    const webViewRef = useRef<WebViewHandle | null>(null);
    const bootedRef = useRef(false);
    const initialContentRef = useRef(initialContent);
    const [editorHeight, setEditorHeight] = useState(380);
    const theme = scheme === 'dark' ? 'dark' : 'light';

    const injectCall = useCallback((fn: string, ...args: unknown[]) => {
      const serialized = args.map((arg) => JSON.stringify(arg)).join(',');
      webViewRef.current?.injectJavaScript(`window.__QOE_EDITOR__?.${fn}(${serialized});true;`);
    }, []);

    const sendInit = useCallback(() => {
      injectCall('init', {
        content: initialContentRef.current,
        placeholder,
        theme,
        palette: {
          bg: palette.background,
          fg: palette.text,
          muted: palette.textSecondary,
          border: palette.border,
          accent: palette.primary,
          quoteBg: palette.surfaceElevated,
        },
        editable,
        collabUrl: collabUrl || undefined,
        roomId: roomId || undefined,
        token: token || undefined,
        user: user ?? null,
      });
    }, [
      injectCall,
      placeholder,
      theme,
      palette.background,
      palette.text,
      palette.textSecondary,
      palette.border,
      palette.primary,
      palette.surfaceElevated,
      editable,
      collabUrl,
      roomId,
      token,
      user,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        exec: (command, payload) => {
          injectCall('exec', command, payload ?? {});
        },
        setToken: (nextToken) => {
          injectCall('setToken', nextToken);
        },
        setContent: (nextContent) => {
          initialContentRef.current = nextContent;
          injectCall('setContent', nextContent);
        },
        focus: () => {
          injectCall('focus');
        },
      }),
      [injectCall]
    );

    useEffect(() => {
      if (!bootedRef.current) return;
      injectCall('setTheme', theme, {
        bg: palette.background,
        fg: palette.text,
        muted: palette.textSecondary,
        border: palette.border,
        accent: palette.primary,
        quoteBg: palette.surfaceElevated,
      });
    }, [
      injectCall,
      theme,
      palette.background,
      palette.text,
      palette.textSecondary,
      palette.border,
      palette.primary,
      palette.surfaceElevated,
    ]);

    useEffect(() => {
      if (!bootedRef.current) return;
      injectCall('setEditable', editable);
    }, [injectCall, editable]);

    useEffect(() => {
      if (!bootedRef.current || !token) return;
      injectCall('setToken', token);
    }, [injectCall, token]);

    // Réinitialise uniquement quand l'article ou la session collab change d'identité.
    const sessionKey = `${roomId ?? 'new'}|${collabUrl ?? ''}|${Boolean(token)}`;
    const lastSessionKeyRef = useRef(sessionKey);
    useEffect(() => {
      if (!bootedRef.current || lastSessionKeyRef.current === sessionKey) return;
      lastSessionKeyRef.current = sessionKey;
      initialContentRef.current = initialContent;
      sendInit();
    }, [sessionKey, initialContent, sendInit]);

    const handleMessage = (event: WebViewMessageEvent) => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(event.nativeEvent.data) as Record<string, unknown>;
      } catch {
        return;
      }
      switch (parsed.type) {
        case 'boot':
          bootedRef.current = true;
          lastSessionKeyRef.current = sessionKey;
          sendInit();
          break;
        case 'change':
          if (typeof parsed.html === 'string') {
            onChange({
              html: parsed.html,
              text: typeof parsed.text === 'string' ? parsed.text : '',
              wordCount: typeof parsed.wordCount === 'number' ? parsed.wordCount : 0,
            });
          }
          break;
        case 'selection':
          if (parsed.activeFormats && typeof parsed.activeFormats === 'object') {
            onSelectionChange?.(parsed.activeFormats as RichActiveFormats);
          }
          break;
        case 'height':
          if (typeof parsed.height === 'number' && Number.isFinite(parsed.height)) {
            setEditorHeight(Math.max(320, Math.min(20_000, Math.ceil(parsed.height))));
          }
          break;
        case 'collab':
          onCollabStateChange?.({
            status: (parsed.status as RichCollabStatus) ?? 'idle',
            connected: Boolean(parsed.connected),
            synced: Boolean(parsed.synced),
            peerCount: typeof parsed.peerCount === 'number' ? parsed.peerCount : 0,
            peers: Array.isArray(parsed.peers) ? (parsed.peers as RichCollabPeer[]) : [],
            error: typeof parsed.error === 'string' ? parsed.error : null,
          });
          break;
        default:
          break;
      }
    };

    return (
      <View
        style={[styles.container, { height: editorHeight, backgroundColor: palette.background }]}
      >
        <RichWebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: RICH_EDITOR_HTML, baseUrl: 'https://editor.qoe.local' }}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          hideKeyboardAccessoryView
          keyboardDisplayRequiresUserAction={false}
          automaticallyAdjustContentInsets={false}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          bounces={false}
          style={[styles.webview, { backgroundColor: palette.background }]}
          containerStyle={[styles.webview, { backgroundColor: palette.background }]}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 380,
  },
  webview: {
    flex: 1,
  },
});
