import { expect, test, type Response } from '@playwright/test';

import { seedMobileSession } from './lib/session';

// Parcours principaux connectés sur le web Expo, avec une session GoTrue
// réelle. Chaque test est ignoré proprement si le stack de test manque.
test.describe('Parcours connectés (web Expo)', () => {
  test('Explorer : découverte puis recherche à onglets', async ({ page }) => {
    const session = await seedMobileSession(page);
    test.skip(!session, 'Supabase / base de test indisponibles');

    const discover = page.waitForResponse(
      (r) => r.url().includes('/v1/discover') && r.status() === 200
    );
    await page.goto('/explore');
    await discover;
    await expect(page.getByText('Explorer', { exact: true }).first()).toBeVisible();

    const search = page.getByRole('textbox', { name: 'Rechercher sur Qoe' });
    await expect(search).toBeVisible();
    await search.fill('qoe');

    const thoughts = page.waitForResponse(
      (r) => r.url().includes('/search/thoughts') && r.status() === 200
    );
    await page.getByText('Pensées', { exact: true }).first().click();
    await thoughts;

    const users = page.waitForResponse(
      (r) => r.url().includes('/v1/users/search') && r.status() === 200
    );
    await page.getByText('Comptes', { exact: true }).first().click();
    await users;
  });

  test('Profil : onglets Pensées / Articles et chargement des articles', async ({ page }) => {
    const session = await seedMobileSession(page);
    test.skip(!session, 'Supabase / base de test indisponibles');

    await page.goto('/user/me');
    await expect(page.getByText('Lecteur E2E').first()).toBeVisible();

    const articles = page.waitForResponse(
      (r) =>
        r.request().method() === 'GET' &&
        /\/v1\/users\/[^/]+\/articles/.test(new URL(r.url()).pathname) &&
        r.status() === 200
    );
    await page.getByText('Articles', { exact: true }).first().click();
    await articles;
    await expect(page.getByText('Aucun article publié pour le moment')).toBeVisible();
  });

  test('Composer : un brouillon survit au rechargement', async ({ page }) => {
    const session = await seedMobileSession(page);
    test.skip(!session, 'Supabase / base de test indisponibles');

    await page.goto('/compose');
    const field = page.getByPlaceholder('Exprimez votre pensée…');
    await expect(field).toBeVisible();
    const draft = `Brouillon e2e mobile web ${Date.now()}`;
    await field.fill(draft);
    await expect(page.getByText(/Brouillons \(1\)/)).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(field).toHaveValue(draft, { timeout: 20_000 });
  });

  test('Réglages : documents légaux et état du service', async ({ page }) => {
    const session = await seedMobileSession(page);
    test.skip(!session, 'Supabase / base de test indisponibles');

    const legal = page.waitForResponse((r) => r.url().includes('/v1/legal') && r.status() === 200);
    await page.goto('/legal');
    await legal;
    await expect(page.getByText('Documents légaux', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Mentions légales').first()).toBeVisible();

    await page.goto('/service-status');
    await expect(page.getByText('État du service', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Tous les services fonctionnent')).toBeVisible({
      timeout: 20_000,
    });
  });

  test('Confidentialité : le refus de mesure d’audience est enregistré', async ({ page }) => {
    const session = await seedMobileSession(page);
    test.skip(!session, 'Supabase / base de test indisponibles');

    await page.goto('/settings/privacy');
    await expect(page.getByText(/Mesure d’audience/i).first()).toBeVisible();
    const label = page.getByText('Statistiques anonymes').first();
    await expect(label).toBeVisible();
    const analyticsRow = label.locator('xpath=ancestor::*[.//*[@role="switch"]][1]');
    const toggle = analyticsRow.getByRole('switch');
    await toggle.scrollIntoViewIfNeeded();

    const patch = page.waitForResponse(
      (r: Response) =>
        r.url().includes('/v1/settings/consent') &&
        r.request().method() === 'PATCH' &&
        r.status() === 200
    );
    await toggle.click();
    await patch;

    // Le refus local est posé et le réglage reste affiché après rechargement.
    const optOut = await page.evaluate(() => localStorage.getItem('qoe.analytics.opt_out'));
    expect(optOut).toBe('true');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Statistiques anonymes').first()).toBeVisible();
  });
});
