import React from 'react';
import { createRoot } from 'react-dom/client';

import '../../packages/theme/src/styles/index.css';

import { ArticleCard } from '../../packages/ui/src/ArticleCard';
import { AuthModalProvider } from '../../packages/ui/src/auth/AuthModalContext';

/**
 * Banc navigateur de la carte article.
 *
 * Le composant, ses primitives et le CSS sont ceux du produit. Seuls les
 * effets de bord sont instrumentés : navigation (compteur + entrée
 * d'historique), signet, profil. C'est exactement ce qu'un écran réel
 * brancherait sur le routeur et les server actions.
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
  reposts: 0,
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

function Harness() {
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

createRoot(document.getElementById('root')!).render(<Harness />);
