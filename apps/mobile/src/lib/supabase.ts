import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

// Supabase s'appuie sur l'API URL du navigateur, incomplète dans le
// runtime React Native — on installe le polyfill officiel.
import 'react-native-url-polyfill/auto';

import { assertSecureSupabaseUrl, env } from './env';
import { secureStorage } from './secure-storage';

// Sur SSR / web server build d'Expo Router, aucune session n'est persistée.
const isServer = typeof window === 'undefined' && Platform.OS === 'web';

// Client RN : contrairement à @qoe/supabase/client (browser, cookies via
// @supabase/ssr), ici la session est persistée dans SecureStore (natif) ou
// sessionStorage (web) — jamais AsyncStorage/localStorage en clair.
export const supabase = createClient(
  assertSecureSupabaseUrl(env.supabaseUrl),
  env.supabaseAnonKey,
  {
    auth: {
      storage: secureStorage,
      autoRefreshToken: !isServer,
      persistSession: !isServer,
      detectSessionInUrl: false,
    },
  }
);
