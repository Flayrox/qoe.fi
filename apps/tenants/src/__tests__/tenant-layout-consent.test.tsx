// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@qoe/ui', () => ({
  CookieConsentBanner: ({ locale }: { locale: string }) => (
    <div data-testid="cookie-banner" data-locale={locale} />
  ),
  InvertedCurveBanner: ({ linkUrl }: { linkUrl?: string }) => (
    <a data-testid="announcement-banner" href={linkUrl ?? ''}>
      annonce
    </a>
  ),
  OnboardingModal: () => null,
}));

vi.mock('@qoe/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
  }),
}));

vi.mock('@qoe/auth/current-user', () => ({
  getCurrentUser: vi.fn().mockResolvedValue(null),
}));

vi.mock('@qoe/i18n/server', () => ({
  getLanguage: vi.fn().mockResolvedValue('fr'),
}));

vi.mock('@/lib/tenant-data', () => ({
  fetchTenantPublisher: vi.fn().mockResolvedValue({ id: 'pub_1', umamiWebsiteId: null }),
}));

vi.mock('@/components/AnalyticsGate', () => ({
  AnalyticsGate: () => null,
}));

vi.mock('@/lib/tenant-domain', () => ({
  normalizeTenantDomain: (domain: string) => domain,
}));

vi.mock('@/app/tenant/[domain]/onboarding-actions', () => ({
  completeOnboarding: vi.fn(),
}));

vi.mock('@qoe/config', () => ({
  getLandingAppUrl: () => 'https://hi.qoe.fi',
}));

vi.mock('@qoe/config/announcement', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@qoe/config/announcement')>();
  return {
    ...actual,
    fetchPublicAnnouncement: vi.fn().mockResolvedValue({
      id: 'ann_incident',
      message: 'Incident en cours',
      type: 'critical',
      publishedAt: '2026-12-24T10:00:00Z',
    }),
  };
});

import TenantLayout from '../app/tenant/[domain]/layout';

beforeEach(() => {
  cleanup();
});

describe('apps/tenants — coquille publique', () => {
  it('monte la bannière de consentement cookies et résout le lien incident vers la vitrine', async () => {
    const element = await TenantLayout({
      params: Promise.resolve({ domain: 'publication.qoe.fi' }),
      children: <p>Contenu de la publication</p>,
    });
    render(element);

    expect(screen.getByText('Contenu de la publication')).toBeDefined();
    const banner = screen.getByTestId('cookie-banner');
    expect(banner.getAttribute('data-locale')).toBe('fr');

    // Alerte / urgent : le lien par défaut pointe vers /statut sur la vitrine,
    // pas vers une route inexistante sur le domaine de la publication.
    const announcement = screen.getByTestId('announcement-banner');
    expect(announcement.getAttribute('href')).toBe('https://hi.qoe.fi/statut');
  });
});
