import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  createCreatorTierAction,
  openBillingPortalAction,
  startStripeConnectAction,
} from '@qoe/sdk';
import type { BillingTier, StripeConnectStatus } from '@qoe/sdk';

import { MonetizationClient } from '../monetization-client';

// Les macros Lingui sont compilées au build : en test on rend le message brut.
vi.mock('@lingui/core/macro', () => ({
  t: (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (Array.isArray(strings)) {
      return strings.reduce(
        (res, str, i) => res + str + (values[i] !== undefined ? String(values[i]) : ''),
        ''
      );
    }
    return String(strings || '');
  },
}));

vi.mock('@qoe/sdk', () => ({
  createCreatorTierAction: vi.fn(),
  openBillingPortalAction: vi.fn(),
  startStripeConnectAction: vi.fn(),
}));

const createTier = vi.mocked(createCreatorTierAction);
const openPortal = vi.mocked(openBillingPortalAction);
const startConnect = vi.mocked(startStripeConnectAction);

const TIER: BillingTier = {
  id: 'tier_1',
  name: 'Membre Premium',
  description: 'Accès aux archives.',
  monthlyPriceCents: 500,
  stripePriceIdMonthly: 'price_1Pabc',
} as BillingTier;

const CONNECT_OFF: StripeConnectStatus = {
  connected: false,
  configured: true,
  stripeAccountId: '',
  chargesEnabled: false,
  payoutsEnabled: false,
  detailsSubmitted: false,
  requirementsDue: [],
};

function renderClient(
  tiers: BillingTier[] = [],
  connectStatus: StripeConnectStatus | null = CONNECT_OFF,
  connectReturn?: string
) {
  return render(
    <MonetizationClient
      publisherId="pub_1"
      initialTiers={tiers}
      initialConnectStatus={connectStatus}
      connectReturn={connectReturn}
    />
  );
}

