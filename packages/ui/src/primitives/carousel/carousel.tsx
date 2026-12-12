'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '@qoe/utils/cn';

import { Button } from '../button/button';
import { Tooltip } from '../tooltip/tooltip';
import { Icon } from '../../icons';

// =====================================================================
// 🎠 Carousel — rail horizontal à défilement aimanté (scroll-snap)
// =====================================================================
// 📖 Zéro dépendance externe : la mécanique repose sur CSS scroll-snap
//    (`snap-x snap-mandatory overflow-x-auto`) et `ResizeObserver` pour
//    calculer dynamiquement `canScrollPrev` / `canScrollNext`.
//
// 🎯 Accessibilité : `role="region"`, `aria-roledescription="carousel"`,
//    `aria-label` explicite et boutons `<Button shape="icon">` avec
//    `<Tooltip>` pour naviguer sans barre de défilement visible.
// =====================================================================

export interface CarouselProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  children: ReactNode;
  /** Nom accessible du carrousel (`aria-label`). Défaut : `'Carrousel'`. */
  label?: string;
  /** Libellé du bouton précédent. Défaut : `'Précédent'`. */
  prevLabel?: string;
  /** Libellé du bouton suivant. Défaut : `'Suivant'`. */
  nextLabel?: string;
  /** Classe CSS appliquée au rail scrollable. */
  trackClassName?: string;
  /** Fraction de la largeur visible parcourue par clic (0..1). Défaut : `0.85`. */
  scrollStepRatio?: number;
}

export function Carousel({
  children,
  label = 'Carrousel',
  prevLabel = 'Précédent',
  nextLabel = 'Suivant',
  className,
  trackClassName,
  scrollStepRatio = 0.85,
  'aria-label': ariaLabel,
  ...rest
}: CarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const tolerance = 2;
    setCanScrollPrev(scrollLeft > tolerance);
    setCanScrollNext(scrollLeft + clientWidth < scrollWidth - tolerance);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    updateScrollState();

    el.addEventListener('scroll', updateScrollState, { passive: true });

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        updateScrollState();
      });
      observer.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', updateScrollState);
      observer?.disconnect();
    };
  }, [updateScrollState]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(240, Math.round(el.clientWidth * scrollStepRatio)) * direction;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: distance, behavior: 'smooth' });
    } else {
      el.scrollLeft += distance;
    }
  };

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel ?? label}
      className={cn('group/carousel relative', className)}
      {...rest}
    >
      <div className="pointer-events-none absolute inset-y-0 left-2 z-raised flex items-center">
        <Tooltip content={prevLabel} placement="top" isDisabled={!canScrollPrev}>
          <Button
            type="button"
            shape="icon"
            size="sm"
            variant="outline"
            tone="neutral"
            aria-label={prevLabel}
            disabled={!canScrollPrev}
            onClick={() => scrollByDirection(-1)}
            className={cn(
              'rounded-full bg-background/90 backdrop-blur-sm shadow-sm transition-opacity',
              canScrollPrev ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
            )}
          >
            <Icon name="chevron-left" />
          </Button>
        </Tooltip>
      </div>

      <div
        ref={trackRef}
        className={cn(
          'flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth',
          '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          trackClassName
        )}
      >
        {children}
      </div>

      <div className="pointer-events-none absolute inset-y-0 right-2 z-raised flex items-center">
        <Tooltip content={nextLabel} placement="top" isDisabled={!canScrollNext}>
          <Button
            type="button"
            shape="icon"
            size="sm"
            variant="outline"
            tone="neutral"
            aria-label={nextLabel}
            disabled={!canScrollNext}
            onClick={() => scrollByDirection(1)}
            className={cn(
              'rounded-full bg-background/90 backdrop-blur-sm shadow-sm transition-opacity',
              canScrollNext ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
            )}
          >
            <Icon name="chevron-right" />
          </Button>
        </Tooltip>
      </div>
    </section>
  );
}

export interface CarouselItemProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function CarouselItem({ children, className, ...rest }: CarouselItemProps) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      className={cn('snap-start shrink-0', className)}
      {...rest}
    >
      {children}
    </div>
  );
}
