import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('./utils/emails', () => ({
  sendForgotPasswordEmail: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));

import { auth, blockClientImage, requirePasskeyVerification } from './auth';

describe('auth rate limiting', () => {
  it('excludes /get-session from rate limiting', () => {
    const rules: Record<string, unknown> | undefined = auth.options.rateLimit?.customRules;
    expect(rules?.['/get-session']).toBe(false);
  });

  it('stores counters in the database so serverless instances share them', () => {
    expect(auth.options.rateLimit?.storage).toBe('database');
  });

  it.each([
    '/sign-in/email',
    '/sign-up/email',
    '/request-password-reset',
    '/reset-password',
    '/passkey/verify-authentication',
  ])(
    'has a strict custom rule for %s',
    (path) => {
      const rules: Record<string, unknown> | undefined = auth.options.rateLimit?.customRules;
      const rule = rules?.[path];
      expect(rule).toEqual({ window: 60, max: 5 });
    }
  );
});

describe('passkeys', () => {
  type Registration = {
    requireSession?: boolean;
    resolveUser?: unknown;
    afterVerification?: (data: unknown) => unknown;
  };

  type Authentication = { afterVerification?: (data: unknown) => unknown };

  const options = () => {
    const plugin = auth.options.plugins.find((entry) => entry.id === 'passkey');
    return (
      plugin as unknown as {
        options: { registration?: Registration; authentication?: Authentication };
      }
    ).options;
  };
  const registration = () => options().registration;

  const verified = (userVerified: boolean, context: string | null = null) => ({
    verification: { registrationInfo: { userVerified } },
    context,
  });

  it('only adds a passkey to the signed-in account, never creating one', () => {
    expect(registration()?.requireSession ?? true).toBe(true);
    expect(registration()?.resolveUser).toBeUndefined();
  });

  it('keeps the 24 hour limit on adding one', () => {
    // Better Auth's default freshAge is one day; 0 would turn the check off.
    expect((auth.options.session as { freshAge?: number }).freshAge).toBeUndefined();
  });

  it('refuses a registration without fingerprint, face or PIN', () => {
    expect(() => registration()?.afterVerification?.(verified(false))).toThrow();
  });

  it('refuses a sign-in without fingerprint, face or PIN', () => {
    const after = options().authentication!.afterVerification!;
    const signIn = (userVerified: boolean) => ({
      verification: { authenticationInfo: { userVerified } },
    });
    expect(() => after(signIn(false))).toThrow();
    expect(() => after(signIn(true))).not.toThrow();
  });

  it('names the passkey after the device, and only with a known name', () => {
    const after = registration()!.afterVerification!;
    expect(after(verified(true, 'Android'))).toEqual({ name: 'Android' });
    expect(after(verified(true, '<b>x</b>'))).toEqual({ name: 'Dispositivo' });
    expect(after(verified(true))).toEqual({ name: 'Dispositivo' });
  });
});

describe('requirePasskeyVerification', () => {
  const run = (path: string, returned: unknown) =>
    (requirePasskeyVerification as unknown as (c: unknown) => Promise<unknown>)({
      path,
      context: { returned },
    });
  const options = { challenge: 'abc', rpId: 'localhost', userVerification: 'preferred' };

  it('asks for the fingerprint, face or PIN at sign-in', async () => {
    await expect(run('/passkey/generate-authenticate-options', options)).resolves.toEqual({
      ...options,
      userVerification: 'required',
    });
  });

  it('leaves an error and other endpoints alone', async () => {
    await expect(
      run('/passkey/generate-authenticate-options', new Error('nope'))
    ).resolves.toBeUndefined();
    await expect(run('/passkey/generate-register-options', options)).resolves.toBeUndefined();
  });
});

describe('blockClientImage', () => {
  const run = (context: Record<string, unknown>) =>
    (blockClientImage as unknown as (c: unknown) => Promise<unknown>)({
      returned: undefined,
      ...context,
    });

  it('refuses an image sent to /update-user over HTTP', async () => {
    await expect(
      run({ path: '/update-user', request: new Request('http://x/api/auth/update-user'), body: { image: 'https://evil/x.png' } })
    ).rejects.toMatchObject({ status: 'BAD_REQUEST' });
  });

  it('lets an HTTP /update-user without image through', async () => {
    await expect(
      run({ path: '/update-user', request: new Request('http://x'), body: { name: 'Ana' } })
    ).resolves.toBeUndefined();
  });

  it('lets a server-side call (no request) set the image', async () => {
    await expect(
      run({ path: '/update-user', body: { name: 'Ana', image: 'https://cdn/a.png' } })
    ).resolves.toBeUndefined();
  });

  it('refuses an image sent to /sign-up/email over HTTP', async () => {
    await expect(
      run({ path: '/sign-up/email', request: new Request('http://x'), body: { email: 'a@b.c', image: 'https://evil/x.png' } })
    ).rejects.toMatchObject({ status: 'BAD_REQUEST' });
  });

  it('lets an HTTP /sign-up/email without image through', async () => {
    await expect(
      run({ path: '/sign-up/email', request: new Request('http://x'), body: { email: 'a@b.c', name: 'Ana' } })
    ).resolves.toBeUndefined();
  });

  it('ignores other endpoints', async () => {
    await expect(
      run({ path: '/sign-in/email', request: new Request('http://x'), body: { image: 'x' } })
    ).resolves.toBeUndefined();
  });
});
