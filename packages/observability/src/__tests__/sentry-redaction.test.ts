import type { ErrorEvent } from '@sentry/nextjs';
import { describe, expect, it } from 'vitest';

import {
  redactSentryText,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentryTransaction,
} from '../sentry';

describe('scrubSentryEvent', () => {
  it('retire les en-têtes, cookies et paramètres porteurs de jetons', () => {
    const event = {
      request: {
        url: 'https://qoe.fi/callback?code=secret-code&state=abc',
        query_string: 'token=secret-token&page=2',
        headers: {
          Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.signature',
          Cookie: 'sb-access-token=secret',
          'X-Qoe-Internal-Secret': 'interne',
          Accept: 'application/json',
        },
      },
      user: { email: 'alice@example.com', ip_address: '203.0.113.1', username: 'alice' },
      message: 'échec avec qoe_live_abcdef et Bearer abc.def.ghi',
      exception: { values: [{ value: 'token=secret-token échoue' }] },
    } as unknown as ErrorEvent;

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.request?.headers).toEqual({ Accept: 'application/json' });
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.query_string).toBe('token=[REDACTED]&page=2');
    expect(scrubbed.request?.url).toContain('code=[REDACTED]');
    expect(scrubbed.request?.url).toContain('state=[REDACTED]');
    expect(scrubbed.user?.email).toBeUndefined();
    expect(scrubbed.user?.ip_address).toBeUndefined();
    expect(scrubbed.user?.username).toBeUndefined();
    expect(scrubbed.message).toContain('qoe_live_[REDACTED]');
    expect(scrubbed.message).not.toContain('abcdef');
    expect(scrubbed.exception?.values?.[0]?.value).toContain('token=[REDACTED]');
  });

  it('scrube les spans des transactions de performance', () => {
    const tx = scrubSentryTransaction({
      spans: [
        {
          description: 'GET https://qoe.fi/x?token=secret',
          data: { url: 'https://qoe.fi/x?token=secret', token: 'secret', method: 'GET' },
        },
      ],
    });
    expect(tx.spans?.[0]?.description).not.toContain('secret');
    expect(tx.spans?.[0]?.data?.url).not.toContain('secret');
    expect(tx.spans?.[0]?.data?.token).toBe('[REDACTED]');
    expect(tx.spans?.[0]?.data?.method).toBe('GET');
  });

  it('scrube aussi les breadcrumbs', () => {
    const crumb = scrubSentryBreadcrumb({
      message: 'GET https://qoe.fi/x?token=secret',
      data: { url: 'https://qoe.fi/x?token=secret', Authorization: 'Bearer secret', method: 'GET' },
    });
    expect(crumb.message).not.toContain('secret');
    expect(crumb.data?.url).not.toContain('secret');
    expect(crumb.data?.Authorization).toBe('[REDACTED]');
    expect(crumb.data?.method).toBe('GET');
  });
});

describe('redactSentryText', () => {
  it('masque les JWT, clés API et query sensibles', () => {
    const text = redactSentryText(
      'Bearer abc.def.ghi qoe_live_0123456789abcdef https://qoe.fi/?token=xyz&page=1'
    );
    expect(text).not.toContain('abc.def.ghi');
    expect(text).not.toContain('0123456789abcdef');
    expect(text).not.toContain('token=xyz');
    expect(text).toContain('page=1');
  });
});
