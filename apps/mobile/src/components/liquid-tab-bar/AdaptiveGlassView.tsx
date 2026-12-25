import React from 'react';
import { NativeGlassView, type NativeGlassViewProps } from '@qoe/ui/native';
import { useColorScheme } from '@/hooks/use-color-scheme';

export type AdaptiveColorScheme = 'auto' | 'light' | 'dark';
export type AdaptiveGlassViewProps = NativeGlassViewProps;

/**
 * Adaptateur mobile historique : branche le schéma efectif de l'app
 * (`useColorScheme` piloté par la préférence utilisateur) sur le verre
 * partagé `NativeGlassView` de `@qoe/ui/native`.
 */
export const AdaptiveGlassView: React.FC<AdaptiveGlassViewProps> = ({
  colorScheme = 'auto',
  ...props
}) => {
  const scheme = useColorScheme();
  const resolved = colorScheme === 'auto' ? (scheme === 'dark' ? 'dark' : 'light') : colorScheme;
  return <NativeGlassView {...props} colorScheme={resolved} />;
};
