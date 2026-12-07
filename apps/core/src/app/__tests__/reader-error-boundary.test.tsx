// @vitest-environment jsdom
// =====================================================================
// 🧪 Frontière d'erreur du lecteur — une panne n'est pas une déconnexion
// =====================================================================
// Propriété (F916) : quand le backend Go tombe, /home doit rendre un état de
// panne explicite. Ni l'interface d'invité (qui laisserait croire à une
// déconnexion), ni une redirection vers /login, ni un repli silencieux.
//
// Preuve en conditions réelles (CPU) : `/v1/me` forcé en **503** par le HTTP
// de Go → `/home` répond 500 avec cette frontière dans la charge RSC et
// `"path":"/v1/me","status":503` dans le journal Go.
// =====================================================================

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';

import ReaderError from '../error';

const error = Object.assign(new Error('Go API 503'), { digest: 'digest-503' });

describe('ReaderError', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('affiche un état de panne explicite, jamais l’invité', () => {
    render(<ReaderError error={error} reset={vi.fn()} />);

    expect(screen.getByRole('heading', { name: /ne répond pas pour le moment/i })).toBeTruthy();
    expect(screen.getByText(/toujours connecté/i)).toBeTruthy();
    // Aucune invitation à se connecter : la session n'est pas le problème.
    expect(screen.queryByText(/se connecter/i)).toBeNull();
    expect(screen.queryByText(/connexion/i)).toBeNull();
  });

  it('offre une reprise sans quitter la page', () => {
    const reset = vi.fn();
    render(<ReaderError error={error} reset={reset} />);

    fireEvent.click(screen.getByRole('button', { name: /réessayer/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("garde l'erreur observable pour le support", () => {
    render(<ReaderError error={error} reset={vi.fn()} />);
    expect(console.error).toHaveBeenCalledWith(error);
  });
});
