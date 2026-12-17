import { prisma } from '@/lib/db';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * IPv4 stays as is, IPv4-mapped IPv6 becomes the IPv4, and any other IPv6
 * collapses to its /64 (first four hextets) so one subscriber cannot rotate
 * through its whole prefix. Anything unparseable is returned unchanged.
 */
export function normalizeIp(raw: string): string {
  const ip = raw.split('%')[0].toLowerCase();
  if (IPV4.test(ip) || !ip.includes(':')) return ip;

  const mapped = ip.match(/^(?:0*:)*:ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return mapped[1];

  let text = ip;
  const tail = text.match(/:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail) {
    const [a, b, c, d] = tail[1].split('.').map(Number);
    text = text.slice(0, -tail[1].length) +
      `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const halves = text.split('::');
  if (halves.length > 2) return ip;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? left.length !== 8 : missing < 1) return ip;
  const groups = halves.length === 1 ? left : [...left, ...Array(missing).fill('0'), ...right];
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return ip;

  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

/** Client IP as seen behind the proxy; all unknowns share one bucket. */
export function clientIpFrom(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const raw = forwarded || headers.get('x-real-ip')?.trim();
  return raw ? normalizeIp(raw) : 'unknown';
}

const CLEANUP_AFTER_MS = 24 * 60 * 60_000;

/**
 * Counts one call against `key` in the `appRateLimit` table. It is not Better
 * Auth's `rateLimit` table: Better Auth deletes expired rows there without
 * filtering by key. The window check and the increment are one statement, so
 * parallel calls cannot slip past the limit.
 */
export async function consumeRateLimit(
  key: string,
  { windowMs, max }: { windowMs: number; max: number }
): Promise<{ allowed: boolean }> {
  // The cleanup below drops rows older than CLEANUP_AFTER_MS; a longer window would lose live counters.
  if (windowMs > CLEANUP_AFTER_MS) throw new Error('windowMs exceeds the rate-limit cleanup age');
  const now = BigInt(Date.now());
  const cutoff = now - BigInt(windowMs);

  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "appRateLimit" ("key", "count", "windowStart")
    VALUES (${key}, 1, ${now}::bigint)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "appRateLimit"."windowStart" <= ${cutoff}::bigint THEN 1
        ELSE "appRateLimit"."count" + 1
      END,
      "windowStart" = CASE
        WHEN "appRateLimit"."windowStart" <= ${cutoff}::bigint THEN ${now}::bigint
        ELSE "appRateLimit"."windowStart"
      END
    RETURNING "count"
  `;

  // Best effort: keep the table small; a failure here must not block the caller.
  await prisma.$executeRaw`
    DELETE FROM "appRateLimit" WHERE "windowStart" < ${now - BigInt(CLEANUP_AFTER_MS)}::bigint
  `.catch((error: unknown) => console.error('[rate-limit] cleanup failed:', error));

  return { allowed: rows[0].count <= max };
}
