import { hashPassword } from 'better-auth/crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '@/env';
import { prisma, resetDatabase } from '../../tests/integration/db';
import { createUser } from '../../tests/integration/factories';
import { auth } from './auth';

vi.mock('./utils/emails', () => ({
  sendForgotPasswordEmail: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));

const PASSWORD = 'passkey-test-password';
const origin = env.NEXT_PUBLIC_APP_URL;

const call = (path: string, init: { cookie?: string; body?: unknown } = {}) =>
  auth.handler(
    new Request(`${origin}/api/auth${path}`, {
      method: init.body ? 'POST' : 'GET',
      headers: {
        origin,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    })
  );

async function member() {
  const user = await createUser();
  await prisma.account.create({
    data: {
      id: `account-${user.id}`,
      accountId: user.id,
      providerId: 'credential',
      userId: user.id,
      password: await hashPassword(PASSWORD),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
  return user;
}

/** Only the session cookie: without the cached one, every check reads the row. */
async function signIn(email: string) {
  const response = await call('/sign-in/email', { body: { email, password: PASSWORD } });
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('better-auth.session_token='))!
    .split(';')[0];
}

const passkeyFor = (userId: string) =>
  prisma.passkey.create({
    data: {
      id: `passkey-${userId}`,
      userId,
      publicKey: 'key',
      credentialID: `credential-${userId}`,
      counter: 0,
      deviceType: 'singleDevice',
      backedUp: false,
    },
  });

beforeEach(async () => {
  await resetDatabase();
});

describe('passkeys', () => {
  it('refuses registration options without a session, and creates no user', async () => {
    const response = await call('/passkey/generate-register-options');
    expect(response.status).toBe(401);
    expect(await prisma.user.count()).toBe(0);
  });

  it('asks for user verification at sign-in and keeps the challenge cookie', async () => {
    const response = await call('/passkey/generate-authenticate-options');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ userVerification: 'required' });
    expect(response.headers.getSetCookie()).toContainEqual(
      expect.stringContaining('better-auth-passkey=')
    );
  });

  it('refuses a session older than 24 hours', async () => {
    const user = await member();
    const cookie = await signIn(user.email);
    expect((await call('/passkey/generate-register-options', { cookie })).status).toBe(200);

    await prisma.session.updateMany({
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const response = await call('/passkey/generate-register-options', { cookie });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'SESSION_NOT_FRESH' });
  });

  it("does not let a member delete someone else's passkey", async () => {
    const owner = await member();
    const other = await member();
    const { id } = await passkeyFor(owner.id);

    const response = await call('/passkey/delete-passkey', {
      cookie: await signIn(other.email),
      body: { id },
    });
    expect(response.status).toBe(401);
    expect(await prisma.passkey.count({ where: { id } })).toBe(1);
  });

  it("deletes a user's passkeys with the user", async () => {
    const user = await member();
    await passkeyFor(user.id);
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.passkey.count()).toBe(0);
  });
});
