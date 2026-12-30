// =====================================================================
// 🧭 E2E — Parcours visiteur (apps publiques)
// =====================================================================
// Projet Playwright : `public-web` (core sur lvh.me:3010, API Go seedée).
// Couvre le chemin complet d'un visiteur sans compte :
//   • première visite : accueil guidé (thème + sujets), mémorisation locale
//   • inscription (validation locale + appel Supabase intercepté)
//   • connexion (mot de passe, erreur puis redirection)
//   • recherche d'un article seedé
//   • lecture d'un article public + abonnement à la newsletter de l'auteur
//   • pages « Quoi de neuf », statut et hors ligne (+ service worker servi)
//
// Supabase GoTrue n'est pas requis : les appels d'authentification sont
// interceptés au niveau réseau (`page.route`) pour vérifier le contrat client
// sans créer de compte réel. La lecture, la recherche et l'abonnement passent
// par la vraie API Go et la base seedée.
// =====================================================================

import { test, expect, type Request } from '@playwright/test';

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function fakeSession(email: string) {
  const now = Math.floor(Date.now() / 1000);
  const userId = '00000000-0000-4000-8000-000000000042';
  const accessToken = [
    base64Url({ alg: 'HS256', typ: 'JWT' }),
    base64Url({
      sub: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      iat: now,
      exp: now + 3600,
    }),
    'signature-e2e',
  ].join('.');
  const iso = new Date().toISOString();
  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'e2e-refresh-token',
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: iso,
      phone: '',
      confirmed_at: iso,
      last_sign_in_at: iso,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      created_at: iso,
      updated_at: iso,
      is_anonymous: false,
    },
  };
}

/** En-têtes CORS pour les requêtes cross-origin vers Supabase interceptées. */
function corsHeaders(request: Request): Record<string, string> {
  const headers = request.headers();
  return {
    'access-control-allow-origin': headers['origin'] ?? '*',
    'access-control-allow-headers': headers['access-control-request-headers'] ?? '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-credentials': 'true',
    vary: 'Origin',
  };
}

