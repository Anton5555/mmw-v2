'use server';

import { createHash, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { env } from '@/env';
import { clientIpFrom, consumeRateLimit } from '@/lib/rate-limit';
import { createVipToken, VIP_COOKIE, VIP_TTL_SECONDS } from '@/lib/vip';

const digest = (value: string) => createHash('sha256').update(value).digest();

const vipCodeSchema = z.string().min(1).max(200);

const VIP_ATTEMPTS = { windowMs: 15 * 60_000, max: 5 };

export type VerifyVipCodeResult =
  | { ok: true }
  | { ok: false; error: 'invalid' | 'rate_limited' | 'unavailable' };

// Public on purpose: this is the gate before sign-up, so there is no session to check.
export async function verifyVipCode(code: string): Promise<VerifyVipCodeResult> {
  try {
    const ip = clientIpFrom(await headers());
    const { allowed } = await consumeRateLimit(`vip-code:${ip}`, VIP_ATTEMPTS);
    if (!allowed) return { ok: false, error: 'rate_limited' };
  } catch (error) {
    console.error('[vip] rate limit check failed:', error);
    return { ok: false, error: 'unavailable' };
  }

  const parsed = vipCodeSchema.safeParse(code);
  if (
    !parsed.success ||
    !env.VIP_CODE ||
    !timingSafeEqual(digest(parsed.data), digest(env.VIP_CODE))
  ) {
    return { ok: false, error: 'invalid' };
  }

  (await cookies()).set(VIP_COOKIE, createVipToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: VIP_TTL_SECONDS,
    path: '/',
  });
  return { ok: true };
}
