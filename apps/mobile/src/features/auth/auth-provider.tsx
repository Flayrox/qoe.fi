import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { Platform } from 'react-native';

import {
  clearAllStoredAccounts,
  getSavedAccounts,
  removeStoredAccount,
  saveAccount,
  type StoredAccount,
} from '@/features/auth/accounts-manager';
import { EVENTS } from '@qoe/analytics/events';
import { apiClient, getApiBaseUrl } from '@/lib/api';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { queryClient } from '@/lib/query-client';
import { setAccessToken } from '@/lib/session';
import { supabase } from '@/lib/supabase';

interface AuthResult {
  error: string | null;
  /** true quand l'inscription nécessite une confirmation par email. */
  needsConfirmation?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  isLoading: boolean;
  savedAccounts: StoredAccount[];
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signInSecondary: (email: string, password: string) => Promise<AuthResult>;
  signInWithMagicLink: (email: string) => Promise<AuthResult>;
  signInWithOAuth: (provider: 'google' | 'apple') => Promise<AuthResult>;
  signUp: (email: string, password: string, fullName?: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
  switchAccount: (userId: string) => Promise<boolean>;
  removeAccount: (userId: string) => Promise<void>;
  updateCurrentAccountMeta: (metadata: {
    name?: string;
    username?: string;
    avatarUrl?: string | null;
    isCertified?: boolean;
  }) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Adresse de retour : origine web en web, deep link `qoe://` en natif. */
function getAuthRedirectUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.origin;
  }
  return Linking.createURL('/');
}

/** Traduit les erreurs Supabase en messages français compréhensibles. */
function mapAuthError(message: string | undefined, provider?: 'google' | 'apple'): string {
  const lower = (message ?? '').toLowerCase();
  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('not enabled')
  ) {
    const name =
      provider === 'apple' ? 'Apple' : provider === 'google' ? 'Google' : 'Ce fournisseur';
    return `${name} n’est pas disponible pour le moment. Utilisez un autre moyen de connexion.`;
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('fetch')) {
    return 'Connexion impossible : vérifiez votre réseau puis réessayez.';
  }
  return message?.trim() || 'Une erreur est survenue. Réessayez.';
}

function parseSessionParams(url: string): {
  accessToken?: string;
  refreshToken?: string;
  code?: string;
} {
  const params = new URLSearchParams();
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');
  if (queryIndex >= 0) {
    const queryEnd = hashIndex > queryIndex ? hashIndex : url.length;
    const query = url.slice(queryIndex + 1, queryEnd);
    new URLSearchParams(query).forEach((value, key) => params.set(key, value));
  }
  if (hashIndex >= 0) {
    new URLSearchParams(url.slice(hashIndex + 1)).forEach((value, key) => params.set(key, value));
  }
  return {
    accessToken: params.get('access_token') ?? undefined,
    refreshToken: params.get('refresh_token') ?? undefined,
    code: params.get('code') ?? undefined,
  };
}

function urlHasAuthParams(url: string): boolean {
  const { accessToken, refreshToken, code } = parseSessionParams(url);
  return Boolean((accessToken && refreshToken) || code);
}

