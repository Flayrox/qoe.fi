import { expect, test, type Page } from '@playwright/test';

/**
 * Parcours clavier du tiroir tenant, sur le composant réel.
 *
 * Ce qui est prouvé ici n'existe pas en jsdom : le focus qui entre vraiment
 * dans le tiroir à l'ouverture, l'ordre de tabulation tel que le navigateur
 * le calcule, l'activation par Entrée/Espace, Échap qui ferme, et le focus
 * rendu au déclencheur. Le tiroir n'a pas de voile : il reste non modal, donc
 * on ne prétend pas piéger le focus — on vérifie que chaque entrée est
 * atteignable et activable, dans un ordre qui suit le DOM.
 */
const drawer = (page: Page) => page.locator('#craft-sidebar-drawer');
const trigger = (page: Page) => page.getByRole('button', { name: 'Ouvrir le sommaire' });

const ENTRY_LABELS = [
  'Accueil',
  'Le carnet des marées',
  'Une maison en pierre sèche',
  'Chapitre sans lien',
];

async function openWithKeyboard(page: Page) {
  await page.goto('/?case=tenant-drawer');
  await expect(page.locator('html[data-bench-ready="true"]')).toHaveCount(1);
  await trigger(page).focus();
  await expect(trigger(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(drawer(page)).toHaveAttribute('data-open', 'true');
}

const focusedText = (page: Page) =>
  page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');

test.describe('Tiroir tenant — navigation au clavier', () => {
  test('le tiroir est un dialogue nommé, ouvert au clavier, focus dans la première entrée', async ({
    page,
  }) => {
    await openWithKeyboard(page);

    await expect(page.getByRole('dialog', { name: 'Sommaire du carnet' })).toHaveCount(1);
    await expect(drawer(page)).toHaveAttribute('aria-hidden', 'false');
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger(page)).toHaveAttribute('aria-controls', 'craft-sidebar-drawer');

    await expect.poll(() => focusedText(page)).toBe('Accueil');
    // Le panneau lui-même n'est pas un arrêt de tabulation : le focus va à la
    // première entrée, pas au conteneur.
    await expect(drawer(page)).toHaveAttribute('tabindex', '-1');
  });

  test('la géométrie du panneau ne bouge pas', async ({ page }) => {
    // Le titre lisible par les lecteurs d'écran est `sr-only` (position
    // absolue) et la liste est passée de `div` à `nav` : ce test fige la
    // boîte réelle pour prouver qu'aucun de ces changements de sémantique
    // n'a déplacé un pixel. Viewport par défaut (1280 px) : `sm:left-10` =
    // 40 px et `sm:w-[260px]` = 260 px, panneau pleine hauteur.
    await openWithKeyboard(page);

    // Le panneau glisse en 300 ms : on attend la fin de la transition, sinon on
    // mesure un `translate-x` intermédiaire.
    await expect
      .poll(async () => (await drawer(page).boundingBox())?.x, { timeout: 5_000 })
      .toBe(40);

    const box = await drawer(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBe(40);
    expect(box!.y).toBe(0);
    expect(box!.width).toBe(260);
    expect(box!.height).toBe(page.viewportSize()!.height);

    const entry = await page.getByRole('link', { name: 'Accueil' }).boundingBox();
    expect(entry!.height).toBe(24);
  });

  test('Tab parcourt les entrées dans l’ordre du sommaire', async ({ page }) => {
    await openWithKeyboard(page);

    const order: string[] = [await focusedText(page)];
    for (let step = 1; step < ENTRY_LABELS.length; step += 1) {
      await page.keyboard.press('Tab');
      order.push(await focusedText(page));
    }

    expect(order).toEqual(ENTRY_LABELS);
  });

  test('Entrée active un lien sans recharger, Espace active un chapitre sans lien', async ({
    page,
  }) => {
    await openWithKeyboard(page);
    const urlBefore = page.url();

    await page.getByRole('link', { name: 'Le carnet des marées' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__drawerSelectCount ?? 0)).toBe(1);
    expect(await page.evaluate(() => window.__drawerSelected)).toBe('Le carnet des marées');
    expect(page.url()).toBe(urlBefore);

    await page.getByRole('button', { name: 'Chapitre sans lien' }).focus();
    await page.keyboard.press('Space');
    await expect.poll(() => page.evaluate(() => window.__drawerSelectCount ?? 0)).toBe(2);
    expect(await page.evaluate(() => window.__drawerSelected)).toBe('Chapitre sans lien');
  });

  test('l’entrée active est annoncée courante', async ({ page }) => {
    await openWithKeyboard(page);

    await expect(page.getByRole('link', { name: 'Accueil' })).not.toHaveAttribute(
      'aria-current',
      'page'
    );
    await expect(page.getByRole('link', { name: 'Une maison en pierre sèche' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  test('Échap ferme et rend le focus au déclencheur', async ({ page }) => {
    await openWithKeyboard(page);

    await page.keyboard.press('Escape');

    await expect(drawer(page)).toHaveAttribute('data-open', 'false');
    await expect(drawer(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(drawer(page)).toHaveAttribute('inert', '');
    await expect(trigger(page)).toBeFocused();
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('fermé, le sommaire ne prend aucun arrêt de tabulation', async ({ page }) => {
    await page.goto('/?case=tenant-drawer');
    await expect(page.locator('html[data-bench-ready="true"]')).toHaveCount(1);

    await trigger(page).focus();
    await page.keyboard.press('Tab');

    const landedInDrawer = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('#craft-sidebar-drawer'))
    );
    expect(landedInDrawer).toBe(false);
  });
});
