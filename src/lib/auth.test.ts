import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('./utils/emails', () => ({
  sendForgotPasswordEmail: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));

import { auth } from './auth';

describe('auth rate limiting', () => {
  it('excludes /get-session from rate limiting', () => {
    const rules: Record<string, unknown> | undefined = auth.options.rateLimit?.customRules;
    expect(rules?.['/get-session']).toBe(false);
  });

  it('stores counters in the database so serverless instances share them', () => {
    expect(auth.options.rateLimit?.storage).toBe('database');
  });

  it.each(['/sign-in/email', '/sign-up/email', '/request-password-reset', '/reset-password'])(
    'has a strict custom rule for %s',
    (path) => {
      const rules: Record<string, unknown> | undefined = auth.options.rateLimit?.customRules;
      const rule = rules?.[path];
      expect(rule).toEqual({ window: 60, max: 5 });
    }
  );
});
