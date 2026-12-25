import { Stack } from 'expo-router';

import { AppDrawer } from '@/components/drawer/app-drawer';
import { ScrollProvider } from '@/components/scroll/scroll-context';

// Le studio utilise la MÊME coquille que la lecture : même `AppDrawer`,
// même geste, même animation. Seul le contenu de la sidebar change selon
// le mode (lecture ou studio), piloté par `Sidebar`.
export default function StudioLayout() {
  return (
    <ScrollProvider>
      <AppDrawer>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: 'transparent' },
          }}
        />
      </AppDrawer>
    </ScrollProvider>
  );
}
