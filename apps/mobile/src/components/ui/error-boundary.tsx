// =====================================================================
// 🛡️ ErrorBoundary — Filet de sécurité React (100 % Lucide + @qoe/ui/native)
// =====================================================================
// Capture les erreurs de rendu d'un sous-arbre et affiche un écran
// d'erreur avec bouton « Réessayer » au lieu de crasher l'app.
// =====================================================================

import { RotateCcw, TriangleAlert } from 'lucide-react-native';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { NATIVE_SPACING, NativeButton, NativeText, useNativeTheme } from '@qoe/ui/native';

import { t } from '@/lib/i18n';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode; onRetry?: () => void }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Log centralisé à brancher (Sentry…) — console pour le moment.
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <ErrorScreen
          message={this.state.error.message}
          onRetry={() => {
            this.setState({ error: null });
            this.props.onRetry?.();
          }}
        />
      );
    }
    return this.props.children;
  }
}

export function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { palette } = useNativeTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: palette.background }]}>
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: palette.primarySoft, borderColor: palette.border },
        ]}
      >
        <TriangleAlert size={32} color={palette.destructive} strokeWidth={1.9} />
      </View>
      <NativeText variant="heading" align="center">
        {t('error.title', 'Oups !')}
      </NativeText>
      <NativeText variant="footnote" tone="secondary" align="center" style={styles.message}>
        {message || t('error.generic', 'Une erreur inattendue est survenue.')}
      </NativeText>
      <NativeButton
        label={t('error.retry', 'Réessayer')}
        icon={<RotateCcw size={16} color={palette.onPrimary} strokeWidth={2} />}
        onPress={onRetry}
        variant="primary"
        size="md"
        style={styles.btn}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: NATIVE_SPACING.sm,
    padding: NATIVE_SPACING.xl,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: NATIVE_SPACING.xs,
  },
  message: {
    maxWidth: 320,
  },
  btn: {
    marginTop: NATIVE_SPACING.sm,
  },
});