test.describe('Parcours visiteur (core)', () => {
  test('première visite : l’accueil guidé s’ouvre, mémorise les choix et ne revient plus', async ({
    page,
  }) => {
    await page.goto('/home', { waitUntil: 'networkidle' });

    // Locator stable pendant les trois étapes : le titre du dialogue change.
    const dialog = page
      .getByRole('dialog')
      .filter({ has: page.getByRole('button', { name: 'Fermer la visite guidée' }) });
    await expect(dialog).toBeVisible({ timeout: 30_000 });

    // Étape 1 — présentation.
    await dialog.getByRole('button', { name: /Choisir mon thème/ }).click();
    await expect(dialog.getByText('Choisissez votre ambiance.')).toBeVisible();

    // Étape 2 — thème sombre appliqué immédiatement.
    const darkChoice = dialog.getByRole('button', { name: /Sombre/ });
    await darkChoice.click();
    await expect(darkChoice).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: /Continuer/ }).click();

    // Étape 3 — sujets.
    await expect(dialog.getByText('Quels sujets vous intéressent ?')).toBeVisible();
    const techInterest = dialog.getByRole('button', { name: 'Tech & IA' });
    await techInterest.click();
    await expect(techInterest).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('link', { name: /Ouvrir le fil/ }).click();

    await expect(dialog).toBeHidden();

    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem('qoe_welcome_v1');
      return raw ? (JSON.parse(raw) as unknown) : null;
    });
    expect(stored).toMatchObject({
      version: 1,
      status: 'done',
      theme: 'dark',
      interests: ['tech'],
    });

    // Rechargement : la visite guidée ne réapparaît pas.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText('Un espace calme pour lire et écrire.')).toHaveCount(0);
  });

  test('inscription : validation locale puis envoi des métadonnées à Supabase', async ({
    page,
  }) => {
    let signupPayload: Record<string, unknown> | null = null;

    await page.route('**/auth/v1/**', async (route) => {
      const request = route.request();
      const cors = corsHeaders(request);
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: cors });
        return;
      }
      if (request.url().includes('/signup')) {
        signupPayload = request.postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 422,
          headers: { ...cors, 'content-type': 'application/json' },
          body: JSON.stringify({
            code: 422,
            error_code: 'user_already_exists',
            msg: 'User already registered',
          }),
        });
        return;
      }
      await route.fulfill({
        status: 404,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify({ msg: 'Not found' }),
      });
    });

    await page.goto('/login', { waitUntil: 'networkidle' });

    await page.getByRole('button', { name: /Pas encore de compte \? S'inscrire/ }).click();
    await expect(page.getByRole('heading', { name: 'Créer un compte' })).toBeVisible();

    const email = `visiteur-${Date.now()}@qoe.test`;
    await page.getByPlaceholder('Marc Dutronc').fill('Camille Visiteur');
    await page.getByPlaceholder('@marcdutronc').fill('camille_visiteur');
    await page.getByPlaceholder('vous@exemple.com').fill(email);
    await page.getByPlaceholder('••••••••').fill('court');

    // Mot de passe trop court : refus local, aucun appel réseau.
    await page.getByRole('button', { name: "S'inscrire", exact: true }).click();
    const authError = page.locator('#auth-form-error');
    await expect(authError).toContainText(
      'Votre mot de passe doit contenir au moins 8 caractères.'
    );
    expect(signupPayload).toBeNull();

    // Mot de passe valide : l'appel part avec le nom et le pseudo.
    await page.getByPlaceholder('••••••••').fill('motdepasse-solide-123');
    await page.getByRole('button', { name: "S'inscrire", exact: true }).click();

    await expect.poll(() => signupPayload).not.toBeNull();
    expect(signupPayload).toMatchObject({
      email,
      password: 'motdepasse-solide-123',
      data: { name: 'Camille Visiteur', username: 'camille_visiteur' },
    });
    await expect(authError).toContainText('User already registered');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('connexion : erreur d’identifiants affichée, puis succès et redirection', async ({
    page,
  }) => {
    const session = fakeSession('camille@qoe.test');
    let loginPayload: Record<string, unknown> | null = null;
    let rejectLogin = true;

    await page.route('**/auth/v1/**', async (route) => {
      const request = route.request();
      const cors = corsHeaders(request);
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: cors });
        return;
      }
      if (request.url().includes('/token')) {
        loginPayload = request.postDataJSON() as Record<string, unknown>;
        if (rejectLogin) {
          await route.fulfill({
            status: 400,
            headers: { ...cors, 'content-type': 'application/json' },
            body: JSON.stringify({
              code: 400,
              error_code: 'invalid_credentials',
              msg: 'Invalid login credentials',
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          headers: { ...cors, 'content-type': 'application/json' },
          body: JSON.stringify(session),
        });
        return;
      }
      if (request.url().includes('/user')) {
        await route.fulfill({
          status: 200,
          headers: { ...cors, 'content-type': 'application/json' },
          body: JSON.stringify(session.user),
        });
        return;
      }
      await route.fulfill({
        status: 404,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify({ msg: 'Not found' }),
      });
    });

    // La redirection post-connexion est interceptée pour ne pas dépendre de
    // GoTrue côté serveur (le middleware core vérifierait le cookie).
    await page.route(/\/home(?:\?.*)?$/, async (route) => {
      if (route.request().resourceType() !== 'document') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body><main><h1>Espace lecteur connecté</h1></main></body></html>',
      });
    });

    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Se connecter par mot de passe' }).click();

    await page.getByPlaceholder('vous@exemple.com').fill('camille@qoe.test');
    await page.getByPlaceholder('••••••••').fill('motdepasse-solide-123');
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();

    await expect
      .poll(() => loginPayload)
      .toMatchObject({
        email: 'camille@qoe.test',
        password: 'motdepasse-solide-123',
      });
    await expect(page.locator('#auth-form-error')).toContainText('Invalid login credentials');
    await expect(page).toHaveURL(/\/login$/);

    // Deuxième essai : Supabase accepte, le client redirige vers /home.
    rejectLogin = false;
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await page.waitForURL(/\/home$/, { timeout: 20_000 });
    await expect(
      page.getByRole('heading', { name: 'Espace lecteur connecté', level: 1 })
    ).toBeVisible();
  });

  test('recherche : une requête depuis /search affiche les résultats seedés', async ({ page }) => {
    await page.goto('/search', { waitUntil: 'networkidle' });

    const searchInput = page.getByRole('textbox', { name: 'Rechercher' });
    await expect(searchInput).toBeVisible({ timeout: 30_000 });
    await searchInput.fill('souveraineté');
    await expect(searchInput).toHaveValue('souveraineté');
    await searchInput.press('Enter');

    await expect(page).toHaveURL(/\/search\?q=souverain/);
    await expect(page.getByRole('button', { name: 'Tous les résultats' })).toBeVisible();
    // L'index Meilisearch est seedé avec les données de démo (backfill -meili).
    await expect(page.getByText('La souveraineté des médias indépendants').first()).toBeVisible({
      timeout: 30_000,
    });

    // Requête sans correspondance : l'état vide explicite reste affiché.
    await searchInput.fill('zzzz-introuvable');
    await searchInput.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=zzzz-introuvable/);
    await expect(page.getByText('Aucun résultat pour « zzzz-introuvable »')).toBeVisible({
      timeout: 30_000,
    });
  });

  test('lecture d’un article et abonnement à la newsletter de sa publication', async ({ page }) => {
    await page.goto('/article/souverainete-medias-independants', {
      waitUntil: 'networkidle',
    });

    await expect(page.locator('#article-content')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('La souveraineté des médias indépendants').first()).toBeVisible({
      timeout: 20_000,
    });

    const newsletterTitle = page.getByText('Restez informé des prochains écrits').first();
    await newsletterTitle.scrollIntoViewIfNeeded();
    await expect(newsletterTitle).toBeVisible({ timeout: 20_000 });

    const email = `visiteur-${Date.now()}@qoe.test`;
    const emailInput = page.getByPlaceholder(/Votre adresse email/i).last();
    await emailInput.scrollIntoViewIfNeeded();
    await emailInput.fill(email);

    const form = page.locator('form').filter({ has: emailInput });
    await form.getByRole('button', { name: /S'abonner/ }).click();

    // Double opt-in : le serveur confirme l'envoi du lien de confirmation.
    await expect(page.getByText(/Vérifiez votre boîte mail/i).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(/Plus qu'une étape/i).first()).toBeVisible();
  });

  test('page « Quoi de neuf » : les nouveautés sont lisibles', async ({ page }) => {
    await page.goto('/quoi-de-neuf', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('heading', { level: 1, name: 'Les nouveautés de qoefi' })
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('page de statut : la disponibilité des services est affichée', async ({ page }) => {
    await page.goto('/statut', { waitUntil: 'networkidle' });

    await expect(
      page.getByRole('heading', { level: 1, name: 'Disponibilité de qoefi' })
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText(
        /Tous les services répondent|Service dégradé|Service momentanément indisponible/
      )
    ).toBeVisible();
  });

  test('page hors ligne et service worker sont servis', async ({ page, request }) => {
    const swResponse = await request.get('/sw.js');
    expect(swResponse.status()).toBe(200);
    expect(swResponse.headers()['cache-control']).toContain('no-cache');
    const swBody = await swResponse.text();
    expect(swBody).toContain("'/hors-ligne'");

    await page.goto('/hors-ligne', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', { level: 1, name: /pas connecté à Internet/ })
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /Réessayer/ })).toBeVisible();
  });
});
