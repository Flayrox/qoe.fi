import React from 'react';
import { createRoot } from 'react-dom/client';

import '../../packages/theme/src/styles/index.css';

import { ArticleCard } from '../../packages/ui/src/ArticleCard';
import { AuthModalProvider } from '../../packages/ui/src/auth/AuthModalContext';
import { Button } from '../../packages/ui/src/primitives/button/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../packages/ui/src/primitives/dialog/dialog';

/**
 * Banc navigateur du design system.
 *
 * Les composants, leurs primitives et le CSS sont ceux du produit. Seuls les
 * effets de bord sont instrumentés : navigation (compteur + entrée
 * d'historique), signet, profil. C'est exactement ce qu'un écran réel
 * brancherait sur le routeur et les server actions.
 *
 * Un cas par surface (`?case=`) : le garde a11y (`a11y.spec.ts`) parcourt la
 * liste et scanne ce qui est réellement rendu, avec le vrai thème.
 */
declare global {
  interface Window {
    __navCount?: number;
    __bookmarkCount?: number;
    __profileCount?: number;
  }
}

window.__navCount = 0;
window.__bookmarkCount = 0;
window.__profileCount = 0;

const article = {
  id: 'art-browser-1',
  title: 'Une carte réellement rendue, un seul lien',
  content: '<p>Contenu</p>',
  slug: 'carte-banc',
  published: true,
  readingTime: 4,
  isPremium: false,
  category: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  imageUrl: null,
  likes: 12,
  likesCount: 12,
  bookmarks: 3,
  comments: 1,
  // Un compteur non nul : le repartage expose lui aussi son nombre.
  reposts: 2,
  repostsCount: 2,
  author: {
    id: 'author-browser-1',
    name: 'Alice Martin',
    username: 'alice',
    logoUrl: null,
    isCertified: false,
    type: 'PERSONAL',
    subdomain: null,
    customDomain: null,
    heroText: null,
  },
};

function ArticleCardCase() {
  return (
    <AuthModalProvider isAuthenticated={false}>
      <ArticleCard
        article={article as never}
        handleBookmarkToggle={async () => {
          window.__bookmarkCount = (window.__bookmarkCount ?? 0) + 1;
        }}
        onOpenArticle={(opened) => {
          window.__navCount = (window.__navCount ?? 0) + 1;
          // Même geste que la surcouche réelle : une entrée d'historique.
          history.pushState({ article: opened.id }, '', `#${opened.id}`);
        }}
        onOpenProfile={() => {
          window.__profileCount = (window.__profileCount ?? 0) + 1;
        }}
      />
    </AuthModalProvider>
  );
}

function DialogCase() {
  return (
    <Dialog>
      <DialogTrigger>Ouvrir le dialogue</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Supprimer cette pensée ?</DialogTitle>
          <DialogDescription>La suppression est définitive.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="text-sm text-muted-foreground">
            Le contenu restera trente jours dans l’historique avant purge.
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose>Annuler</DialogClose>
          <Button tone="danger">Supprimer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const CASES: Record<string, () => React.ReactElement> = {
  'article-card': ArticleCardCase,
  dialog: DialogCase,
};

const requested = new URLSearchParams(window.location.search).get('case') ?? 'article-card';
const Case = CASES[requested];

if (!Case) {
  throw new Error(`Cas inconnu : ${requested} (attendu : ${Object.keys(CASES).join(', ')})`);
}

createRoot(document.getElementById('root')!).render(<Case />);

// Marqueur de disponibilité : le garde a11y attend qu'il soit posé avant de
// scanner, sinon il mesure un DOM encore vide et conclut « tout va bien ».
requestAnimationFrame(() => {
  document.documentElement.dataset.benchCase = requested;
  document.documentElement.dataset.benchReady = 'true';
});
