// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { AnnotationMark } from '../../extensions/AnnotationMark';
import {
  convertPastedAnnotationInTr,
  findPastedAnnotations,
  hasPastedAnnotationSyntax,
} from '../pasted-annotations';

let editor: Editor | null = null;

function createEditor(content: string) {
  editor = new Editor({
    extensions: [StarterKit, Link, AnnotationMark],
    content,
    element: document.createElement('div'),
  });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('pasted-annotations', () => {
  it('reconnaît les syntaxes explicites ==Texte==[Note] et [[Texte|Note]] ainsi que {Texte}(Note) strict', () => {
    expect(hasPastedAnnotationSyntax('Un ==passage==[Ma note] ici')).toBe(true);
    expect(hasPastedAnnotationSyntax('Un [[passage|Ma note]] ici')).toBe(true);
    expect(hasPastedAnnotationSyntax('Un {passage}(Ma note) ici')).toBe(true);
    // Faux positifs courants évités :
    expect(hasPastedAnnotationSyntax('Un {bloc} (parenthèse séparée)')).toBe(false);
    expect(hasPastedAnnotationSyntax('Des [crochets] et (parenthèses) simples')).toBe(false);
    expect(hasPastedAnnotationSyntax('[un lien](https://qoe.fi)')).toBe(false);
  });

  it('extrait uniquement dans la plage [minPos, maxPos] et ignore code/liens/annotations existantes', () => {
    const instance = createEditor(
      [
        '<p>Avant ==hors plage==[Ignorée].</p>',
        '<p>Collé : ==premier mot==[Note 1] et [[second mot|Note 2]] et {troisième}(Note 3).</p>',
        '<p><code>==code==[Ignoré]</code> <a href="https://qoe.fi">==lien==[Ignoré]</a> <mark data-annotation-note="déjà">==déjà==[Ignoré]</mark></p>',
        '<pre><code>[[bloc code|Ignoré]]</code></pre>',
      ].join('')
    );

    const doc = instance.state.doc;
    // On cible uniquement à partir du 2e paragraphe.
    const firstParaSize = doc.child(0).nodeSize;
    const matches = findPastedAnnotations(doc, firstParaSize, doc.content.size);

    expect(matches.map((m) => [m.syntax, m.targetText, m.noteText])).toEqual([
      ['highlight', 'premier mot', 'Note 1'],
      ['wiki', 'second mot', 'Note 2'],
      ['braces', 'troisième', 'Note 3'],
    ]);
  });

  it('convertit les annotations de la fin vers le début en préservant les marques inline', () => {
    const instance = createEditor(
      '<p>Texte ==<strong>important</strong>==[Note A] et [[suite|Note B]].</p>'
    );
    const matches = findPastedAnnotations(instance.state.doc);
    expect(matches).toHaveLength(2);

    const markType = instance.state.schema.marks.annotationMark;
    const tr = instance.state.tr;
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      convertPastedAnnotationInTr(tr, markType, matches[i]);
    }
    instance.view.dispatch(tr);

    const html = instance.getHTML();
    expect(html).toContain('data-annotation-note="Note A"');
    expect(html).toContain('data-annotation-note="Note B"');
    expect(html).toMatch(
      /<strong><mark[^>]*data-annotation-note="Note A"[^>]*>important<\/mark><\/strong>/
    );
    expect(html).not.toContain('==');
    expect(html).not.toContain('[[');
  });
});
