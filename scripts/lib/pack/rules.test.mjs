// Verrou du moteur : chaque règle V* doit échouer sur une fixture cassée.
//
// Mesuré le 2026-12-10 : aucun garde ne reliait une fiche publique au code.
// Une page peut donc annoncer un export supprimé, un compte périmé, ou un
// exemple qui importe un chemin relatif — et rester verte. Ces tests sont la
// seule raison de croire à « rien n'est inventé ».

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import { runRules, parseExports, snippetHash } from './rules.mjs';
import { CATEGORIES, KINDS, categoriesOf, isCategory, taxonomyIssues } from './taxonomy.mjs';

const DIR = mkdtempSync(path.join(tmpdir(), 'qoe-pack-'));
after(() => rmSync(DIR, { recursive: true, force: true }));

let counter = 0;
function file(content) {
  const target = path.join(DIR, `fixture-${++counter}.tsx`);
  writeFileSync(target, content);
  return target;
}

/** Une entrée valide : les tests ne cassent qu'un champ à la fois. */
function entry(extra = {}) {
  return {
    id: 'button',
    kind: 'primitive',
    category: 'actions',
    status: 'stable',
    title: 'Bouton',
    path: file('export const Button = 1;\nexport function buttonClasses() {}\n'),
    import: '@qoe/ui/button',
    exports: ['Button', 'buttonClasses'],
    examples: ['basic'],
    related: [],
    aliases: [],
    ...extra,
  };
}

function pack(extra = {}) {
  return {
    mode: 'internal',
    privateManifest: false,
    modules: [],
    entries: [entry()],
    specifiers: ['@qoe/ui/button'],
    exampleFiles: { basic: "import { Button } from '@qoe/ui/button';" },
    projects: [],
    snippets: [],
    prose: [],
    ...extra,
  };
}

const rule = (result, id) => result.results.find((r) => r.id === id);

describe('taxonomie du pack', () => {
  it('la grille elle-même est saine', () => {
    assert.deepEqual(taxonomyIssues(), []);
  });

  it('un type sans catégorie serait une grille trouée', () => {
    for (const kind of KINDS) {
      if (kind === 'project') continue;
      assert.ok(categoriesOf(kind).length > 0, `${kind} n'a aucune catégorie`);
    }
  });

  it('la casse compte : « Inputs » n’est pas une catégorie', () => {
    assert.equal(isCategory('primitive', 'inputs'), true);
    assert.equal(isCategory('primitive', 'Inputs'), false);
    assert.equal(isCategory('primitive', 'champs'), false);
    assert.equal(isCategory('block', 'inputs'), false);
  });

  it('un type inconnu ne rend aucune catégorie', () => {
    assert.deepEqual(CATEGORIES.inconnu, undefined);
  });
});

describe('lecture des exports', () => {
  it('lit les déclarations, les défauts et les accolades', () => {
    const names = parseExports(
      [
        'export const Button = 1;',
        'export function buttonClasses() {}',
        'export default function App() {}',
        'export { a as b, c };',
        'const notExported = 1;',
      ].join('\n')
    );
    assert.deepEqual(names.sort(), ['App', 'Button', 'b', 'buttonClasses', 'c'].sort());
  });
});

