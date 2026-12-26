import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QoeApiClient } from '../client';

// Contrat d'URL de toutes les méthodes publiques du client : chaque entrée
// appelle la méthode avec des args minimaux et vérifie le chemin + la
// méthode HTTP réellement envoyés. Détecte immédiatement une faute de
// frappe dans un path ou une bascule GET/POST involontaire.
const mockFetch = vi.fn();

function ok(body: unknown) {
  return { ok: true, status: 200, statusText: 'OK', json: async () => body };
}

describe('QoeApiClient — contrat d’URL des méthodes', () => {
  let client: QoeApiClient;

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(ok({ data: {} }));
    client = new QoeApiClient({ baseUrl: 'https://api.qoe.fi' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function expectCall(
    run: () => Promise<unknown>,
    expectedPath: string,
    expectedMethod = 'GET'
  ) {
    await run();
    const [url, init] = mockFetch.mock.calls.at(-1)!;
    const path = (url as string).replace('https://api.qoe.fi', '');
    expect(path, `path pour ${String(init?.method ?? 'GET')}`).toBe(expectedPath);
    expect(init?.method ?? 'GET').toBe(expectedMethod);
  }

  it('feed & contenu', async () => {
    await expectCall(() => client.getFeed(), '/v1/feed');
    await expectCall(() => client.getTrendingFeed({ limit: 5 }), '/v1/feed/trending?limit=5');
    await expectCall(() => client.getFeedArticles({ cursor: 'c' }), '/v1/feed/articles?cursor=c');
    await expectCall(() => client.getThread('t1'), '/v1/posts/t1/thread');
    await expectCall(() => client.getThought('t1'), '/v1/posts/t1');
    await expectCall(() => client.createThought('coucou', { tags: ['x'] }), '/v1/posts', 'POST');
    await expectCall(
      () => client.createThought('citation', { quotedArticleId: 'a1', quotedExcerpt: 'extrait' }),
      '/v1/posts',
      'POST'
    );
    await expectCall(() => client.replyToThought('t1', 'réponse'), '/v1/posts/t1/reply', 'POST');
    await expectCall(() => client.getPostLikes('t1'), '/v1/posts/t1/likes');
    await expectCall(() => client.getPostReposts('t1'), '/v1/posts/t1/reposts');
    await expectCall(() => client.getPostQuotes('t1'), '/v1/posts/t1/quotes');
  });

  it('commentaires, consentement, demandes d’abonnement et légal', async () => {
    await expectCall(
      () => client.getArticleComments('a1', { limit: 10, cursor: 'c' }),
      '/v1/articles/a1/comments?cursor=c&limit=10'
    );
    await expectCall(
      () => client.postArticleComment('a1', 'bonjour', 'p1'),
      '/v1/articles/a1/comments',
      'POST'
    );
    await expectCall(() => client.deleteArticleComment('c1'), '/v1/articles/comments/c1', 'DELETE');
    await expectCall(() => client.getPostReplies('c1'), '/v1/posts/c1/replies?scope=children');
    await expectCall(() => client.getConsentPreferences(), '/v1/settings/consent');
    await expectCall(
      () => client.updateConsentPreferences({ analytics: false, version: '1' }),
      '/v1/settings/consent',
      'PATCH'
    );
    await expectCall(() => client.getFollowRequests(), '/v1/me/follow-requests');
    await expectCall(
      () => client.acceptFollowRequest('r1'),
      '/v1/me/follow-requests/r1/accept',
      'POST'
    );
    await expectCall(
      () => client.rejectFollowRequest('r1'),
      '/v1/me/follow-requests/r1/reject',
      'POST'
    );
    await expectCall(
      () =>
        client.recordReadingSession({ articleId: 'a1', status: 'READ_PARTIAL', dwellSeconds: 12 }),
      '/v1/tracking/reading-session',
      'POST'
    );
    await expectCall(() => client.getLegalDocuments('fr'), '/v1/legal?locale=fr');
    await expectCall(() => client.getLegalDocument('cookies', 'fr'), '/v1/legal/cookies?locale=fr');
  });

  it('modération & signalements', async () => {
    await expectCall(() => client.toggleBlockUser('u1'), '/v1/users/u1/block', 'POST');
    await expectCall(() => client.toggleMuteUser('u1'), '/v1/users/u1/mute', 'POST');
    await expectCall(
      () => client.createReport({ targetId: 't1', targetType: 'thought', reason: 'spam' }),
      '/v1/reports',
      'POST'
    );
  });

  it('engagements (like, repost, poll, bookmark, suppression, pin)', async () => {
    await expectCall(() => client.toggleLike('t1'), '/v1/posts/t1/like', 'POST');
    await expectCall(() => client.toggleRepost('t1'), '/v1/posts/t1/repost', 'POST');
    await expectCall(() => client.votePoll('t1', 'opt2'), '/v1/posts/t1/poll/vote', 'POST');
    await expectCall(() => client.unvotePoll('t1'), '/v1/posts/t1/poll/unvote', 'POST');
    await expectCall(() => client.toggleBookmark('a1', 'article'), '/v1/posts/a1/bookmark', 'POST');
    await expectCall(() => client.deleteThought('t1'), '/v1/posts/t1', 'DELETE');
    await expectCall(() => client.togglePin('t1'), '/v1/posts/t1/pin', 'POST');
  });

  it('recherche & notifications', async () => {
    await expectCall(() => client.searchArticles('qoe'), '/search/articles?q=qoe');
    await expectCall(
      () =>
        client.searchArticles('qoe', {
          categoryId: 'cat1',
          language: 'fr',
          sort: 'recent',
        }),
      '/search/articles?q=qoe&categoryId=cat1&language=fr&sort=recent'
    );
    await expectCall(() => client.getArticleSearchCategories(), '/search/articles/categories');
    await expectCall(() => client.searchThoughts('qoe'), '/search/thoughts?q=qoe');
    await expectCall(() => client.searchUsers('qoe'), '/v1/users/search?q=qoe');
    await expectCall(() => client.getDiscover(), '/v1/discover');
    await expectCall(
      () => client.getNotifications({ filter: 'unread' }),
      '/v1/notifications?filter=unread'
    );
    await expectCall(() => client.getUnreadNotificationCount(), '/v1/notifications/unread-count');
    await expectCall(
      () => client.markNotificationsRead(['n1', 'n2']),
      '/v1/notifications/read',
      'POST'
    );
    await expectCall(() => client.markNotificationsRead(), '/v1/notifications/read', 'POST');
  });

  it('profils & social graph', async () => {
    await expectCall(() => client.getMyProfile(), '/v1/users/me');
    await expectCall(() => client.getUserProfile('alice'), '/v1/users/alice');
    await expectCall(() => client.getProfileArticles('alice'), '/v1/users/alice/articles');
    await expectCall(() => client.getUserPosts('alice'), '/v1/users/alice/posts');
    await expectCall(() => client.getUserFollowers('alice'), '/v1/users/alice/followers');
    await expectCall(() => client.getUserFollowing('alice'), '/v1/users/alice/following');
    await expectCall(
      () => client.toggleFollowUser('pub1'),
      // ⚠️ Quirk du contrat actuel : l'arg s'appelle publisherId mais
      // la route réelle est /v1/users/{id}/follow.
      '/v1/users/pub1/follow',
      'POST'
    );
  });

  it('articles & surlignages', async () => {
    await expectCall(
      () => client.getArticle('mon-slug', 'pub1'),
      '/v1/articles/mon-slug?publisherId=pub1'
    );
    await expectCall(() => client.getArticleByShortCode('81083'), '/v1/articles/short/81083');
    await expectCall(() => client.getSimilarArticles('a1'), '/v1/articles/a1/similar?limit=6');
    await expectCall(() => client.getBookmarks(), '/v1/bookmarks');
    await expectCall(() => client.getMyHighlights(), '/v1/me/highlights');
    await expectCall(() => client.getMyReadingHistory(), '/v1/me/reading-history');
    await expectCall(
      () => client.getMyReadingHistory({ days: 7 }),
      '/v1/me/reading-history?days=7'
    );
    await expectCall(() => client.getArticleHighlights('a1'), '/v1/articles/a1/highlights');
    await expectCall(
      () => client.createHighlight('a1', { text: 'extrait' }),
      '/v1/articles/a1/highlights',
      'POST'
    );
    await expectCall(
      () => client.createHighlight('a1', { text: 'extrait', quoteOrdinal: 3 }),
      '/v1/articles/a1/highlights',
      'POST'
    );
    await expectCall(() => client.deleteHighlight('h1'), '/v1/highlights/h1', 'DELETE');
    await expectCall(
      () => client.updateHighlight('h1', { isPublic: true }),
      '/v1/highlights/h1',
      'PATCH'
    );
    await expectCall(
      () => client.updateHighlight('h1', { note: 'note mise à jour', isPublic: false }),
      '/v1/highlights/h1',
      'PATCH'
    );
    await expectCall(() => client.toggleHighlightUpvote('h1'), '/v1/highlights/h1/upvote', 'POST');
    await expectCall(() => client.getHighlightComments('h1'), '/v1/highlights/h1/comments');
    await expectCall(
      () => client.createHighlightComment('h1', 'note'),
      '/v1/highlights/h1/comments',
      'POST'
    );
    await expectCall(
      () => client.deleteHighlightComment('hc1'),
      '/v1/highlights/comments/hc1',
      'DELETE'
    );
  });

  it('studio créateur : articles, agenda, audience, revenus, médias, livres', async () => {
    await expectCall(
      () => client.listStudioArticles({ publisherId: 'p1', workspaceType: 'PERSONAL' }),
      '/v1/articles?publisherId=p1&workspaceType=PERSONAL'
    );
    await expectCall(() => client.getStudioArticle('a1'), '/v1/articles/by-id/a1');
    await expectCall(() => client.getStudioCategories('p1'), '/v1/categories?publisherId=p1');
    await expectCall(
      () => client.getStudioArticleCapabilities('p1'),
      '/v1/articles/capabilities?publisherId=p1'
    );
    await expectCall(
      () => client.createArticle({ publisherId: 'p1', title: 'Titre', content: '# Corps' }),
      '/v1/articles',
      'POST'
    );
    await expectCall(
      () => client.updateArticle('a1', { title: 'Titre modifié' }),
      '/v1/articles/a1',
      'PATCH'
    );
    await expectCall(
      () => client.deleteArticle('a1', 'p1'),
      '/v1/articles/a1?activePublisherId=p1',
      'DELETE'
    );
    await expectCall(
      () => client.scheduleArticle('a1', '2027-01-10T08:00:00Z'),
      '/v1/articles/a1/schedule',
      'POST'
    );
    await expectCall(() => client.unpublishArticle('a1'), '/v1/articles/a1/unpublish', 'POST');
    await expectCall(
      () => client.discardArticleDraft('a1'),
      '/v1/articles/a1/discard-draft',
      'POST'
    );
    await expectCall(
      () => client.getAnalyticsDashboard('p1', 'PERSONAL'),
      '/v1/analytics/dashboard?publisherId=p1&workspaceType=PERSONAL'
    );
    await expectCall(() => client.getAgenda('p1'), '/v1/agenda?publisherId=p1');
    await expectCall(
      () => client.createAgendaEntry({ publisherId: 'p1', kind: 'idea', title: 'Idée' }),
      '/v1/agenda/entries',
      'POST'
    );
    await expectCall(
      () => client.updateAgendaEntry('e1', { title: 'Idée 2' }),
      '/v1/agenda/entries/e1',
      'PATCH'
    );
    await expectCall(() => client.deleteAgendaEntry('e1'), '/v1/agenda/entries/e1', 'DELETE');
    await expectCall(() => client.getBillingTiers('p1'), '/v1/billing/tiers?publisherId=p1');
    await expectCall(
      () => client.startCheckout({ plan: 'publication', publisherId: 'p1', tierId: 't1' }),
      '/v1/billing/checkout',
      'POST'
    );
    await expectCall(
      () =>
        client.createBillingTier({
          publisherId: 'p1',
          name: 'Soutien',
          monthlyPriceCents: 500,
        }),
      '/v1/billing/tiers?publisherId=p1',
      'POST'
    );
    await expectCall(
      () => client.getStripeConnectStatus('p1'),
      '/v1/billing/connect/status?publisherId=p1'
    );
    await expectCall(
      () => client.startStripeConnect('p1'),
      '/v1/billing/connect?publisherId=p1',
      'POST'
    );
    await expectCall(
      () => client.getCreatorEarnings('p1'),
      '/v1/billing/creator/earnings?publisherId=p1'
    );
    await expectCall(() => client.openBillingPortal(), '/v1/billing/portal', 'POST');
    await expectCall(
      () => client.getSubscribers('p1'),
      '/v1/analytics/audience/subscribers?publisherId=p1'
    );
    await expectCall(() => client.getNewsletterIssues('p1'), '/v1/newsletters?publisherId=p1');
    await expectCall(
      () => client.getNewsletterArticles('p1'),
      '/v1/newsletters/articles?publisherId=p1'
    );
    await expectCall(() => client.getNewsletterStats('p1'), '/v1/newsletters/stats?publisherId=p1');
    await expectCall(
      () => client.listMediaAssets({ q: 'photo', limit: 24 }),
      '/v1/media-assets?q=photo&limit=24'
    );
    await expectCall(
      () => client.getPublisherSettings('p1'),
      '/v1/settings/publisher?publisherId=p1'
    );
    await expectCall(
      () =>
        client.updatePublisherSettings({
          publisherId: 'p1',
          profile: { name: 'Qoe' },
          customDomain: 'blog.example.com',
        }),
      '/v1/settings/publisher',
      'PATCH'
    );
    await expectCall(() => client.listEbooks(), '/v1/me/ebooks');
    await expectCall(() => client.getEbook('b1'), '/v1/me/ebooks/b1');
    await expectCall(() => client.getEbookOfflinePack('b1'), '/v1/me/ebooks/b1/offline-pack');
    await expectCall(() => client.deleteEbook('b1'), '/v1/me/ebooks/b1', 'DELETE');
    await expectCall(
      () => client.registerPushToken('ExponentPushToken[x]', 'ios'),
      '/v1/me/push-tokens',
      'POST'
    );
    await expectCall(
      () => client.unregisterPushToken('ExponentPushToken[x]'),
      '/v1/me/push-tokens',
      'DELETE'
    );
  });

  it('réglages : profil, préférences, contrôles sociaux, export & sécurité', async () => {
    await expectCall(() => client.getMe(), '/v1/me');
    await expectCall(() => client.updateMyProfile({ name: 'X' }), '/v1/me/profile', 'PATCH');
    await expectCall(
      () => client.updatePublisherProfile('pub1', { heroText: 'bio' }),
      '/v1/settings/profile',
      'PATCH'
    );
    await expectCall(() => client.getUserSettings(), '/v1/settings/preferences');
    await expectCall(
      () => client.updateUserSettings({ fontScale: 100 }),
      '/v1/settings/preferences',
      'PATCH'
    );
    await expectCall(() => client.getNotificationPreferences(), '/v1/notifications/preferences');
    await expectCall(
      () => client.updateNotificationPreferences({ emailLikes: false }),
      '/v1/notifications/preferences',
      'PATCH'
    );
    await expectCall(() => client.getMutedWords(), '/v1/me/muted-words');
    await expectCall(() => client.toggleMutedWord('spoiler'), '/v1/me/muted-words', 'POST');
    await expectCall(() => client.getBlockedUsers(), '/v1/me/blocked-users');
    await expectCall(
      () => client.toggleBlockedUser('u1'),
      '/v1/me/blocked-users/u1/toggle',
      'POST'
    );
    await expectCall(() => client.getMutedUsers(), '/v1/me/muted-users');
    await expectCall(() => client.toggleMutedUser('u1'), '/v1/me/muted-users/u1/toggle', 'POST');
    await expectCall(() => client.getDeletionRequest(), '/v1/me/account-deletion-request');
    await expectCall(
      () => client.requestAccountDeletion(),
      '/v1/me/account-deletion-request',
      'POST'
    );
    await expectCall(
      () => client.cancelAccountDeletion(),
      '/v1/me/account-deletion-request',
      'DELETE'
    );
    await expectCall(() => client.exportAccountData(), '/v1/me/data-export');
    await expectCall(() => client.changePassword('old', 'new'), '/v1/me/password-change', 'POST');
    await expectCall(() => client.getSessions(), '/v1/me/sessions');
    await expectCall(() => client.revokeSession('s1'), '/v1/me/sessions/s1', 'DELETE');
    await expectCall(() => client.revokeOtherSessions(), '/v1/me/sessions/revoke-others', 'POST');
    await expectCall(() => client.revokeAllSessions(), '/v1/me/sessions/revoke-all', 'POST');
  });

  it('médias, modération, catégories, newsletters, recours et livres', async () => {
    await expectCall(() => client.deleteMediaAsset('m1'), '/v1/media-assets/m1', 'DELETE');
    await expectCall(
      () => client.hideArticleComment('c1', true),
      '/v1/articles/comments/c1/hide',
      'POST'
    );
    await expectCall(
      () => client.hideArticleComment('c1', false),
      '/v1/articles/comments/c1/hide',
      'DELETE'
    );
    await expectCall(() => client.getMediaWorkspaces(), '/v1/media/workspaces');
    await expectCall(
      () => client.createCategory({ publisherId: 'p1', name: 'Culture' }),
      '/v1/categories',
      'POST'
    );
    await expectCall(
      () => client.updateCategory('cat1', { name: 'Culture & idées' }),
      '/v1/categories/cat1',
      'PATCH'
    );
    await expectCall(() => client.deleteCategory('cat1'), '/v1/categories/cat1', 'DELETE');
    await expectCall(
      () => client.createNewsletter({ publisherId: 'p1', subject: 'Lettre' }),
      '/v1/newsletters',
      'POST'
    );
    await expectCall(
      () => client.createNewsletterDigest({ publisherId: 'p1', days: 7 }),
      '/v1/newsletters/digest',
      'POST'
    );
    await expectCall(
      () => client.updateNewsletter('n1', { subject: 'Lettre 2' }),
      '/v1/newsletters/n1',
      'PATCH'
    );
    await expectCall(() => client.deleteNewsletter('n1'), '/v1/newsletters/n1', 'DELETE');
    await expectCall(() => client.sendNewsletter('n1'), '/v1/newsletters/n1/send', 'POST');
    await expectCall(
      () => client.scheduleNewsletter('n1', '2026-12-31T09:00:00Z'),
      '/v1/newsletters/n1/schedule',
      'POST'
    );
    await expectCall(
      () => client.cancelNewsletterSchedule('n1'),
      '/v1/newsletters/n1/schedule',
      'DELETE'
    );
    await expectCall(
      () => client.createMedia({ name: 'Mon média', slug: 'mon-media' }),
      '/v1/media',
      'POST'
    );
    await expectCall(
      () =>
        client.updateMediaSettings('m1', {
          customDomain: 'monmedia.fr',
          accentColor: '#112233',
          layoutStyle: 'grid',
          fontFamily: 'serif',
          themeMode: 'dark',
        }),
      '/v1/media/m1/settings',
      'PATCH'
    );
    await expectCall(() => client.getMedia('m1'), '/v1/media/m1');
    await expectCall(
      () => client.getMediaAuditLog('m1', { limit: 20, offset: 0, category: 'api', q: 'clé' }),
      '/v1/media/m1/audit?limit=20&offset=0&category=api&q=cl%C3%A9'
    );
    await expectCall(
      () => client.inviteMediaMember('m1', '@alice', 'editor'),
      '/v1/media/m1/invites',
      'POST'
    );
    await expectCall(() => client.listPendingMediaInvites(), '/v1/media/invites/pending');
    await expectCall(() => client.acceptMediaInvite('m1'), '/v1/media/m1/join', 'POST');
    await expectCall(
      () => client.updateMediaMemberRole('m1', 'u1', 'writer'),
      '/v1/media/m1/members/u1',
      'PATCH'
    );
    await expectCall(
      () => client.updateMediaMemberPermissions('m1', 'u1', ['media:edit_any']),
      '/v1/media/m1/members/u1/permissions',
      'PATCH'
    );
    await expectCall(
      () => client.removeMediaMember('m1', 'u1'),
      '/v1/media/m1/members/u1',
      'DELETE'
    );
    await expectCall(
      () => client.createMediaInviteLink('m1', { role: 'writer', expiresInHours: 24, maxUses: 3 }),
      '/v1/media/m1/links',
      'POST'
    );
    await expectCall(() => client.listMediaInviteLinks('m1'), '/v1/media/m1/links');
    await expectCall(
      () => client.revokeMediaInviteLink('m1', 'l1'),
      '/v1/media/m1/links/l1/revoke',
      'POST'
    );
    await expectCall(() => client.getMediaInviteLinkPreview('tok'), '/v1/media/invites/link/tok');
    await expectCall(
      () => client.joinMediaInviteLink('tok'),
      '/v1/media/invites/link/tok/join',
      'POST'
    );
    await expectCall(() => client.listMediaApiKeys('m1'), '/v1/media/m1/api-keys');
    await expectCall(
      () => client.createMediaApiKey('m1', 'Bot', ['READ', 'ANALYTICS']),
      '/v1/media/m1/api-keys',
      'POST'
    );
    await expectCall(
      () => client.updateMediaApiKey('m1', 'k1', 'Bot 2'),
      '/v1/media/m1/api-keys/k1',
      'PATCH'
    );
    await expectCall(
      () => client.rotateMediaApiKey('m1', 'k1'),
      '/v1/media/m1/api-keys/k1/rotate',
      'POST'
    );
    await expectCall(
      () => client.revokeMediaApiKey('m1', 'k1'),
      '/v1/media/m1/api-keys/k1',
      'DELETE'
    );
    await expectCall(
      () => client.checkSubdomain('mon-media'),
      '/v1/settings/subdomain/check?subdomain=mon-media'
    );
    await expectCall(() => client.getAppeals({ limit: 20, offset: 0 }), '/v1/appeals?limit=20');
    await expectCall(() => client.getAppeal('a1'), '/v1/appeals/a1');
    await expectCall(
      () => client.openAppeal({ subjectType: 'user', subjectId: 'u1', message: 'Recours' }),
      '/v1/appeals',
      'POST'
    );
    await expectCall(
      () => client.addAppealMessage('a1', 'Précision'),
      '/v1/appeals/a1/messages',
      'POST'
    );
    await expectCall(
      () => client.searchThoughts('qoe', { tag: 'actu', sinceDays: 7 }),
      '/search/thoughts?q=qoe&tag=actu&sinceDays=7'
    );
    await expectCall(
      () => client.searchUsers('qoe', { limit: 30, offset: 30, verified: true }),
      '/v1/users/search?q=qoe&limit=30&offset=30&verified=true'
    );
    await expectCall(
      () => client.sendMessage('conv1', '', 'https://cdn.qoe.fi/messages/a.jpg'),
      '/v1/conversations/conv1/messages',
      'POST'
    );
    await expectCall(
      () => client.updateEbookProgress('b1', { chapter: 2, pct: 50 }),
      '/v1/me/ebooks/b1/progress',
      'PATCH'
    );
    await expectCall(
      () =>
        client.uploadEbook({
          uri: 'file:///book.epub',
          name: 'book.epub',
          mimeType: 'application/epub+zip',
        }),
      '/v1/me/ebooks',
      'POST'
    );
  });

  it('parité mobile : following articles, user replies, analytics, billing, support, collaborations, outils Studio V5', async () => {
    await expectCall(
      () => client.getFeedArticles({ cursor: '10', limit: 15, following: true }),
      '/v1/feed/articles?cursor=10&limit=15&following=1'
    );
    await expectCall(
      () => client.getUserReplies('alice', { cursor: 'cur1', limit: 20 }),
      '/v1/users/alice/replies?cursor=cur1&limit=20'
    );

    // Analytics créateur détaillés
    await expectCall(
      () => client.getCreatorAnalytics('p1', { period: '30d' }),
      '/v1/analytics/creator?publisherId=p1&period=30d'
    );
    await expectCall(
      () => client.getArticleReadingSessions('a1', { period: '7d' }),
      '/v1/analytics/reading-sessions?articleId=a1&period=7d'
    );
    await expectCall(
      () => client.getAnalyticsTopContent('p1', { limit: 10 }),
      '/v1/analytics/top-content?publisherId=p1&limit=10'
    );
    await expectCall(
      () => client.getAnalyticsAudience('p1'),
      '/v1/analytics/audience?publisherId=p1'
    );
    await expectCall(
      () => client.getAnalyticsProvenance('p1', { period: '90d' }),
      '/v1/analytics/provenance?publisherId=p1&period=90d'
    );
    await expectCall(
      () => client.getAnalyticsFinancial('p1'),
      '/v1/analytics/financial?publisherId=p1'
    );

    // Billing & abonnements lecteur
    await expectCall(() => client.getMyBilling(), '/v1/me/billing');
    await expectCall(() => client.unlockArticleWithWallet('pub1'), '/v1/me/wallet/unlock', 'POST');
    await expectCall(() => client.getMySubscriptions(), '/v1/me/subscriptions');
    await expectCall(
      () => client.getMySubscriptionStatus('pub1'),
      '/v1/me/subscriptions/status?publisherId=pub1'
    );
    await expectCall(
      () => client.subscribeMyAccount('lecteur@qoe.fi', 'pub1'),
      '/v1/me/subscriptions',
      'POST'
    );
    await expectCall(
      () => client.updateMySubscription('sub1', { receiveArticles: false }),
      '/v1/me/subscriptions/sub1',
      'PATCH'
    );
    await expectCall(
      () => client.deleteMySubscription('sub1'),
      '/v1/me/subscriptions/sub1',
      'DELETE'
    );

    // Support
    await expectCall(
      () => client.getSupportTickets({ limit: 20, offset: 0 }),
      '/v1/support/tickets?limit=20&offset=0'
    );
    await expectCall(
      () =>
        client.openSupportTicket({
          kind: 'other',
          subject: 'Besoin aide',
          message: 'Bonjour support',
        }),
      '/v1/support/tickets',
      'POST'
    );
    await expectCall(() => client.getSupportTicket('tk1'), '/v1/support/tickets/tk1');
    await expectCall(
      () => client.addSupportTicketMessage('tk1', 'Complément'),
      '/v1/support/tickets/tk1/messages',
      'POST'
    );
    await expectCall(() => client.getSupportArticles(), '/v1/support/articles');

    // Collaborations
    await expectCall(() => client.getCollaborations(), '/v1/collaborations/');
    await expectCall(
      () => client.respondCollaboration('req1', { accept: true, showOnPublicProfile: true }),
      '/v1/collaborations/req1/respond',
      'POST'
    );
    await expectCall(
      () => client.getCollaborationLinkPreview('tok123'),
      '/v1/collaborations/links/tok123'
    );
    await expectCall(
      () => client.joinCollaborationLink('tok123'),
      '/v1/collaborations/links/tok123/join',
      'POST'
    );

    // Outils Studio Vague 5 & Onboarding
    await expectCall(
      () => client.getArticlesHealth('p1', 'PERSONAL'),
      '/v1/articles/health?publisherId=p1&workspaceType=PERSONAL'
    );
    await expectCall(
      () => client.translateText({ text: 'Bonjour le monde', target: 'en' }),
      '/v1/ai/translate',
      'POST'
    );
    await expectCall(() => client.listApiKeys(), '/v1/settings/api-keys');
    await expectCall(
      () => client.createApiKey({ name: 'CLI', scopes: ['READ'] }),
      '/v1/settings/api-keys',
      'POST'
    );
    await expectCall(() => client.rotateApiKey('k1'), '/v1/settings/api-keys/k1/rotate', 'POST');
    await expectCall(() => client.revokeApiKey('k1'), '/v1/settings/api-keys/k1', 'DELETE');
    await expectCall(() => client.listWebhooks('p1'), '/v1/webhooks?publisherId=p1');
    await expectCall(
      () =>
        client.createWebhook({
          publisherId: 'p1',
          name: 'Deploy',
          url: 'https://example.com/hook',
          events: ['article.published'],
        }),
      '/v1/webhooks',
      'POST'
    );
    await expectCall(
      () => client.deleteWebhook('wh1', 'p1'),
      '/v1/webhooks/wh1?publisherId=p1',
      'DELETE'
    );
    await expectCall(
      () => client.toggleWebhook('wh1', 'p1'),
      '/v1/webhooks/wh1/toggle?publisherId=p1',
      'POST'
    );
    await expectCall(
      () => client.testWebhook('wh1', 'p1'),
      '/v1/webhooks/wh1/test?publisherId=p1',
      'POST'
    );
    await expectCall(
      () => client.listWebhookDeliveries('wh1', 'p1', { limit: 25 }),
      '/v1/webhooks/wh1/deliveries?publisherId=p1&limit=25'
    );
    await expectCall(() => client.listOAuthClients('p1'), '/v1/oauth/clients?publisherId=p1');
    await expectCall(
      () =>
        client.createOAuthClient({
          name: 'Mon App',
          redirectUris: ['https://app.example.com/cb'],
        }),
      '/v1/oauth/clients',
      'POST'
    );
    await expectCall(
      () => client.rotateOAuthClientSecret('c1'),
      '/v1/oauth/clients/c1/rotate-secret',
      'POST'
    );
    await expectCall(() => client.revokeOAuthClient('c1'), '/v1/oauth/clients/c1', 'DELETE');
    await expectCall(
      () =>
        client.submitSubscriberImport('p1', {
          source: 'substack',
          declarations: {
            noPurchased: true,
            noScraped: true,
            noUnsubscribed: true,
            suppressionListIdentified: true,
            consentPurpose: 'Newsletter',
          },
          content: 'email\nalice@example.com\n',
        }),
      '/v1/import/publishers/p1/subscribers',
      'POST'
    );
    await expectCall(() => client.listSubscriberImports(), '/v1/import/subscribers');
    await expectCall(() => client.getSubscriberImport('b1'), '/v1/import/subscribers/b1');
    await expectCall(
      () => client.listAllEbookNotes({ q: 'stoïcisme' }),
      '/v1/me/ebook-notes?q=sto%C3%AFcisme'
    );
    await expectCall(() => client.listEbookNotes('eb1'), '/v1/me/ebooks/eb1/notes');
    await expectCall(
      () =>
        client.addEbookNote('eb1', {
          chapter: 1,
          chapterTitle: 'Chapitre 1',
          excerpt: 'Citation',
          note: 'Ma note',
        }),
      '/v1/me/ebooks/eb1/notes',
      'POST'
    );
    await expectCall(
      () => client.updateEbookNote('eb1', 'n1', 'Note mise à jour'),
      '/v1/me/ebooks/eb1/notes/n1',
      'PATCH'
    );
    await expectCall(
      () => client.deleteEbookNote('eb1', 'n1'),
      '/v1/me/ebooks/eb1/notes/n1',
      'DELETE'
    );
    await expectCall(() => client.getOnboardingData(), '/v1/home/onboarding');
    await expectCall(
      () => client.completeOnboarding({ interests: ['tech'], readingLanguages: ['fr'] }),
      '/v1/me/onboarding-complete',
      'POST'
    );
  });
});
