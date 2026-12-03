'use client';

// =====================================================================
// 🪪 Spécimen 27 — Identité : le nom, la certification et l’aperçu
// =====================================================================
// 📖 Le nom d'une personne est la donnée la plus répétée du produit, et
//    la seule qui était recomposée à la main dans chaque surface : nom,
//    badge, handle, repli, lien. Ce spécimen montre ce qu'une échelle
//    unique change — et le cas d'origine : une notification qui ne
//    montrait la certification qu'à qui pensait à survoler.
//
// 🎯 Les données pointent vers les assets locaux (`/avatars/*.svg`) :
//    aucun appel réseau, rendu identique en clair et en sombre.
// =====================================================================

import React from 'react';
import { UserIdentity } from '@qoe/ui/ui/UserIdentity';
import { NotificationItem, type GroupedNotificationLike } from '@qoe/ui/notifications';
import { Variant } from '../specimen-frame';

// ─── Identités de démonstration ──────────────────────────────────────
const ADA = {
  id: 'identity-ada',
  name: 'Ada Lovelace',
  username: 'ada',
  logoUrl: '/avatars/avatar-1.svg',
  isCertified: true,
  type: 'PERSONAL' as const,
};

const CAMILLE = {
  id: 'identity-camille',
  name: 'Camille Roux',
  username: 'camille',
  logoUrl: '/avatars/avatar-2.svg',
  isCertified: false,
  type: 'PERSONAL' as const,
};

const MEDIA = {
  id: 'identity-media',
  name: 'Le Journal Éco',
  username: 'journaleco',
  subdomain: 'journaleco',
  logoUrl: '/avatars/media-camille.svg',
  isCertified: true,
  type: 'MEDIA' as const,
};

const ANON = {
  id: 'identity-anon',
  name: null,
  username: null,
  logoUrl: null,
  type: 'PERSONAL' as const,
};

