import { describe, expect, it } from 'vitest';

import { buildCsp } from './csp';

const base = {
  supabaseUrl: 'https://abc.supabase.co',
  storagePublicUrl: 'https://abc.supabase.co/storage/v1/object/public/bucket',
  isDev: false,
};

describe('buildCsp', () => {
  it('builds the Sentry security URL from a DSN', () => {
    const { policy, reportingEndpoint } = buildCsp({
      ...base,
      sentryDsn: 'https://publickey@o1.ingest.sentry.io/4242',
      environment: 'preview',
    });
    expect(reportingEndpoint).toBe(
      'https://o1.ingest.sentry.io/api/4242/security/?sentry_key=publickey&sentry_environment=preview'
    );
    expect(policy).toContain(`report-uri ${reportingEndpoint}`);
    expect(policy).toContain('report-to csp-endpoint');
  });

  it('defaults the report environment to development', () => {
    const { reportingEndpoint } = buildCsp({
      ...base,
      sentryDsn: 'https://k@o1.ingest.sentry.io/1',
    });
    expect(reportingEndpoint).toContain('sentry_environment=development');
  });

  it('omits report directives without a DSN', () => {
    const { policy, reportingEndpoint } = buildCsp(base);
    expect(reportingEndpoint).toBeUndefined();
    expect(policy).not.toContain('report-uri');
    expect(policy).not.toContain('report-to');
  });

  it('includes Supabase https and wss origins in connect-src', () => {
    const { policy } = buildCsp(base);
    const connect = policy
      .split('; ')
      .find((d) => d.startsWith('connect-src'));
    expect(connect).toBe(
      "connect-src 'self' https://abc.supabase.co wss://abc.supabase.co"
    );
  });

  it('allows only the flag-icons path on jsDelivr in img-src', () => {
    const directives = buildCsp(base).policy.split('; ');
    const img = directives.find((d) => d.startsWith('img-src')) ?? '';
    expect(img.split(' ')).toContain(
      'https://cdn.jsdelivr.net/gh/lipis/flag-icons/flags/4x3/'
    );
    expect(img.split(' ')).not.toContain('https://cdn.jsdelivr.net');
    // jsDelivr stays out of every other directive.
    for (const d of directives.filter((d) => !d.startsWith('img-src'))) {
      expect(d).not.toContain('jsdelivr');
    }
  });

  it('adds unsafe-eval only in development', () => {
    expect(buildCsp(base).policy).not.toContain("'unsafe-eval'");
    expect(buildCsp({ ...base, isDev: true }).policy).toContain(
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    );
  });

  it('allows the Vercel toolbar origins only on previews', () => {
    const prod = buildCsp(base).policy;
    expect(prod).not.toContain('vercel.live');
    expect(prod).toContain("frame-src 'none'");

    const directives = Object.fromEntries(
      buildCsp({ ...base, isPreview: true })
        .policy.split('; ')
        .map((d) => [d.split(' ')[0], d])
    );
    for (const name of ['script-src', 'frame-src', 'img-src', 'connect-src']) {
      expect(directives[name]).toContain('https://vercel.live');
    }
    expect(directives['frame-src']).not.toContain("'none'");
    expect(directives['connect-src']).toContain('wss://*.pusher.com');
  });
});