async function completeSessionFromUrl(url: string): Promise<string | null> {
  const { accessToken, refreshToken, code } = parseSessionParams(url);
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    return error ? mapAuthError(error.message) : null;
  }
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error ? mapAuthError(error.message) : null;
  }
  return 'Lien de connexion invalide ou expiré.';
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [savedAccounts, setSavedAccounts] = useState<StoredAccount[]>([]);

  // Charger les comptes sauvegardés au démarrage
  useEffect(() => {
    getSavedAccounts().then((accs) => {
      setSavedAccounts(accs);
    });
  }, []);

  useEffect(() => {
    let active = true;

    // Retour de magic link / OAuth : les jetons arrivent dans le fragment ou la
    // query (implicit) ou via un code PKCE. `detectSessionInUrl` est désactivé
    // sur ce client (stockage sécurisé), donc on complète la session nous-mêmes.
    const handleIncomingUrl = (url: string | null) => {
      if (!url || !urlHasAuthParams(url)) return;
      void completeSessionFromUrl(url).then((urlError) => {
        if (!active) return;
        if (urlError) console.warn('[auth] lien de connexion:', urlError);
      });
    };

    let urlSubscription: { remove: () => void } | undefined;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const href = window.location.href;
      if (urlHasAuthParams(href)) {
        void completeSessionFromUrl(href).finally(() => {
          window.history.replaceState(null, '', window.location.pathname);
        });
      }
    } else {
      void Linking.getInitialURL().then(handleIncomingUrl);
      urlSubscription = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAccessToken(data.session?.access_token ?? null);
      if (data.session) {
        saveAccount(data.session).then((updated) => {
          if (active) setSavedAccounts(updated);
        });
      }
      setIsLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAccessToken(nextSession?.access_token ?? null);
      if (nextSession) {
        // Synchroniser le user avec la base PostgreSQL de l'API Go
        void apiClient.syncUser();
        saveAccount(nextSession).then((updated) => {
          setSavedAccounts(updated);
        });
      }
      setIsLoading(false);
    });

    return () => {
      active = false;
      urlSubscription?.remove();
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (data.session) {
      const updated = await saveAccount(data.session);
      setSavedAccounts(updated);
      queryClient.clear();
      trackAnalyticsEvent(EVENTS.LOGIN_COMPLETED, { method: 'email' });
    }
    return { error: error?.message ?? null };
  }, []);

  // Connexion à un compte secondaire sans casser la session en cas d'échec
  const signInSecondary = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { error: error.message };
      }
      if (data.session) {
        const updated = await saveAccount(data.session);
        setSavedAccounts(updated);
        setSession(data.session);
        setAccessToken(data.session.access_token);
        queryClient.clear();
        trackAnalyticsEvent(EVENTS.LOGIN_COMPLETED, { method: 'email' });
      }
      return { error: null };
    },
    []
  );

  const signInWithMagicLink = useCallback(async (email: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: getAuthRedirectUrl() },
      });
      if (error) return { error: mapAuthError(error.message) };
      return { error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : undefined;
      return { error: mapAuthError(message) };
    }
  }, []);

  const signInWithOAuth = useCallback(async (provider: 'google' | 'apple'): Promise<AuthResult> => {
    const redirectTo = getAuthRedirectUrl();
    try {
      if (Platform.OS === 'web') {
        // Le navigateur est redirigé vers le fournisseur puis revient sur
        // l'origine : au retour, l'effet de démarrage complète la session.
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: { redirectTo },
        });
        if (error) return { error: mapAuthError(error.message, provider) };
        return { error: null };
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error) return { error: mapAuthError(error.message, provider) };
      if (!data?.url) {
        return { error: 'Connexion indisponible pour le moment. Réessayez plus tard.' };
      }
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success' || !result.url) {
        return { error: 'Connexion annulée.' };
      }
      const sessionError = await completeSessionFromUrl(result.url);
      if (sessionError) return { error: sessionError };
      trackAnalyticsEvent(EVENTS.LOGIN_COMPLETED, { method: 'oauth' });
      return { error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : undefined;
      return { error: mapAuthError(message, provider) };
    }
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName?: string): Promise<AuthResult> => {
      // 🚪 Inscriptions ouvertes ou email invité ? Pré-contrôle AVANT
      // supabase.auth.signUp (anti compte Auth orphelin). Le serveur
      // re-vérifie au sync ; API injoignable → on laisse passer.
      try {
        const res = await fetch(
          `${getApiBaseUrl()}/v1/auth/registration-status?email=${encodeURIComponent(email.trim())}`
        );
        if (res.ok) {
          const status = (await res.json()) as { open?: boolean; allowed?: boolean };
          if (!status.open && !status.allowed) {
            return {
              error: 'Inscriptions sur invitation : cet email n’est pas invité.',
            };
          }
        }
      } catch {
        // Réseau indisponible : le sync tranchera.
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: fullName ? { full_name: fullName } : undefined },
      });
      if (data.session) {
        const updated = await saveAccount(data.session, { name: fullName });
        setSavedAccounts(updated);
        queryClient.clear();
      }
      if (!error) {
        trackAnalyticsEvent(data.session ? EVENTS.SIGNUP_COMPLETED : EVENTS.SIGNUP_STARTED, {
          method: 'email',
        });
      }
      return {
        error: error?.message ?? null,
        needsConfirmation: !error && !data.session,
      };
    },
    []
  );

  const signOut = useCallback(async () => {
    const currentUserId = session?.user?.id;
    await supabase.auth.signOut();
    if (currentUserId) {
      const remaining = await removeStoredAccount(currentUserId);
      setSavedAccounts(remaining);
      // S'il reste un autre compte enregistré, basculer dessus
      if (remaining.length > 0) {
        const next = remaining[0];
        const { data } = await supabase.auth.setSession({
          access_token: next.accessToken,
          refresh_token: next.refreshToken,
        });
        if (data.session) {
          setSession(data.session);
          setAccessToken(data.session.access_token);
        }
      }
    }
    queryClient.clear();
  }, [session]);

  const signOutAll = useCallback(async () => {
    await supabase.auth.signOut();
    await clearAllStoredAccounts();
    setSavedAccounts([]);
    setSession(null);
    setAccessToken(null);
    queryClient.clear();
    trackAnalyticsEvent(EVENTS.LOGOUT, {});
  }, []);

  const switchAccount = useCallback(async (userId: string): Promise<boolean> => {
    const accounts = await getSavedAccounts();
    const target = accounts.find((a) => a.id === userId);
    if (!target) return false;

    try {
      const { data, error } = await supabase.auth.setSession({
        access_token: target.accessToken,
        refresh_token: target.refreshToken,
      });

      if (error || !data.session) {
        console.warn(
          'Could not restore session, might need re-login:',
          error?.message ?? 'unknown'
        );
        return false;
      }

      setSession(data.session);
      setAccessToken(data.session.access_token);
      const updated = await saveAccount(data.session);
      setSavedAccounts(updated);
      queryClient.clear();
      return true;
    } catch (err) {
      console.error('Error switching account:', err instanceof Error ? err.name : 'unknown');
      return false;
    }
  }, []);

  const removeAccount = useCallback(
    async (userId: string) => {
      const remaining = await removeStoredAccount(userId);
      setSavedAccounts(remaining);
      if (session?.user?.id === userId) {
        if (remaining.length > 0) {
          const next = remaining[0];
          const { data } = await supabase.auth.setSession({
            access_token: next.accessToken,
            refresh_token: next.refreshToken,
          });
          if (data.session) {
            setSession(data.session);
            setAccessToken(data.session.access_token);
          }
        } else {
          await supabase.auth.signOut();
          setSession(null);
          setAccessToken(null);
        }
      }
    },
    [session]
  );

  const updateCurrentAccountMeta = useCallback(
    (metadata: {
      name?: string;
      username?: string;
      avatarUrl?: string | null;
      isCertified?: boolean;
    }) => {
      if (!session) return;
      saveAccount(session, metadata).then((updated) => {
        setSavedAccounts(updated);
      });
    },
    [session]
  );

  const value = useMemo(
    () => ({
      session,
      isLoading,
      savedAccounts,
      signIn,
      signInSecondary,
      signInWithMagicLink,
      signInWithOAuth,
      signUp,
      signOut,
      signOutAll,
      switchAccount,
      removeAccount,
      updateCurrentAccountMeta,
    }),
    [
      session,
      isLoading,
      savedAccounts,
      signIn,
      signInSecondary,
      signInWithMagicLink,
      signInWithOAuth,
      signUp,
      signOut,
      signOutAll,
      switchAccount,
      removeAccount,
      updateCurrentAccountMeta,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