// ─── La notification d'origine (certifiée, mais muette) ──────────────
const NOTIFICATION: GroupedNotificationLike = {
  id: 'identity-notification',
  notificationIds: ['identity-notification'],
  type: 'LIKE',
  isRead: false,
  createdAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
  totalCount: 1,
  metadata: null,
  thought: {
    id: 'identity-thought',
    content:
      'Le vrai coût d’un clic n’est pas l’électricité. C’est l’attention qu’on ne rend jamais.',
    createdAt: '2026-10-28T09:12:00.000Z',
  },
  senders: [ADA],
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <span className="w-16 shrink-0 font-mono text-[10.5px] text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function UserIdentitySpecimen() {
  return (
    <div className="grid gap-12">
      <Variant
        label="Échelle — une taille décide de l’avatar, du badge et du texte"
        kind="candidat"
        hint="Quatre densités, un seul barème. Le badge garde le même rapport au nom partout : plus de ✓ de 12, 13, 14 ou 16 px selon le fichier."
      >
        <div className="grid gap-4">
          <Row label="xs × 20">
            <UserIdentity user={ADA} size="xs" />
          </Row>
          <Row label="sm × 28">
            <UserIdentity user={ADA} size="sm" />
          </Row>
          <Row label="md × 36">
            <UserIdentity user={ADA} size="md" />
          </Row>
          <Row label="lg × 48">
            <UserIdentity user={ADA} size="lg" />
          </Row>
        </div>
      </Variant>

      <Variant
        label="Nature du compte — la forme dit le média, la pastille est opt-in"
        kind="candidat"
        hint="La forme vient de `SafeAvatar` (rond = personne, carré = média). La pastille n’apparaît que sur demande (`mediaTag`) : bylines et phrases ne la portent pas, les vues de gestion peuvent la rallumer."
      >
        <div className="grid gap-4">
          <Row label="personne">
            <UserIdentity user={CAMILLE} size="md" handle="below" />
          </Row>
          <Row label="certifiée">
            <UserIdentity user={ADA} size="md" handle="below" />
          </Row>
          <Row label="média">
            <UserIdentity user={MEDIA} size="md" handle="below" />
          </Row>
          <Row label="média (gestion)">
            <UserIdentity user={MEDIA} size="md" handle="below" mediaTag />
          </Row>
          <Row label="repli">
            <UserIdentity user={ANON} size="md" />
          </Row>
        </div>
      </Variant>

      <Variant
        label="Handle — masqué, en ligne ou sous le nom"
        kind="candidat"
        hint="Le handle n’est jamais deviné : il vient de `username` puis `subdomain`, et disparaît quand il répète le nom affiché (« camille @camille »)."
      >
        <div className="grid gap-4">
          <Row label="masqué">
            <UserIdentity user={CAMILLE} size="sm" handle="hidden" />
          </Row>
          <Row label="en ligne">
            <UserIdentity user={CAMILLE} size="sm" handle="inline" />
          </Row>
          <Row label="en dessous">
            <UserIdentity user={CAMILLE} size="sm" handle="below" />
          </Row>
          <Row label="répété">
            <UserIdentity
              user={{ name: 'camille', username: 'camille' }}
              size="sm"
              handle="inline"
            />
          </Row>
        </div>
      </Variant>

      <Variant
        label="Interaction — qui porte la navigation, et qui porte l’aperçu"
        kind="candidat"
        hint="Quatre modes explicites : `link` (le nom est une ancre), `preview` (la carte seule, avec son propre arrêt de tabulation), `inherit` (aperçu au survol, navigation laissée à l’ancêtre, zéro arrêt ajouté), `none` (texte seul)."
      >
        <div className="grid gap-4">
          <Row label="link">
            <UserIdentity user={ADA} size="sm" interactive="link" href="#27-user-identity" />
          </Row>
          <Row label="preview">
            <UserIdentity user={ADA} size="sm" interactive="preview" />
          </Row>
          <Row label="inherit">
            <a
              href="#27-user-identity"
              className="flex min-w-0 items-center rounded-lg border border-border/40 bg-muted/20 px-3 py-2 transition-colors hover:bg-muted/40"
            >
              <UserIdentity user={ADA} size="xs" interactive="inherit" />
              <span className="ml-1.5 min-w-0 truncate text-[12px] text-muted-foreground">
                a aimé votre pensée
              </span>
            </a>
          </Row>
          <Row label="none">
            <UserIdentity user={ADA} size="sm" interactive="none" href="#27-user-identity" />
          </Row>
        </div>
      </Variant>

      <Variant
        label="Le cas d’origine — une notification"
        kind="candidat"
        hint="La donnée était déjà là (`sender_certified` est sélectionné côté Go, `isCertified` est typé dans le SDK) : seule la composition manquait. Le nom affiche désormais le même badge que partout ailleurs, sans ajouter de lien imbriqué dans la ligne. La pastille « Média » y est absente, comme partout par défaut : mesurée à l’écran, elle coupait la phrase et poussait le texte à la ligne — le carré de l’avatar porte déjà la nature du compte."
      >
        <div className="overflow-hidden rounded-panel border border-border/50 bg-card">
          <NotificationItem notification={NOTIFICATION} />
          <NotificationItem
            notification={{
              ...NOTIFICATION,
              id: 'identity-notification-read',
              notificationIds: ['identity-notification-read'],
              isRead: true,
              senders: [MEDIA],
              totalCount: 2,
            }}
          />
        </div>
      </Variant>

      <Variant
        label="Avant / après — la même personne, deux compositions"
        kind="ecart"
        hint="À gauche, le nom seul : la certification n’existe que si la surface a pensé à l’ajouter. À droite, l’identité : la même donnée produit toujours le même rendu."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-4">
            <p className="mb-3 font-mono text-[10.5px] tracking-wider text-muted-foreground uppercase">
              avant — nom seul
            </p>
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-foreground">Ada Lovelace</span>
              <span className="text-[12px] text-muted-foreground">a aimé votre pensée</span>
            </div>
          </div>

          <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
            <p className="mb-3 font-mono text-[10.5px] tracking-wider text-muted-foreground uppercase">
              après — identité
            </p>
            <div className="flex items-center gap-1.5">
              <UserIdentity user={ADA} size="xs" />
              <span className="text-[12px] text-muted-foreground">a aimé votre pensée</span>
            </div>
          </div>
        </div>
      </Variant>
    </div>
  );
}
