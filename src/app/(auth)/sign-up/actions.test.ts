import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  consumeRateLimit: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }),
  cookies: async () => ({ set: mocks.setCookie }),
}));
vi.mock('@/env', () => ({
  env: { VIP_CODE: 'right-code', NODE_ENV: 'test', BETTER_AUTH_SECRET: 'x'.repeat(32) },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  consumeRateLimit: mocks.consumeRateLimit,
}));
vi.mock('@/lib/vip', () => ({
  VIP_COOKIE: 'vip',
  VIP_TTL_SECONDS: 60,
  createVipToken: () => 'token',
}));

import { verifyVipCode } from './actions';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
});

describe('verifyVipCode', () => {
  it('rate limits by the first forwarded IP', async () => {
    await verifyVipCode('right-code');
    expect(mocks.consumeRateLimit).toHaveBeenCalledWith('vip-code:1.2.3.4', {
      windowMs: 15 * 60_000,
      max: 5,
    });
  });

  it('refuses without checking the code once rate limited', async () => {
    mocks.consumeRateLimit.mockResolvedValue({ allowed: false });
    expect(await verifyVipCode('right-code')).toEqual({ ok: false, error: 'rate_limited' });
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });

  it('returns invalid for a wrong code', async () => {
    expect(await verifyVipCode('nope')).toEqual({ ok: false, error: 'invalid' });
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });

  it('rejects empty and oversized input as invalid, still counting the attempt', async () => {
    expect(await verifyVipCode('')).toEqual({ ok: false, error: 'invalid' });
    expect(await verifyVipCode('x'.repeat(201))).toEqual({ ok: false, error: 'invalid' });
    expect(mocks.consumeRateLimit).toHaveBeenCalledTimes(2);
  });

  it('sets the VIP cookie for the right code', async () => {
    expect(await verifyVipCode('right-code')).toEqual({ ok: true });
    expect(mocks.setCookie).toHaveBeenCalledWith('vip', 'token', expect.objectContaining({ httpOnly: true }));
  });

  it('returns unavailable when the database fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.consumeRateLimit.mockRejectedValue(new Error('db down'));
    expect(await verifyVipCode('right-code')).toEqual({ ok: false, error: 'unavailable' });
    expect(mocks.setCookie).not.toHaveBeenCalled();
  });
});
