'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Play } from 'lucide-react';
import { t } from '@lingui/core/macro';
import { Button } from '@qoe/ui/button';

// 🪶 La scène animée (scroll morph + framer-motion) reste hors du bundle
// initial : elle n'est téléchargée qu'au clic sur « Voir la démonstration animée ».
const AnimatedHero = dynamic(() => import('./Hero').then((mod) => mod.Hero), {
  ssr: false,
});

interface HeroExperienceProps {
  config: Record<string, string>;
  fallback: React.ReactNode;
}

export function HeroExperience({ config, fallback }: HeroExperienceProps) {
  const [animated, setAnimated] = useState(false);

  if (animated) {
    return <AnimatedHero config={config} />;
  }

  return (
    <div className="relative">
      {fallback}
      <div className="absolute right-4 top-4 z-raised">
        <Button
          type="button"
          variant="outline"
          tone="neutral"
          size="sm"
          onClick={() => setAnimated(true)}
          className="bg-card/90 shadow-sm backdrop-blur hover:bg-card"
        >
          <Play className="size-3.5" aria-hidden />
          {t`Voir la démonstration animée`}
        </Button>
      </div>
    </div>
  );
}
