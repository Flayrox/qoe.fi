import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Garde a11y du design system, en navigateur réel.
 *
 * Ce qui est mesuré : le composant monté, ses primitives et le vrai CSS du
 * thème — donc les couleurs, les tailles et l'ordre de focus effectifs, pas un
 * DOM simulé. Seuils : WCAG 2.1 A/AA sur les violations, plus les règles
 * `best-practice` de structure (rôles, noms, cibles) dont l'absence est un
 * vrai défaut d'usage, pas un détail de lint.
 *
 * Un composant neuf s'ajoute en deux endroits : `CASES` dans `main.tsx` et la
 * liste ci-dessous.
 */
const CASES = ['article-card', 'dialog', 'tenant-drawer'] as const;

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

const summarize = (violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']) =>
  violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map((node) => ({
      target: node.target.join(' '),
      html: node.html.slice(0, 160),
      why: node.failureSummary?.replace(/\s+/g, ' ').slice(0, 240),
    })),
  }));

for (const scenario of CASES) {
  test(`aucune violation a11y — ${scenario}`, async ({ page }) => {
    await page.goto(`/?case=${scenario}`);
    await expect(page.locator('html[data-bench-ready="true"]')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-bench-case', scenario);

    // Les surfaces repliées sont des parcours : le garde les scanne ouvertes,
    // sinon il ne mesurerait que le déclencheur.
    if (scenario === 'dialog') {
      await page.getByRole('button', { name: 'Ouvrir le dialogue' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }

    if (scenario === 'tenant-drawer') {
      await page.getByRole('button', { name: 'Ouvrir le sommaire' }).click();
      await expect(page.getByRole('dialog', { name: 'Sommaire du carnet' })).toBeVisible();
    }

    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();

    expect(summarize(results.violations)).toEqual([]);
  });
}
