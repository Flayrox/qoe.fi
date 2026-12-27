import { Stack } from 'expo-router';

import { useNativeTheme } from '@/components/ui';

// La facette Créateur vit dans la même application que la lecture :
// un simple Stack sans second `AppDrawer` ni second `ScrollProvider`.
// Les 4 onglets racines basculent instantanément (`animation: 'none'`)
// pour se comporter comme de vrais onglets, jamais comme des pages empilées.
export default function StudioLayout() {
  const { palette } = useNativeTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.background },
      }}
    >
      <Stack.Screen name="index" options={{ animation: 'none' }} />
      <Stack.Screen name="articles/index" options={{ animation: 'none' }} />
      <Stack.Screen name="analytics/index" options={{ animation: 'none' }} />
      <Stack.Screen name="audience" options={{ animation: 'none' }} />
    </Stack>
  );
}
