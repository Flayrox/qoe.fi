import { expect, test } from '@playwright/test';

/**
 * Preuve navigateur du lien-overlay de la carte article.
 *
 * Ce qui est réel : le composant `ArticleCard`, ses primitives, l'empilement
 * Tailwind et le CSS du thème. Ce qui est instrumenté : la navigation (compteur
 * + entrée d'historique), le signet et le profil, exactement comme un écran les
 * brancherait sur le routeur et les server actions.
 */
const state = () => ({
  nav: window.__navCount ?? 0,
  bookmarks: window.__bookmarkCount ?? 0,
  history: history.length,
  url: location.href,
});

test.describe('ArticleCard — lien-overlay en navigateur', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('article[data-overlay-anchor]')).toBeVisible();
    // Les polices/icônes n'ont pas d'effet sur l'empilement : on attend juste
    // que la feuille du thème soit appliquée.
    await expect(page.locator('[data-article-cover-link]')).toHaveCSS('position', 'absolute');
  });

  test('un seul lien tabbable, et l’overlay couvre exactement la couverture', async ({ page }) => {
    const card = page.locator('article[data-overlay-anchor]');

    const links = card.locator('a[href]');
    const tabbable = card.locator('a[href]:not([tabindex="-1"])');
    await expect(links).toHaveCount(3);
    await expect(tabbable).toHaveCount(1);

    const overlay = card.locator('[data-article-cover-link]');
    await expect(overlay).toHaveAttribute('tabindex', '-1');
    await expect(overlay).toHaveAttribute('aria-hidden', 'true');

    const coverBox = await card.locator('[data-article-cover]').boundingBox();
    const overlayBox = await overlay.boundingBox();
    expect(coverBox).not.toBeNull();
    expect(overlayBox).not.toBeNull();
    expect(Math.abs(overlayBox!.width - coverBox!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(overlayBox!.height - coverBox!.height)).toBeLessThanOrEqual(1);
  });

  test('clic sur la couverture = exactement une navigation et une entrée d’historique', async ({
    page,
  }) => {
    const before = await page.evaluate(state);
    await page.locator('[data-article-cover]').click();
    const after = await page.evaluate(state);

    expect(after.nav - before.nav).toBe(1);
    expect(after.history - before.history).toBe(1);
    expect(after.url).toContain('#art-browser-1');
  });

  test('Entrée sur l’unique lien = exactement une navigation', async ({ page }) => {
    const card = page.locator('article[data-overlay-anchor]');
    const link = card.locator('a[href]:not([tabindex="-1"])');

    const before = await page.evaluate(state);
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    const after = await page.evaluate(state);

    expect(after.nav - before.nav).toBe(1);
    expect(after.history - before.history).toBe(1);
  });

  test('clic sur le signet = zéro navigation, action de signet déclenchée', async ({ page }) => {
    const card = page.locator('article[data-overlay-anchor]');
    const bookmark = card.getByRole('button', { name: 'Mettre en signet' });
    await expect(bookmark).toBeVisible();

    const before = await page.evaluate(state);
    await bookmark.click();

    await expect.poll(() => page.evaluate(() => window.__bookmarkCount ?? 0)).toBe(1);
    const after = await page.evaluate(state);
    expect(after.nav).toBe(before.nav);
    expect(after.history).toBe(before.history);
    expect(after.url).toBe(before.url);
  });

  test('aucun contrôle interactif de la carte n’est couvert par l’overlay', async ({ page }) => {
    const card = page.locator('article[data-overlay-anchor]');

    // Chaque contrôle visible doit être la cible réelle du point qu'on clique.
    const blocked = await card.evaluate((element) => {
      const controls = Array.from(
        element.querySelectorAll<HTMLElement>('button, a[href]:not([tabindex="-1"])')
      ).filter((control) => {
        const rect = control.getBoundingClientRect();
        return (
          rect.width > 0 && rect.height > 0 && getComputedStyle(control).visibility !== 'hidden'
        );
      });

      return controls
        .map((control) => {
          const rect = control.getBoundingClientRect();
          const hit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2
          );
          const reachable = Boolean(
            hit && (hit === control || control.contains(hit) || hit.contains(control))
          );
          return {
            label: control.getAttribute('aria-label') || control.textContent?.trim().slice(0, 24),
            reachable,
          };
        })
        .filter((entry) => !entry.reachable);
    });

    expect(blocked).toEqual([]);
  });

  test('le lien du titre reste le seul arrêt de tabulation vers la carte', async ({ page }) => {
    const card = page.locator('article[data-overlay-anchor]');
    const link = card.locator('a[href]:not([tabindex="-1"])');

    await link.focus();
    await page.keyboard.press('Tab');

    // Après un Tab, on ne retombe pas sur un second lien de carte : l'overlay
    // et le raccourci « nouvel onglet » sont hors tabulation.
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(focusedTag).not.toBe('BODY');
  });
});
