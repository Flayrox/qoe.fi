import { expect, test } from '@playwright/test';

import { createLoginAccount, E2E_PASSWORD } from './lib/session';

// Parcours de connexion / inscription sur le web Expo (sans session).
test.describe('Connexion et inscription (web Expo)', () => {
  test('la page de connexion permet de basculer vers l’inscription', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Connexion', { exact: true }).first()).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();

    await page.getByText("Pas encore de compte ? S'inscrire").click();
    await expect(page.getByText('Créer un compte', { exact: true }).first()).toBeVisible();
    await expect(page.getByPlaceholder('Jean Dupont')).toBeVisible();

    await page.getByText('Déjà un compte ? Se connecter').click();
    await expect(page.locator('input[type="email"]')).toBeVisible();
  });

  test('mot de passe oublié sans email affiche une erreur claire', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Mot de passe oublié ?').click();
    await expect(page.getByText('Entrez votre adresse email d’abord').first()).toBeVisible();
  });

  test('des identifiants invalides sont refusés', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="email"]').fill(`invalide.${Date.now()}@qoe.fi`);
    await page.locator('input[type="password"]').fill('mauvais-mot-de-passe');
    await page.getByText('Se connecter', { exact: true }).last().click();
    await expect(
      page.getByText(/Invalid login credentials|identifiants|incorrect/i).first()
    ).toBeVisible({ timeout: 20_000 });
  });

  test('un compte réel se connecte et arrive sur le fil', async ({ page }) => {
    const account = await createLoginAccount();
    test.skip(!account, 'Supabase / base de test indisponibles');
    if (!account) return;

    await page.goto('/');
    await page.locator('input[type="email"]').fill(account.email);
    await page.locator('input[type="password"]').fill(E2E_PASSWORD);
    await page.getByText('Se connecter', { exact: true }).last().click();

    await expect(page.getByText('Explorer', { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText('Feed', { exact: true }).first()).toBeVisible();
  });
});
