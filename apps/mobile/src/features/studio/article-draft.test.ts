import { describe, expect, it } from 'vitest';

import {
  articleDraftFormsEqual,
  articleDraftKey,
  buildArticleLocalDraft,
  emptyArticleDraftForm,
  hasMeaningfulArticleDraftContent,
  isArticleDraftStale,
  parseStoredArticleDraft,
  shouldRestoreArticleDraft,
  validateArticleLocalDraft,
  type ArticleDraftForm,
  type ArticleLocalDraft,
} from './article-draft';

function form(overrides: Partial<ArticleDraftForm> = {}): ArticleDraftForm {
  return { ...emptyArticleDraftForm(), title: 'Titre', ...overrides };
}

function draft(overrides: Partial<ArticleLocalDraft> = {}): ArticleLocalDraft {
  return {
    version: 1,
    publisherId: 'pub-1',
    articleId: 'art-1',
    form: form(),
    updatedAt: 2_000,
    serverUpdatedAt: '2026-12-25T10:00:00.000Z',
    ...overrides,
  };
}

describe('brouillons locaux d’articles — logique pure', () => {
  it('construit une clé distincte par publication et par article (ou new)', () => {
    expect(articleDraftKey('pub-1', 'art-1')).toBe('qoe.studio.article.draft.v1:pub-1:art-1');
    expect(articleDraftKey('pub-1', null)).toBe('qoe.studio.article.draft.v1:pub-1:new');
    expect(articleDraftKey('pub-1', '   ')).toBe('qoe.studio.article.draft.v1:pub-1:new');
    expect(articleDraftKey('pub-2', 'art-1')).not.toBe(articleDraftKey('pub-1', 'art-1'));
  });

  it('considère vide uniquement un formulaire sans aucun contenu', () => {
    expect(hasMeaningfulArticleDraftContent(emptyArticleDraftForm())).toBe(false);
    expect(hasMeaningfulArticleDraftContent(form({ title: '   ' }))).toBe(false);
    expect(hasMeaningfulArticleDraftContent(form({ title: '', content: 'Texte' }))).toBe(true);
    expect(
      hasMeaningfulArticleDraftContent(
        form({ title: '', content: '   ', imageUrl: 'https://x/y.jpg' })
      )
    ).toBe(true);
    expect(
      hasMeaningfulArticleDraftContent(form({ title: '', content: '   ', isPremium: true }))
    ).toBe(true);
    expect(hasMeaningfulArticleDraftContent(form({ title: '', scheduleDate: '2026-12-31' }))).toBe(
      true
    );
  });

  it('refuse de créer un brouillon local vide (n’écrase pas l’existant)', () => {
    expect(
      buildArticleLocalDraft({
        publisherId: 'pub-1',
        articleId: 'art-1',
        form: emptyArticleDraftForm(),
        now: 123,
      })
    ).toBeNull();
    expect(buildArticleLocalDraft({ publisherId: '  ', form: form(), now: 123 })).toBeNull();
  });

  it('crée un brouillon valide avec horodatage et idée d’article normalisée', () => {
    const record = buildArticleLocalDraft({
      publisherId: 'pub-1',
      articleId: null,
      form: form({ imageUrl: '  ', categoryId: 'cat-1' }),
      serverUpdatedAt: undefined,
      now: 1_234,
    });
    expect(record).not.toBeNull();
    expect(record?.articleId).toBeNull();
    expect(record?.updatedAt).toBe(1_234);
    expect(record?.serverUpdatedAt).toBeNull();
    expect(record?.form.imageUrl).toBeNull();
    expect(record?.form.categoryId).toBe('cat-1');
  });

  it('valide/parse un enregistrement stocké et rejette les entrées corrompues', () => {
    const record = draft();
    expect(parseStoredArticleDraft(JSON.stringify(record))).toEqual(record);
    expect(parseStoredArticleDraft(null)).toBeNull();
    expect(parseStoredArticleDraft('{oups')).toBeNull();
    expect(parseStoredArticleDraft(JSON.stringify({ ...record, version: 2 }))).toBeNull();
    expect(parseStoredArticleDraft(JSON.stringify({ ...record, updatedAt: 0 }))).toBeNull();
    expect(parseStoredArticleDraft(JSON.stringify({ ...record, publisherId: '' }))).toBeNull();
    expect(
      validateArticleLocalDraft({ ...record, form: { ...record.form, isPremium: 'oui' } })
    ).toBeNull();
    expect(
      parseStoredArticleDraft(JSON.stringify({ ...record, serverUpdatedAt: undefined }))
    ).toMatchObject({ serverUpdatedAt: null });
  });

  it('compare deux formulaires en normalisant les champs nullables', () => {
    expect(articleDraftFormsEqual(form(), form())).toBe(true);
    expect(
      articleDraftFormsEqual(
        form({ imageUrl: null, categoryId: null }),
        form({ imageUrl: '  ', categoryId: ' ' })
      )
    ).toBe(true);
    expect(articleDraftFormsEqual(form(), form({ content: 'différent' }))).toBe(false);
    expect(articleDraftFormsEqual(form(), form({ isPremium: true }))).toBe(false);
  });

  it('détermine la fraîcheur par rapport à la dernière sauvegarde serveur', () => {
    const serverAt = '2026-12-25T10:00:00.000Z';
    const serverMs = Date.parse(serverAt);
    // Même base serveur : le brouillon local est plus récent même si l'horloge locale est en retard.
    expect(
      isArticleDraftStale(
        draft({ serverUpdatedAt: serverAt, updatedAt: serverMs - 10_000 }),
        serverAt
      )
    ).toBe(false);
    // Le serveur a bougé après la base et le brouillon local est plus ancien → périmé.
    expect(
      isArticleDraftStale(
        draft({ serverUpdatedAt: '2026-12-24T10:00:00.000Z', updatedAt: serverMs - 5_000 }),
        serverAt
      )
    ).toBe(true);
    // Le brouillon local est plus récent que la sauvegarde serveur → conservé.
    expect(
      isArticleDraftStale(
        draft({ serverUpdatedAt: '2026-12-24T10:00:00.000Z', updatedAt: serverMs + 5_000 }),
        serverAt
      )
    ).toBe(false);
    // Sans horodatage serveur exploitable, on ne jette pas le brouillon local.
    expect(isArticleDraftStale(draft(), null)).toBe(false);
    expect(isArticleDraftStale(draft(), 'date-invalide')).toBe(false);
  });

  it('restaure un brouillon local pertinent et ignore le vide, l’identique ou le périmé', () => {
    // Nouvel article : tout brouillon local non vide est restauré.
    expect(shouldRestoreArticleDraft(draft(), null)).toBe(true);
    expect(shouldRestoreArticleDraft(draft({ form: emptyArticleDraftForm() }), null)).toBe(false);
    expect(shouldRestoreArticleDraft(null, null)).toBe(false);

    const serverAt = '2026-12-25T10:00:00.000Z';
    // Formulaire identique au serveur : rien à restaurer.
    expect(
      shouldRestoreArticleDraft(draft({ form: form({ title: 'Serveur' }) }), {
        form: form({ title: 'Serveur' }),
        updatedAt: serverAt,
      })
    ).toBe(false);
    // Local différent et plus récent que le serveur : restauré.
    expect(
      shouldRestoreArticleDraft(
        draft({
          form: form({ title: 'Local modifié' }),
          serverUpdatedAt: serverAt,
          updatedAt: Date.parse(serverAt) - 1_000,
        }),
        { form: form({ title: 'Serveur' }), updatedAt: serverAt }
      )
    ).toBe(true);
    // Local différent mais serveur modifié depuis : périmé → pas restauré.
    expect(
      shouldRestoreArticleDraft(
        draft({
          form: form({ title: 'Local ancien' }),
          serverUpdatedAt: '2026-12-24T10:00:00.000Z',
          updatedAt: Date.parse(serverAt) - 60_000,
        }),
        { form: form({ title: 'Serveur' }), updatedAt: serverAt }
      )
    ).toBe(false);
    // Article sans updatedAt serveur : brouillon local différent conservé.
    expect(
      shouldRestoreArticleDraft(draft({ form: form({ title: 'Local' }) }), {
        form: form({ title: 'Serveur' }),
        updatedAt: null,
      })
    ).toBe(true);
  });
});
