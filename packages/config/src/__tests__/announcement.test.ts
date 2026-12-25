import { describe, expect, it, vi } from 'vitest';
import {
  fetchPublicAnnouncement,
  formatAnnouncementDate,
  isSafeAnnouncementLink,
  parsePublicAnnouncement,
  resolveAnnouncementLink,
} from '../announcement';

describe('announcement — lecture publique défensive', () => {
  it('accepte une annonce complète et normalise sa date', () => {
    const parsed = parsePublicAnnouncement({
      id: 'ann_1',
      message: 'Maintenance ce soir',
      type: 'warning',
      linkUrl: '/quoi-de-neuf',
      linkText: 'Détails',
      publishedAt: '2026-12-24T10:00:00Z',
    });
    expect(parsed).toEqual({
      id: 'ann_1',
      message: 'Maintenance ce soir',
      type: 'warning',
      linkUrl: '/quoi-de-neuf',
      linkText: 'Détails',
      publishedAt: '2026-12-24',
    });
  });

  it('refuse une charge absente ou sans identifiant/message', () => {
    expect(parsePublicAnnouncement(null)).toBeNull();
    expect(parsePublicAnnouncement([])).toBeNull();
    expect(parsePublicAnnouncement({ id: 'ann_1', message: '   ' })).toBeNull();
    expect(parsePublicAnnouncement({ id: '', message: 'Texte' })).toBeNull();
  });

  it('retire un lien dangereux mais garde le message', () => {
    const parsed = parsePublicAnnouncement({
      id: 'ann_2',
      message: 'Alerte',
      type: 'critical',
      linkUrl: 'javascript:alert(1)',
      linkText: 'Cliquez',
    });
    expect(parsed).toEqual({ id: 'ann_2', message: 'Alerte', type: 'critical' });
  });

  it('replace un type inconnu par promo et ignore une date illisible', () => {
    const parsed = parsePublicAnnouncement({
      id: 'ann_3',
      message: 'Nouveauté',
      type: 'inconnu',
      publishedAt: 'demain',
    });
    expect(parsed).toEqual({ id: 'ann_3', message: 'Nouveauté', type: 'promo' });
  });

  it('reconnaît les liens internes et http(s), refuse les autres schémas', () => {
    expect(isSafeAnnouncementLink('/quoi-de-neuf')).toBe(true);
    expect(isSafeAnnouncementLink('https://qoe.fi/statut')).toBe(true);
    expect(isSafeAnnouncementLink('//evil.example')).toBe(false);
    expect(isSafeAnnouncementLink('javascript:alert(1)')).toBe(false);
    expect(isSafeAnnouncementLink('data:text/html,x')).toBe(false);
  });

  it('ne lève jamais : panne réseau ou absence d’URL API donnent null', async () => {
    const failingFetch = vi.fn().mockRejectedValue(new Error('network down'));
    expect(
      await fetchPublicAnnouncement({ apiUrl: 'https://api.test', fetchImpl: failingFetch })
    ).toBeNull();
    expect(await fetchPublicAnnouncement({ apiUrl: '   ' })).toBeNull();
  });

  it('lit la réponse 200 de l’API et transmet un signal de timeout', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'ann_4', message: 'Bonjour', type: 'info' }),
    });
    const parsed = await fetchPublicAnnouncement({
      apiUrl: 'https://api.test/',
      fetchImpl,
    });
    expect(parsed).toEqual({ id: 'ann_4', message: 'Bonjour', type: 'info' });
    const [url, init] = fetchImpl.mock.calls[0] as [
      string,
      { cache?: string; signal?: AbortSignal },
    ];
    expect(url).toBe('https://api.test/v1/home/announcement');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('renvoie null sur une réponse non-OK', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, json: async () => null });
    expect(await fetchPublicAnnouncement({ apiUrl: 'https://api.test', fetchImpl })).toBeNull();
  });

  it('renvoie les incidents vers /statut et les nouveautés vers /quoi-de-neuf', () => {
    expect(resolveAnnouncementLink({ type: 'promo' })).toBe('/quoi-de-neuf');
    expect(resolveAnnouncementLink({ type: 'info' })).toBe('/quoi-de-neuf');
    expect(resolveAnnouncementLink({ type: 'warning' })).toBe('/statut');
    expect(resolveAnnouncementLink({ type: 'critical' })).toBe('/statut');
    expect(resolveAnnouncementLink({ type: 'critical', linkUrl: '/support' })).toBe('/support');
    expect(resolveAnnouncementLink({ type: 'critical', linkUrl: 'javascript:alert(1)' })).toBe(
      '/statut'
    );
    expect(
      resolveAnnouncementLink({
        type: 'warning',
        landingUrl: 'https://hi.qoe.fi/',
      })
    ).toBe('https://hi.qoe.fi/statut');
    expect(
      resolveAnnouncementLink({
        type: 'promo',
        landingUrl: 'https://hi.qoe.fi',
      })
    ).toBe('https://hi.qoe.fi/quoi-de-neuf');
  });

  it('formate la date d’annonce de façon déterministe', () => {
    expect(formatAnnouncementDate('2026-12-24', 'fr')).toMatch(/24.*déc.*2026/i);
    expect(formatAnnouncementDate('2026-12-24', 'en')).toBe('24 Dec 2026');
    expect(formatAnnouncementDate('demain', 'fr')).toBeNull();
    expect(formatAnnouncementDate(undefined, 'fr')).toBeNull();
  });
});
