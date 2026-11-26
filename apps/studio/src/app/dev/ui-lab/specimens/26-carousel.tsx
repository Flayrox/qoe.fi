'use client';

// =====================================================================
// 🎠 Spécimen 26 — Carrousel horizontal & ArticleCard compact
// =====================================================================
// 📖 Rail horizontal à défilement aimanté (`snap-x snap-mandatory`),
//    boutons Précédent / Suivant calculés via `ResizeObserver` et
//    variante `compact` d'`ArticleCard` calibrée pour la bande.
// =====================================================================

import { AuthModalProvider } from '@qoe/ui';
import { ArticleCard, type ArticleCardArticle } from '@qoe/ui/cards';
import { Carousel, CarouselItem } from '@qoe/ui/carousel';
import { Surface } from '@qoe/ui/surface';
import { Variant } from '../specimen-frame';

const COMPACT_ARTICLES: ArticleCardArticle[] = [
  {
    id: 'carousel-art-1',
    title: 'La ville sans voiture n’est pas une utopie',
    slug: 'ville-sans-voiture',
    content: '<p>Extrait masqué en variante compacte.</p>',
    imageUrl: '/lab/editorial-city.svg',
    published: true,
    readingTime: 6,
    isPremium: false,
    category: { name: 'Urbanisme', slug: 'urbanisme' },
    createdAt: '2026-11-10T10:00:00.000Z',
    author: {
      id: 'carousel-author-1',
      name: 'Camille Roux',
      username: 'camille',
      logoUrl: '/avatars/avatar-1.svg',
      isCertified: true,
      type: 'PERSONAL',
      subdomain: null,
      customDomain: null,
      heroText: null,
    },
  },
  {
    id: 'carousel-art-2',
    title: 'Trains de nuit : ce que disent les chiffres',
    slug: 'trains-de-nuit',
    content: '<p>Extrait masqué en variante compacte.</p>',
    imageUrl: '/lab/editorial-transit.svg',
    published: true,
    readingTime: 4,
    isPremium: true,
    category: { name: 'Mobilité', slug: 'mobilite' },
    createdAt: '2026-11-12T10:00:00.000Z',
    author: {
      id: 'carousel-author-2',
      name: 'Le Journal Éco',
      username: 'journaleco',
      logoUrl: '/avatars/media-camille.svg',
      isCertified: true,
      type: 'MEDIA',
      subdomain: 'journaleco',
      customDomain: null,
      heroText: null,
    },
  },
  {
    id: 'carousel-art-3',
    title: 'Archives publiques : ouvrir sans casser',
    slug: 'archives-publiques',
    content: '<p>Extrait masqué en variante compacte.</p>',
    imageUrl: '/lab/editorial-archive.svg',
    published: true,
    readingTime: 8,
    isPremium: false,
    category: { name: 'Culture', slug: 'culture' },
    createdAt: '2026-11-14T10:00:00.000Z',
    author: {
      id: 'carousel-author-3',
      name: 'Lila Bensalem',
      username: 'lila',
      logoUrl: '/avatars/avatar-3.svg',
      isCertified: false,
      type: 'PERSONAL',
      subdomain: null,
      customDomain: null,
      heroText: null,
    },
  },
  {
    id: 'carousel-art-4',
    title: 'Comment les bibliothèques municipales réinventent le tiers-lieu',
    slug: 'bibliotheques-tiers-lieu',
    content: '<p>Extrait masqué en variante compacte.</p>',
    imageUrl: '/lab/editorial-city.svg',
    published: true,
    readingTime: 5,
    isPremium: false,
    category: { name: 'Société', slug: 'societe' },
    createdAt: '2026-11-15T10:00:00.000Z',
    author: {
      id: 'carousel-author-1',
      name: 'Camille Roux',
      username: 'camille',
      logoUrl: '/avatars/avatar-1.svg',
      isCertified: true,
      type: 'PERSONAL',
      subdomain: null,
      customDomain: null,
      heroText: null,
    },
  },
];

export function CarouselSpecimen() {
  return (
    <div className="grid gap-10">
      <Variant
        label="Carrousel d’articles compacts"
        kind="candidat"
        hint="Scroll-snap CSS natif (`snap-x snap-mandatory`), boutons Précédent / Suivant avec `<Button shape='icon'>` + `<Tooltip>` recalculés au scroll et au `ResizeObserver`, et `ArticleCard` en `variant='compact'`."
      >
        <AuthModalProvider isAuthenticated={false}>
          <Carousel label="Articles recommandés">
            {COMPACT_ARTICLES.map((article) => (
              <CarouselItem key={article.id}>
                <ArticleCard
                  article={article}
                  variant="compact"
                  isPreview
                  onOpenArticle={() => {}}
                  onOpenProfile={() => {}}
                />
              </CarouselItem>
            ))}
          </Carousel>
        </AuthModalProvider>
      </Variant>

      <Variant
        label="Rail générique de surfaces"
        kind="candidat"
        hint="`Carousel` et `CarouselItem` acceptent n’importe quel enfant de largeur fixe ou fluide."
      >
        <Carousel label="Série de cartes">
          {Array.from({ length: 6 }, (_, index) => (
            <CarouselItem key={index} className="w-[220px]">
              <Surface className="flex h-28 flex-col justify-between">
                <span className="type-label text-muted-foreground">Élément 0{index + 1}</span>
                <span className="type-body-sm font-medium text-foreground">
                  Contenu libre dans un rail aimanté
                </span>
              </Surface>
            </CarouselItem>
          ))}
        </Carousel>
      </Variant>
    </div>
  );
}
