'use client';

// =====================================================================
// 🕒 RelativeTime — « 12m », « 3h », « 2j » avec une vraie balise time
// =====================================================================
// 📖 Le format relatif était recopié dans chaque surface et rendu dans un
//    simple `<span>` : aucun lecteur machine ne pouvait lire la date, et
//    deux écrans pouvaient afficher deux âges différents pour la même
//    donnée. Le seuil et les libellés vivent désormais ici.
// =====================================================================

import React from 'react';
import { t } from '@lingui/core/macro';

export interface RelativeTimeProps {
  date: string | Date | number;
  className?: string;
}

export function RelativeTime({ date, className }: RelativeTimeProps) {
  const value = new Date(date);
  const invalid = Number.isNaN(value.getTime());
  const minutes = invalid ? 0 : Math.floor((Date.now() - value.getTime()) / 60000);

  let label = t`à l'instant`;
  if (!invalid && minutes >= 60 * 24) {
    label = t`${Math.floor(minutes / (60 * 24))}j`;
  } else if (!invalid && minutes >= 60) {
    label = t`${Math.floor(minutes / 60)}h`;
  } else if (!invalid && minutes > 0) {
    label = t`${minutes}m`;
  }

  return (
    <time
      dateTime={invalid ? undefined : value.toISOString()}
      title={invalid ? undefined : value.toLocaleString()}
      className={className}
      suppressHydrationWarning
    >
      {label}
    </time>
  );
}
