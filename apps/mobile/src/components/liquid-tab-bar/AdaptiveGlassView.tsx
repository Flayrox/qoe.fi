import { NativeGlassView, type NativeGlassViewProps } from '@qoe/ui/native';

export type AdaptiveColorScheme = 'auto' | 'light' | 'dark';
export type AdaptiveGlassViewProps = NativeGlassViewProps;

/**
 * Ré-export de compatibilité vers `NativeGlassView` (`@qoe/ui/native`),
 * conservé tant que `glass-composer.tsx` l'importe avant sa refonte Vague 2.
 */
export const AdaptiveGlassView = NativeGlassView;
