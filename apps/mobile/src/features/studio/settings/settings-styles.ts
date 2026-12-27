import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
  formCard: {
    gap: Spacing.sm,
  },
  subheading: {
    marginTop: Spacing.sm,
  },
  itemBlock: {
    gap: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  swatchPreview: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
  },
});
