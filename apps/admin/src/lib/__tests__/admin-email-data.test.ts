// =====================================================================
// 🧪 admin-email-data — lecture honnête (données normalisées ou illisible)
// =====================================================================

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ goFetch: vi.fn() }));

vi.mock('@qoe/sdk/actions/utils/go-client', () => ({ goFetch: mocks.goFetch }));

import { getAdminEmailHealth, getAdminEmailSuppressions } from '../admin-email-data';

describe('admin-email-data', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('normalise la synthèse santé e-mail', async () => {
    mocks.goFetch.mockResolvedValue({
      windowDays: 30,
      sent: 120,
      hardBounces: 3,
      softBounces: 1,
      complaints: 1,
      bounceRate: 0.032,
      complaintRate: 0.008,
      bounceThreshold: 0.02,
      complaintThreshold: 0.001,
      bounceAlert: 'critical',
      complaintAlert: 'critical',
      pausedSubscribers: 4,
      suppressedAddresses: 7,
      suppressedRows: 9,
      clicks: 12,
      clickedEmails: 5,
      topLinks: [
        { url: 'https://exemple.test/a', clicks: 8, uniqueRecipients: 4 },
        { url: 'https://exemple.test/b', clicks: 4, uniqueRecipients: 3 },
      ],
    });
    const read = await getAdminEmailHealth();
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.data).toMatchObject({
        sent: 120,
        hardBounces: 3,
        softBounces: 1,
        complaints: 1,
        bounceAlert: 'critical',
        pausedSubscribers: 4,
        suppressedAddresses: 7,
        suppressedRows: 9,
        clicks: 12,
        clickedEmails: 5,
        topLinks: [
          { url: 'https://exemple.test/a', clicks: 8, uniqueRecipients: 4 },
          { url: 'https://exemple.test/b', clicks: 4, uniqueRecipients: 3 },
        ],
      });
    }
    expect(mocks.goFetch).toHaveBeenCalledWith('/v1/admin/email-health');
  });

  it('déclare la lecture illisible sans inventer de zéros', async () => {
    mocks.goFetch.mockRejectedValue(new Error('API down'));
    const read = await getAdminEmailHealth();
    expect(read).toEqual({ ok: false });
  });

  it('liste les suppressions avec filtre encodé', async () => {
    mocks.goFetch.mockResolvedValue({
      items: [
        {
          id: 's1',
          email: 'lecteur@example.test',
          scope: 'global',
          reason: 'hard_bounce',
          source: 'resend',
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      total: 1,
    });
    const read = await getAdminEmailSuppressions('lecteur@');
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.data.total).toBe(1);
      expect(read.data.items[0]).toMatchObject({
        id: 's1',
        email: 'lecteur@example.test',
        scope: 'global',
        publisherId: '',
        publisherName: '',
        reason: 'hard_bounce',
      });
    }
    expect(mocks.goFetch).toHaveBeenCalledWith(
      '/v1/admin/email-health/suppressions?limit=200&q=lecteur%40'
    );
  });

  it('rend la liste illisible comme telle', async () => {
    mocks.goFetch.mockRejectedValue(new Error('boom'));
    const read = await getAdminEmailSuppressions();
    expect(read).toEqual({ ok: false });
  });
});
