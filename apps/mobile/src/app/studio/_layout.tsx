import { Stack } from 'expo-router';

// La facette Créateur vit dans la même application que la lecture :
// un simple Stack sans second `AppDrawer`, sans second `ScrollProvider`,
// et sans surcouche d'accent indigo.
export default function StudioLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
      }}
    />
  );
}
