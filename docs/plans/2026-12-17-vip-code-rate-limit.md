# Rate-limit the VIP code check

## Goal

Sign-up is gated by a shared VIP code. The code is checked by the server action `verifyVipCode` (`src/app/(auth)/sign-up/actions.ts`), which is not under Better Auth's `/api/auth/*` rate limiter, so it can be guessed without limit. Cap wrong guesses per client IP, sharing counters across serverless instances.

## Decisions

- Limit: **5 attempts per 15 minutes per IP**, counting every call (right or wrong) — simplest and still harmless for a real member. Once over, the action refuses without comparing the code.
- Storage: reuse the existing Postgres `RateLimit` model (`rateLimit` table: `id`, `key` unique, `count`, `lastRequest` BigInt ms) that Better Auth already uses, with keys prefixed `vip-code:` so they never collide with Better Auth's keys. No schema change.
- Client IP: first entry of `x-forwarded-for`, else `x-real-ip`, else the literal `unknown` (all unknowns share one bucket — acceptable; on Vercel the header is always set). Read with `headers()` from `next/headers`.
- Atomicity: do the window check and increment in one SQL statement (an `INSERT ... ON CONFLICT (key) DO UPDATE SET count = CASE WHEN window expired THEN 1 ELSE count + 1 END, lastRequest = CASE ... END RETURNING count`) via `prisma.$queryRaw` tagged template (never `Unsafe`), so parallel guesses cannot slip past. `id` can be a `gen_random_uuid()::text` or the key itself.
- Return type changes from `boolean` to `{ ok: true } | { ok: false; error: 'invalid' | 'rate_limited' }`. Copy (Spanish, matches existing tone):
  - invalid: keep `El código VIP es incorrecto`
  - rate_limited: `Demasiados intentos. Probá de nuevo en unos minutos.`
- Fail open or closed if the DB write fails? **Closed**: return `rate_limited`-style failure with copy `No pudimos verificar el código. Probá de nuevo.` (add `error: 'unavailable'`). Sign-up is rare; safety wins.
- Do not throw from the action (CLAUDE.md: production replaces thrown messages with React #441).

## Rules touched

- CLAUDE.md: sign-up is VIP-gated on the server (`src/lib/vip.ts`); server actions return `{ ok, error }`; authenticate in every action (this one is intentionally public: it is the pre-sign-up gate).
- ARCHITECTURE "Security" (rate limiting paragraph).

## Changes

1. `src/lib/rate-limit.ts` (new): `export async function consumeRateLimit(key: string, { windowMs, max }): Promise<{ allowed: boolean }>` implementing the single-statement upsert above against table `"rateLimit"`. Pure helper `clientIpFrom(headers: Headers): string` in the same file.
2. `src/app/(auth)/sign-up/actions.ts`: call `consumeRateLimit(\`vip-code:${ip}\`, { windowMs: 15 * 60_000, max: 5 })` before the comparison; wrap in try/catch for the `unavailable` case; return the new result type. Keep the timing-safe comparison and the cookie as they are.
3. `src/app/(auth)/sign-up/sign-up-form.tsx`: both call sites (Google button and email submit) use the new result and set the matching message on the `vipCode` field. Update the `SignUpFormProps` type.
4. Update `src/app/(auth)/sign-up/sign-up-form.test.tsx` mocks for the new return type.

## Tests (tests first)

- `src/lib/rate-limit.test.ts` (unit): `clientIpFrom` picks the first `x-forwarded-for` entry, trims it, falls back to `x-real-ip`, then `unknown`.
- `src/lib/rate-limit.integration.test.ts` (real Postgres, follow docs/CONVENTIONS.md for integration tests): "allows max calls in a window then refuses", "resets after the window", "keys are independent".
- `src/app/(auth)/sign-up/actions.test.ts` (unit, mock `consumeRateLimit`, `headers`, `cookies`, `env`): "refuses without checking the code once rate limited", "wrong code returns invalid", "right code sets the VIP cookie", "DB failure returns unavailable".

## Docs

- docs/ARCHITECTURE.md "Security": the VIP code check allows 5 attempts per 15 minutes per IP, counted in the same `rateLimit` table with a `vip-code:` key prefix.
- docs/BUSINESS_LOGIC.md: wherever sign-up/VIP is described, add the limit in one sentence.

## Out of scope

- CAPTCHA / BotID, rotating the VIP code, rate-limiting other server actions.

## Added after review

- Counters moved from `rateLimit` to a new `AppRateLimit` model (table `appRateLimit`: `key` pk, `count`, `windowStart` ms), migration `20261217130000_app_rate_limit` (written by hand, with RLS enabled and a guarded revoke from `anon`/`authenticated`). Reason: Better Auth's `deleteExpiredRows` deletes `rateLimit` rows older than its window without a key filter. This supersedes the "no schema change" decision.
- `consumeRateLimit` deletes `appRateLimit` rows older than 24 h on each call (best effort).
- `verifyVipCode` consumes the limit first, then validates with Zod (`string`, 1 to 200 chars); empty `VIP_CODE` env is refused as invalid.
- IPv6 addresses are keyed by /64 (`normalizeIp`, local, because `@better-auth/core` is not a direct dependency); IPv4-mapped IPv6 maps to the IPv4.
