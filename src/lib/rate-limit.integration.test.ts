import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma, resetDatabase } from '../../tests/integration/db';
import { consumeRateLimit } from './rate-limit';

const options = { windowMs: 15 * 60_000, max: 5 };

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('consumeRateLimit', () => {
  it('allows max calls in a window then refuses', async () => {
    for (let i = 0; i < 5; i++) {
      expect(await consumeRateLimit('vip-code:1.1.1.1', options)).toEqual({ allowed: true });
    }
    expect(await consumeRateLimit('vip-code:1.1.1.1', options)).toEqual({ allowed: false });
    expect(await consumeRateLimit('vip-code:1.1.1.1', options)).toEqual({ allowed: false });
  });

  it('counts parallel calls atomically', async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, () => consumeRateLimit('vip-code:2.2.2.2', options))
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });

  it('resets after the window', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
    for (let i = 0; i < 5; i++) await consumeRateLimit('vip-code:1.1.1.1', options);
    expect((await consumeRateLimit('vip-code:1.1.1.1', options)).allowed).toBe(false);

    vi.setSystemTime(new Date('2026-12-17T10:15:01Z'));
    expect((await consumeRateLimit('vip-code:1.1.1.1', options)).allowed).toBe(true);
  });

  it('does not store counters in the Better Auth rateLimit table', async () => {
    for (let i = 0; i < 5; i++) await consumeRateLimit('vip-code:1.1.1.1', options);
    // Better Auth deletes expired rows from rateLimit without filtering by key.
    await prisma.$executeRaw`DELETE FROM "rateLimit"`;
    expect((await consumeRateLimit('vip-code:1.1.1.1', options)).allowed).toBe(false);
  });

  it('drops rows older than a day', async () => {
    await prisma.$executeRaw`INSERT INTO "appRateLimit" ("key", "count", "windowStart") VALUES ('old', 3, 1000)`;
    await consumeRateLimit('vip-code:1.1.1.1', options);
    expect(await prisma.appRateLimit.findUnique({ where: { key: 'old' } })).toBeNull();
  });

  it('keeps keys independent', async () => {
    for (let i = 0; i < 5; i++) await consumeRateLimit('vip-code:1.1.1.1', options);
    expect((await consumeRateLimit('vip-code:1.1.1.1', options)).allowed).toBe(false);
    expect((await consumeRateLimit('vip-code:3.3.3.3', options)).allowed).toBe(true);
  });
});
