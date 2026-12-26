import AppTabs from '@/components/app-tabs';

// Le shell persistant (`ScrollProvider`, `TabChromeProvider`, `AppDrawer`,
// `PersistentLiquidTabBar`) vit désormais dans `app/_layout.tsx` afin que la
// même tab bar reste montée sur `(tabs)` et sur les profils tiers `/user/*`.
export default function TabsLayout() {
  return <AppTabs />;
}
