import React from 'react';
import { createRoot } from 'react-dom/client';

import '../../packages/theme/src/styles/index.css';

import { ArticleCard } from '../../packages/ui/src/ArticleCard';
import { AuthModalProvider } from '../../packages/ui/src/auth/AuthModalContext';
import {
  CRAFT_DRAWER_ID,
  CraftSidebarDrawer,
  type CraftDrawerItem,
} from '../../packages/ui/src/ui/craft-sidebar-drawer';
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
    __drawerSelectCount?: number;
    __drawerSelected?: string | null;
  }
}

window.__navCount = 0;
window.__bookmarkCount = 0;
window.__profileCount = 0;
window.__drawerSelectCount = 0;
window.__drawerSelected = null;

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

// Le tiroir du tenant tel que le monte `MinimalCraftShell` : liens de vraies
// routes, un chapitre sans lien (bouton), une entrée active.
const DRAWER_ITEMS: CraftDrawerItem[] = [
  { id: 'home', label: 'Accueil', href: '/', category: 'Navigation' },
  {
    id: 'a1',
    label: 'Le carnet des marées',
    href: '/carnet/marees',
    category: 'Chapitres',
  },
  {
    id: 'a2',
    label: 'Une maison en pierre sèche',
    href: '/carnet/pierre-seche',
    category: 'Chapitres',
  },
  // Sans `href` : le composant doit en faire un contrôle activable, pas un
  // `div` focalisable et muet.
  { id: 'a3', label: 'Chapitre sans lien', category: 'Chapitres' },
];

function TenantDrawerCase() {
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={CRAFT_DRAWER_ID}
        onClick={() => setIsOpen((open) => !open)}
        className="rounded-control border border-border px-3 py-1.5 text-sm text-foreground"
      >
        Ouvrir le sommaire
      </button>
      <CraftSidebarDrawer
        isOpen={isOpen}
        title="Sommaire du carnet"
        items={DRAWER_ITEMS}
        activeId="a2"
        onClose={() => setIsOpen(false)}
        onSelectItem={(item) => {
          window.__drawerSelectCount = (window.__drawerSelectCount ?? 0) + 1;
          window.__drawerSelected = item.label;
        }}
      />
    </>
  );
}

const CASES: Record<string, () => React.ReactElement> = {
  'article-card': ArticleCardCase,
  dialog: DialogCase,
  'tenant-drawer': TenantDrawerCase,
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