describe('règles V1..V12', () => {
  it('un pack valide passe', () => {
    const result = runRules(pack());
    assert.equal(result.ok, true, JSON.stringify(result.violations));
    assert.equal(result.violations.length, 0);
    assert.equal(result.results.length, 12);
  });

  it('V1 — un module sans entrée est une fiche manquante', () => {
    const result = runRules(pack({ modules: [{ id: 'toast', path: '/x', entryId: null }] }));
    assert.equal(rule(result, 'V1').violations.length, 1);
    assert.equal(result.ok, false);
  });

  it('V2 — une entrée n’annonce pas un export absent', () => {
    const result = runRules(pack({ entries: [entry({ exports: ['Button', 'Nope'] })] }));
    assert.match(rule(result, 'V2').violations[0].message, /Nope/);
  });

  it('V3 — la catégorie doit venir de l’enum', () => {
    const result = runRules(pack({ entries: [entry({ category: 'Inputs' })] }));
    assert.match(rule(result, 'V3').violations[0].message, /Inputs/);
  });

  it('V4 — une fiche stable sans exemple est refusée', () => {
    const result = runRules(pack({ entries: [entry({ examples: [] })] }));
    assert.equal(rule(result, 'V4').violations.length, 1);
  });

  it('V4 — une fiche beta peut attendre son exemple', () => {
    const result = runRules(pack({ entries: [entry({ status: 'beta', examples: [] })] }));
    assert.equal(rule(result, 'V4').violations.length, 0);
  });

  it('V5 — un exemple relatif ne prouve pas le spécifieur public', () => {
    const result = runRules(
      pack({ exampleFiles: { basic: "import { Button } from '../../src/button';" } })
    );
    assert.match(rule(result, 'V5').violations[0].message, /@qoe\/ui\/button/);
  });

  it('V6 — un exemple annoncé mais absent est cassé', () => {
    const result = runRules(pack({ exampleFiles: {} }));
    assert.match(rule(result, 'V6').violations[0].message, /introuvable/);
  });

  it('V7 — le snippet est le fichier, pas une copie', () => {
    const target = file('ligne 1\nligne 2\n');
    const good = {
      file: target,
      startLine: 1,
      endLine: 2,
      sha256: snippetHash('ligne 1\nligne 2'),
    };
    assert.equal(runRules(pack({ snippets: [good] })).ok, true);

    const stale = { ...good, sha256: snippetHash('ligne 1\nligne 2\nligne 3') };
    const result = runRules(pack({ snippets: [stale] }));
    assert.match(rule(result, 'V7').violations[0].message, /hash/);
  });

  it('V7 — un snippet sans fichier est cassé', () => {
    const result = runRules(
      pack({ snippets: [{ file: '/nope.tsx', startLine: 1, endLine: 2, sha256: 'x' }] })
    );
    assert.match(rule(result, 'V7').violations[0].message, /introuvable/);
  });

  it('V8 — un compte tapé dans la prose est refusé', () => {
    const result = runRules(pack({ prose: ['Le pack fournit 214 usages en production.'] }));
    assert.match(rule(result, 'V8').violations[0].message, /214 usages/);
  });

  it('V8 — une phrase sans compte passe', () => {
    const result = runRules(pack({ prose: ['Un bouton, trois densités.'] }));
    assert.equal(rule(result, 'V8').violations.length, 0);
  });

  it('V9 — un import affiché doit exister dans les exports', () => {
    const result = runRules(pack({ specifiers: ['@qoe/ui/button-group'] }));
    assert.match(rule(result, 'V9').violations[0].message, /@qoe\/ui\/button/);
  });

  it('V10 — un id lié inconnu casse la navigation', () => {
    const result = runRules(pack({ entries: [entry({ related: ['ghost'] })] }));
    assert.match(rule(result, 'V10').violations[0].message, /ghost/);
  });

  it('V10 — un alias déjà pris casse les redirections', () => {
    const entries = [
      entry(),
      entry({ id: 'pressable', path: file('export const P = 1;'), aliases: ['button'] }),
    ];
    const result = runRules(pack({ entries }));
    assert.match(rule(result, 'V10').violations[0].message, /alias/);
  });

  it('V10 — un projet ne cite que des composants connus', () => {
    const result = runRules(pack({ projects: [{ slug: 'journal', uiUsed: ['ghost'] }] }));
    assert.match(rule(result, 'V10').violations[0].message, /ghost/);
  });

  it('V11 — le registre note un commit valide', () => {
    const sha = 'a'.repeat(40);
    assert.equal(runRules(pack({ registrySha: sha })).ok, true);
    assert.match(
      rule(runRules(pack({ registrySha: 'abc' })), 'V11').violations[0].message,
      /invalide/
    );
  });

  it('V11 — un commit plus récent suffit : seul `--check` compare le contenu', () => {
    // Le registre est commité : son `sourceCommit` est forcément celui du
    // parent. Exiger l'égalité avec HEAD ferait échouer chaque commit.
    const sha = 'a'.repeat(40);
    assert.equal(runRules(pack({ registrySha: sha, headSha: 'b'.repeat(40) })).ok, true);
    assert.match(
      rule(runRules(pack({ registrySha: sha, headSha: 'b'.repeat(40), requireHead: true })), 'V11')
        .violations[0].message,
      /HEAD/
    );
  });

  it('V12 — en public, un manifeste privé est refusé', () => {
    const result = runRules(pack({ mode: 'public', privateManifest: true }));
    assert.match(rule(result, 'V12').violations[0].message, /private/);
  });

  it('V12 — en public, un module hérité est refusé', () => {
    const result = runRules(
      pack({
        mode: 'public',
        entries: [entry({ path: 'packages/ui/src/ui/toast.tsx', category: 'feedback' })],
      })
    );
    assert.match(rule(result, 'V12').violations[0].message, /hérité/);
  });

  it('V12 — en public, un exemple ne tire pas du code d’application', () => {
    const result = runRules(
      pack({
        mode: 'public',
        exampleFiles: {
          basic: "import { Button } from '@qoe/ui/button';\nimport x from '../../../apps/core/x';",
        },
      })
    );
    assert.match(rule(result, 'V12').violations[0].message, /interne/);
  });

  it('V12 — c’est l’extrait affiché qui compte, pas le fichier hôte', () => {
    const result = runRules(
      pack({
        mode: 'public',
        exampleFiles: {
          basic:
            "import { Button } from '@qoe/ui/button';\nimport x from '../sibling';\n<Button>OK</Button>",
        },
        exampleSnippets: { basic: '<Button>OK</Button>' },
      })
    );
    assert.equal(rule(result, 'V12').violations.length, 0);
  });

  it('V12 — un extrait qui importe apps/ reste refusé', () => {
    const result = runRules(
      pack({
        mode: 'public',
        exampleSnippets: { basic: "import x from 'apps/core/x';" },
      })
    );
    assert.match(rule(result, 'V12').violations[0].message, /interne/);
  });

  it('V12 — en interne, l’héritage reste toléré', () => {
    const result = runRules(
      pack({
        mode: 'internal',
        entries: [
          entry({
            path: 'packages/ui/src/ui/toast.tsx',
            category: 'feedback',
            status: 'legacy',
            examples: [],
          }),
        ],
      })
    );
    assert.equal(rule(result, 'V12').violations.length, 0);
  });
});
