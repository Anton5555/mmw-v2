import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

describe('next.config security headers', () => {
  it('sends the baseline security headers on every route', async () => {
    const entries = await nextConfig.headers?.();
    const all = entries?.find((entry) => entry.source === '/:path*');
    expect(all).toBeDefined();

    const headers = Object.fromEntries(all!.headers.map((h) => [h.key, h.value]));
    const { 'Content-Security-Policy-Report-Only': csp, ...baseline } = headers;
    expect(baseline).toEqual({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    expect(csp).toMatch(/^default-src 'self'/);
    // No DSN in the test env, so there is no report target
    expect(headers['Reporting-Endpoints']).toBeUndefined();
  });
});
