'use client';

// =====================================================================
// 📋 CopyButton — copier l'import d'un composant
// =====================================================================

import { useEffect, useState } from 'react';

import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';

export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="xs" onClick={copy}>
      <span aria-live="polite">{copied ? t`Copié` : t`Copier`}</span>
    </Button>
  );
}
