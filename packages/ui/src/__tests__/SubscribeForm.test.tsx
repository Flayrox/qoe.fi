import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SubscribeForm } from '../SubscribeForm';

const mocks = vi.hoisted(() => ({
  subscribeToNewsletterAction: vi.fn(),
  getMySubscriptionStatusAction: vi.fn().mockResolvedValue({
    ok: true,
    data: { subscribed: false, receiveArticles: false, isActive: false },
  }),
  getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
}));

vi.mock('@lingui/core/macro', () => ({
  t: (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (Array.isArray(strings)) {
      return strings.reduce(
        (res, str, i) => res + str + (values[i] !== undefined ? values[i] : ''),
        ''
      );
    }
    return String(strings || '');
  },
}));

vi.mock('@qoe/sdk/actions/tenant', () => ({
  subscribeToNewsletterAction: mocks.subscribeToNewsletterAction,
  getMySubscriptionStatusAction: mocks.getMySubscriptionStatusAction,
}));

vi.mock('@qoe/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getUser: mocks.getUser,
    },
  }),
}));

const dummyRecs = [
  {
    id: 'pub_rec_1',
    name: 'Partenaire 1',
    slug: 'partenaire-1',
    subdomain: 'partenaire1',
  },
];

describe('SubscribeForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getMySubscriptionStatusAction.mockResolvedValue({
      ok: true,
      data: { subscribed: false, receiveArticles: false, isActive: false },
    });
  });

  it('rend le champ email et le bouton d’abonnement pour un visiteur anonyme', () => {
    render(<SubscribeForm publisherId="pub_test_1" />);
    expect(screen.getByPlaceholderText(/Votre adresse email/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /S'abonner/i })).toBeDefined();
  });

  it('affiche le message de succès après inscription en mode anonyme', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({ ok: true });
    render(<SubscribeForm publisherId="pub_test_1" />);

    const user = userEvent.setup();
    const input = screen.getByPlaceholderText(/Votre adresse email/i);
    await user.type(input, 'lecteur@test.fr');

    const submitBtn = screen.getByRole('button', { name: /S'abonner/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Plus qu'une étape !/i)).toBeDefined();
    });
  });

  it('ouvre la modal de recommandations si des partenaires sont configurés', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({ ok: true });
    render(
      <SubscribeForm publisherId="pub_test_1" recommendations={dummyRecs} authorName="Camus" />
    );

    const user = userEvent.setup();
    const input = screen.getByPlaceholderText(/Votre adresse email/i);
    await user.type(input, 'lecteur@test.fr');

    const submitBtn = screen.getByRole('button', { name: /S'abonner/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Partenaire 1')).toBeDefined();
    });
  });

  it('affiche une erreur explicite en cas d’échec', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({
      ok: false,
      error: { message: 'Adresse email non autorisée' },
    });
    render(<SubscribeForm publisherId="pub_test_1" />);

    const user = userEvent.setup();
    const input = screen.getByPlaceholderText(/Votre adresse email/i);
    await user.type(input, 'rejected@error.com');

    const submitBtn = screen.getByRole('button', { name: /S'abonner/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Adresse email non autorisée')).toBeDefined();
    });
  });

  it('propose l’inscription 1-clic native quand un utilisateur est connecté', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({ ok: true });
    render(<SubscribeForm publisherId="pub_test_1" userEmail="abonne@qoefi.com" />);

    // Doit afficher le bouton 1-clic avec son email
    expect(screen.getByText('abonne@qoefi.com')).toBeDefined();
    const oneClickBtn = screen.getByTitle(/S'abonner immédiatement avec abonne@qoefi.com/i);
    expect(oneClickBtn).toBeDefined();

    const user = userEvent.setup();
    await user.click(oneClickBtn);

    await waitFor(() => {
      expect(mocks.subscribeToNewsletterAction).toHaveBeenCalledWith({
        email: 'abonne@qoefi.com',
        publisherId: 'pub_test_1',
      });
      expect(screen.getByText(/Plus qu'une étape !/i)).toBeDefined();
    });
  });

  it('permet de basculer sur une autre adresse email via le chevron d’options', async () => {
    render(<SubscribeForm publisherId="pub_test_1" userEmail="abonne@qoefi.com" />);

    const user = userEvent.setup();
    const chevronBtn = screen.getByLabelText(/Options d'inscription/i);
    await user.click(chevronBtn);

    const otherEmailOption = screen.getByText(/S'abonner avec une autre adresse.../i);
    await user.click(otherEmailOption);

    // Le champ de saisie apparaît
    expect(screen.getByPlaceholderText(/Votre adresse email/i)).toBeDefined();
    expect(screen.getByText(/Revenir à mon compte Qoefi/i)).toBeDefined();
  });

  it('propose le bouton S’abonner en 1 clic avec Qoefi pour un invité anonyme', () => {
    render(<SubscribeForm publisherId="pub_test_1" />);
    const qoefiBtn = screen.getByRole('link', { name: /S'abonner en 1 clic avec Qoefi/i });
    expect(qoefiBtn).toBeDefined();
    expect(qoefiBtn.getAttribute('href')).toContain('subscribe-with-qoefi?publication=pub_test_1');
  });

  it('affiche un succès direct sans double opt-in lorsque l’abonnement est actif immédiatement', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({
      ok: true,
      data: { success: true, active: true },
    });
    render(<SubscribeForm publisherId="pub_test_1" userEmail="abonne@qoefi.com" />);

    const user = userEvent.setup();
    const oneClickBtn = screen.getByTitle(/S'abonner immédiatement avec abonne@qoefi.com/i);
    await user.click(oneClickBtn);

    await waitFor(() => {
      expect(screen.getByText(/Abonnement confirmé !/i)).toBeDefined();
      expect(screen.getByText(/Vous êtes désormais abonné à la newsletter !/i)).toBeDefined();
    });
  });

  it('permet de basculer sur une autre adresse email via le bouton sous le 1-clic', async () => {
    render(<SubscribeForm publisherId="pub_test_1" userEmail="abonne@qoefi.com" />);

    const user = userEvent.setup();
    const switchBtn = screen.getByRole('button', { name: /Utiliser une autre adresse email/i });
    await user.click(switchBtn);

    expect(screen.getByPlaceholderText(/Votre adresse email/i)).toBeDefined();
    expect(screen.getByText(/Revenir à mon compte Qoefi/i)).toBeDefined();
  });

  // ⚠️ Pendant l'envoi, le bouton ne contenait plus que le spinner : son nom
  // accessible disparaissait, et rien n'annonçait l'attente (`aria-busy`
  // absent). Un lecteur d'écran lisait un bouton sans nom, muet.
  it('garde le bouton d’envoi nommé et occupé pendant la requête (F128)', async () => {
    mocks.subscribeToNewsletterAction.mockReturnValue(new Promise(() => {}));
    render(<SubscribeForm publisherId="pub_test_1" />);

    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText(/Votre adresse email/i), 'lecteur@test.fr');
    await user.click(screen.getByRole('button', { name: /S'abonner/i }));

    const sending = await screen.findByRole('button', { name: /S'abonner/i });
    expect(sending.getAttribute('aria-busy')).toBe('true');
    expect((sending as HTMLButtonElement).disabled).toBe(true);
  });

  // ⚠️ Le refus du serveur s'affichait sans `role="alert"` : la personne qui
  // utilise un lecteur d'écran n'apprenait jamais que son inscription avait
  // échoué — le message apparaissait hors de son parcours de lecture.
  it('annonce le refus du serveur comme une alerte (F128)', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({
      ok: false,
      error: { message: 'Adresse email non autorisée' },
    });
    render(<SubscribeForm publisherId="pub_test_1" />);

    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText(/Votre adresse email/i), 'rejected@error.com');
    await user.click(screen.getByRole('button', { name: /S'abonner/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Adresse email non autorisée');
  });

  it('affiche le bandeau « Abonné à la newsletter » quand initialSubscribed est true', () => {
    render(
      <SubscribeForm
        publisherId="pub_test_1"
        userEmail="abonne@qoefi.com"
        initialSubscribed={true}
      />
    );

    expect(screen.getByText(/Abonné à la newsletter/i)).toBeDefined();
    const manageLink = screen.getByRole('link', { name: /Gérer mes abonnements/i });
    expect(manageLink.getAttribute('href')).toContain('/settings/subscriptions');
    expect(screen.queryByRole('button', { name: /S'abonner/i })).toBeNull();
    expect(mocks.getMySubscriptionStatusAction).not.toHaveBeenCalled();
  });

  it('interroge le statut d’abonnement pour un lecteur connecté quand initialSubscribed est omis', async () => {
    mocks.getMySubscriptionStatusAction.mockResolvedValue({
      ok: true,
      data: { subscribed: true, receiveArticles: true, isActive: true, subscriptionId: 'sub_1' },
    });

    render(<SubscribeForm publisherId="pub_test_1" userEmail="abonne@qoefi.com" />);

    await waitFor(() => {
      expect(mocks.getMySubscriptionStatusAction).toHaveBeenCalledWith('pub_test_1');
      expect(screen.getByText(/Abonné à la newsletter/i)).toBeDefined();
    });
  });

  it('permet de basculer entre la publication principale (Média) et la cible alternative (Auteur)', async () => {
    mocks.subscribeToNewsletterAction.mockResolvedValue({
      ok: true,
      data: { success: true, active: true },
    });

    render(
      <SubscribeForm
        publisherId="pub_media_1"
        authorName="Le Média"
        userEmail="abonne@qoefi.com"
        initialSubscribed={true}
        alternateTarget={{
          publisherId: 'pub_author_2',
          name: 'Alice Martin',
          type: 'PERSONAL',
          subscribed: false,
        }}
      />
    );

    // Sur le média, le lecteur est déjà abonné
    expect(screen.getByText(/Abonné à la newsletter/i)).toBeDefined();

    // Bascule vers l'auteur alternatif (non abonné)
    const user = userEvent.setup();
    const authorBtn = screen.getByRole('button', { name: /Alice Martin/i });
    await user.click(authorBtn);

    expect(screen.queryByText(/Abonné à la newsletter/i)).toBeNull();
    const oneClickBtn = screen.getByTitle(/S'abonner immédiatement avec abonne@qoefi.com/i);
    await user.click(oneClickBtn);

    await waitFor(() => {
      expect(mocks.subscribeToNewsletterAction).toHaveBeenCalledWith({
        email: 'abonne@qoefi.com',
        publisherId: 'pub_author_2',
      });
    });
  });
});