describe('MonetizationClient — portail de facturation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('explique l’indisponibilité au lieu de laisser un écran vide (aucun Stripe côté serveur)', async () => {
    openPortal.mockResolvedValue({
      ok: false,
      error: { code: 'BILLING_UNAVAILABLE', message: 'Stripe non configuré' },
    } as never);

    renderClient();
    fireEvent.click(screen.getByRole('button', { name: 'Portail de facturation' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Portail indisponible pour le moment.');
  });

  it('distingue l’absence d’abonnement Stripe d’une panne', async () => {
    openPortal.mockResolvedValue({
      ok: false,
      error: { code: 'NO_CUSTOMER', message: 'aucun client' },
    } as never);

    renderClient();
    fireEvent.click(screen.getByRole('button', { name: 'Portail de facturation' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Aucun abonnement Stripe sur ce compte pour l’instant.');
    expect(screen.queryByText('Portail indisponible pour le moment.')).toBeNull();
  });
});

describe('MonetizationClient — création de formule', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuse un prix nul sans appeler le backend', async () => {
    renderClient();
    fireEvent.change(screen.getByPlaceholderText('Membre Premium'), {
      target: { value: 'Membre Premium' },
    });
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: '0' } });

    fireEvent.click(screen.getByRole('button', { name: 'Créer la formule' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Un nom et un prix mensuel positif sont requis.');
    expect(createTier).not.toHaveBeenCalled();
  });

  it('refuse un nom vide sans appeler le backend', async () => {
    renderClient();
    fireEvent.click(screen.getByRole('button', { name: 'Créer la formule' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Un nom et un prix mensuel positif sont requis.'
    );
    expect(createTier).not.toHaveBeenCalled();
  });

  it('convertit les euros en centimes et ajoute la formule à la liste', async () => {
    createTier.mockResolvedValue({ ok: true, data: TIER } as never);

    renderClient();
    fireEvent.change(screen.getByPlaceholderText('Membre Premium'), {
      target: { value: 'Membre Premium' },
    });
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: '4,50' } });

    fireEvent.click(screen.getByRole('button', { name: 'Créer la formule' }));

    await waitFor(() => expect(screen.getByText('Formule créée.')).toBeDefined());
    expect(createTier).toHaveBeenCalledWith(
      expect.objectContaining({ publisherId: 'pub_1', monthlyPriceCents: 450 })
    );
    // Le tarif Stripe n'est pas saisi à la main : le backend le crée.
    expect(createTier.mock.calls[0]?.[0]).not.toHaveProperty('stripePriceIdMonthly');
    expect(screen.getByText('Membre Premium')).toBeDefined();
    expect(screen.getByText('Payable')).toBeDefined();
  });

  it('affiche l’erreur du backend sans perdre la saisie', async () => {
    createTier.mockResolvedValue({
      ok: false,
      error: { code: 'PRICE_MISMATCH', message: 'Le tarif Stripe ne correspond pas au montant.' },
    } as never);

    renderClient();
    fireEvent.change(screen.getByPlaceholderText('Membre Premium'), {
      target: { value: 'Premium annuel' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Créer la formule' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Le tarif Stripe ne correspond pas au montant.');
    expect(screen.getByDisplayValue('Premium annuel')).toBeDefined();
  });
});

describe('MonetizationClient — catalogue', () => {
  it('signale une formule non payable quand le tarif Stripe manque', () => {
    renderClient([{ ...TIER, stripePriceIdMonthly: '' } as BillingTier]);

    expect(screen.getByText('Tarif Stripe manquant')).toBeDefined();
    expect(screen.queryByText('Payable')).toBeNull();
  });
});

describe('MonetizationClient — connexion Stripe Connect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('propose de connecter Stripe quand aucun compte n’est relié', () => {
    renderClient();

    expect(screen.getByText('Non connecté')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Connecter Stripe' })).toBeDefined();
  });

  it('appelle l’onboarding Connect et signale une indisponibilité sans rediriger', async () => {
    startConnect.mockResolvedValue({
      ok: false,
      error: { code: 'BILLING_UNAVAILABLE', message: 'Stripe non configuré' },
    } as never);

    renderClient();
    fireEvent.click(screen.getByRole('button', { name: 'Connecter Stripe' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Connexion Stripe indisponible pour le moment.');
    expect(startConnect).toHaveBeenCalledWith({ publisherId: 'pub_1' });
  });

  it('demande de reprendre l’inscription quand le compte existe mais n’est pas actif', () => {
    renderClient([], {
      ...CONNECT_OFF,
      connected: true,
      stripeAccountId: 'acct_1',
      requirementsDue: ['external_account'],
    });

    expect(screen.getByText('À terminer')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Reprendre l’inscription Stripe' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Connecter Stripe' })).toBeNull();
  });

  it('affiche « Compte actif » et masque le bouton quand Stripe peut encaisser', () => {
    renderClient([], {
      ...CONNECT_OFF,
      connected: true,
      stripeAccountId: 'acct_1',
      detailsSubmitted: true,
      chargesEnabled: true,
      payoutsEnabled: true,
    });

    expect(screen.getByText('Compte actif')).toBeDefined();
    expect(screen.queryByRole('button', { name: /Stripe/ })).toBeNull();
  });

  it('explique que les paiements sont désactivés quand Stripe n’est pas configuré', () => {
    renderClient([], { ...CONNECT_OFF, configured: false });

    expect(
      screen.getByText(
        'Stripe n’est pas configuré sur cet environnement : la connexion et les paiements sont désactivés.'
      )
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Connecter Stripe' })).toBeNull();
  });

  it('signale un lien d’inscription expiré au retour de Stripe', () => {
    renderClient([], CONNECT_OFF, 'refresh');

    expect(screen.getByRole('alert').textContent).toBe(
      'Le lien d’inscription Stripe a expiré. Relancez la connexion pour continuer.'
    );
  });

  it('affiche un message de retour après l’inscription Stripe', () => {
    renderClient(
      [],
      {
        ...CONNECT_OFF,
        connected: true,
        detailsSubmitted: true,
        chargesEnabled: true,
        payoutsEnabled: true,
      },
      'return'
    );

    expect(
      screen.getByText(
        'Retour de Stripe. Vérifiez ci-dessous si votre compte est prêt à encaisser.'
      )
    ).toBeDefined();
  });
});
