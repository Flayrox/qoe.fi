// ═══════════════════════════════════════════════════════════════════
// 🕐 NativeTimestamp — horodatage compact unifié + bascule absolue au tap
// ═══════════════════════════════════════════════════════════════════
// Remplace `apps/mobile/src/components/thought/time-elapsed.tsx` :
// - Basé sur `NativeText variant="caption" tone="secondary"`.
// - Format compact localisé : `< 1m` → `à l’inst.` / `now`, `< 1h` → `2m`,
//   `< 24h` → `4h`, `< 7j` → `3j` / `3d`, même année → `12 avr.`,
//   autre année → `12 avr. 2025`.
// - Séparateur optionnel `dot` (`· `), bascule absolue au tap, tick 60s.
// ═══════════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react';
import { Pressable, type StyleProp, type TextStyle } from 'react-native';

import { formatDate } from '@qoe/formatters';

import { NativeText } from './Text';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function toValidDate(input: string | Date): Date | null {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date;
}

function defaultFormatRelative(input: string | Date, now: number, locale: string): string {
  const date = toValidDate(input);
  if (!date) return typeof input === 'string' ? input : '';

  const diff = now - date.getTime();
  const isFr = locale.toLowerCase().startsWith('fr');

  if (diff < MINUTE) return isFr ? 'à l’inst.' : 'now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}${isFr ? 'j' : 'd'}`;

  const currentYear = new Date(now).getFullYear();
  if (date.getFullYear() === currentYear) {
    return formatDate(date, { day: 'numeric', month: 'short' }, locale);
  }
  return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }, locale);
}

function defaultFormatAbsolute(input: string | Date, locale: string): string {
  return formatDate(
    input,
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    },
    locale
  );
}

export interface NativeTimestampProps {
  timestamp: string | Date;
  /** Préfixe le séparateur typographique `· ` devant la date. */
  dot?: boolean;
  /** Locale BCP-47 (ex. `'fr'`, `'en'`). */
  locale?: string;
  /** Autorise la bascule vers la date absolue au tap (défaut : true). */
  interactive?: boolean;
  /** Intervalle de rafraîchissement en ms (défaut : 60 000 ; 0 désactive). */
  refreshIntervalMs?: number;
  /** Horodatage de référence fixe (utile pour tests déterministes). */
  now?: number;
  /** Formateur relatif personnalisé (ex. `timeAgoCompact` de `@qoe/formatters`). */
  formatRelative?: (value: string | Date, now: number, locale: string) => string;
  /** Formateur absolu personnalisé (ex. `niceDate` de `@qoe/formatters`). */
  formatAbsolute?: (value: string | Date, locale: string) => string;
  onPress?: () => void;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

export function NativeTimestamp({
  timestamp,
  dot = false,
  locale = 'fr',
  interactive = true,
  refreshIntervalMs = 60_000,
  now: fixedNow,
  formatRelative,
  formatAbsolute,
  onPress,
  style,
  testID,
}: NativeTimestampProps) {
  const [showAbsolute, setShowAbsolute] = useState(false);
  const [tickNow, setTickNow] = useState(() => fixedNow ?? Date.now());

  useEffect(() => {
    if (fixedNow !== undefined || refreshIntervalMs <= 0) return;
    const interval = setInterval(() => setTickNow(Date.now()), refreshIntervalMs);
    return () => clearInterval(interval);
  }, [fixedNow, refreshIntervalMs]);

  const effectiveNow = fixedNow ?? tickNow;
  const absoluteLabel = (formatAbsolute ?? defaultFormatAbsolute)(timestamp, locale);
  const relativeLabel = (formatRelative ?? defaultFormatRelative)(timestamp, effectiveNow, locale);
  const text = `${dot ? '\u00A0·\u00A0' : ''}${showAbsolute ? absoluteLabel : relativeLabel}`;

  const textNode = (
    <NativeText
      variant="caption"
      tone="secondary"
      numberOfLines={1}
      style={style}
      testID={!interactive ? testID : undefined}
    >
      {text}
    </NativeText>
  );

  if (!interactive) return textNode;

  return (
    <Pressable
      onPress={() => {
        setShowAbsolute((prev) => !prev);
        onPress?.();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={absoluteLabel}
      testID={testID}
      style={({ pressed }) => (pressed ? { opacity: 0.65 } : null)}
    >
      {textNode}
    </Pressable>
  );
}
