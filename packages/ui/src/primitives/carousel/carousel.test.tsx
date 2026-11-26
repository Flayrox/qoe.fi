// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { Carousel, CarouselItem } from './carousel';

describe('Carousel', () => {
  it('rend une région accessible avec aria-roledescription="carousel" et ses enfants', () => {
    render(
      <Carousel label="Articles à la une">
        <CarouselItem>Carte 1</CarouselItem>
        <CarouselItem>Carte 2</CarouselItem>
        <CarouselItem>Carte 3</CarouselItem>
      </Carousel>
    );

    const region = screen.getByRole('region', { name: 'Articles à la une' });
    expect(region).toBeTruthy();
    expect(region.getAttribute('aria-roledescription')).toBe('carousel');

    expect(screen.getByText('Carte 1')).toBeTruthy();
    expect(screen.getByText('Carte 2')).toBeTruthy();
    expect(screen.getByText('Carte 3')).toBeTruthy();

    expect(screen.getByRole('button', { name: 'Précédent' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeTruthy();
  });

  it('applique snap-start et shrink-0 sur chaque CarouselItem', () => {
    render(
      <Carousel>
        <CarouselItem data-testid="slide-1">Slide 1</CarouselItem>
      </Carousel>
    );

    const slide = screen.getByTestId('slide-1');
    expect(slide.getAttribute('aria-roledescription')).toBe('slide');
    expect(slide.className).toContain('snap-start');
    expect(slide.className).toContain('shrink-0');
  });
});
