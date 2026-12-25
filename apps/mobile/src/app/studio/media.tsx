// Alias historique /studio/media → /studio/assets (compatibilité deep links).

import { Redirect } from 'expo-router';

export default function StudioMediaRedirectRoute() {
  return <Redirect href="/studio/assets" />;
}
