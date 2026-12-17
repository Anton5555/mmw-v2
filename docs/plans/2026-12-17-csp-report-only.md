# Content-Security-Policy in report-only mode

## Goal

The app sends no CSP. Add one in **report-only** mode (`Content-Security-Policy-Report-Only`): browsers report what would be blocked and block nothing, so the allowlist can be tuned against real traffic and enforced in a later PR.

## Decisions

- User chose report-only. Nothing may break.
- Reports go to Sentry's CSP endpoint, derived from `NEXT_PUBLIC_SENTRY_DSN` when it is set: DSN `https://<key>@<host>/<projectId>` → `https://<host>/api/<projectId>/security/?sentry_key=<key>` plus `&sentry_environment=<VERCEL_ENV or development>`. Send both `report-uri` (wide support) and `report-to` with a `Reporting-Endpoints: csp-endpoint="<url>"` header. With no DSN, send the policy without a report target (still shows in the console).
- Policy (build it in one helper so it can be unit-tested and later enforced):
  - `default-src 'self'`
  - `script-src 'self' 'unsafe-inline'` (+ `'unsafe-eval'` only in development). Next inline bootstrap scripts need inline without nonces; nonces are out of scope with Cache Components.
  - `style-src 'self' 'unsafe-inline'`
  - `img-src 'self' data: blob: https://image.tmdb.org https://a.ltrbxd.com https://lh3.googleusercontent.com` + the storage public origin (`new URL(env.STORAGE_PUBLIC_URL).origin`) + the Supabase origin.
  - `font-src 'self' data:`
  - `connect-src 'self'` + Supabase origin (`https://…`) and its `wss://` form (Realtime) + Sentry ingest origin (from the DSN host) — check `src/instrumentation-client.ts` for a `tunnel` option; if Sentry tunnels through the app, `'self'` covers it.
  - `frame-src 'none'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self' https://accounts.google.com` (Google OAuth sign-in redirect).
  - `worker-src 'self'` (service worker `public/sw.js`), `manifest-src 'self'`.
- Before finalising, grep the code for any other browser-side origin (`grep -rn "https://" src --include=*.tsx`, `next/script`, Vercel Analytics/Speed Insights, YouTube trailer embeds, fonts) and add what the browser really loads. If something needs a broad source, list it under Assumptions.

## Rules touched

- docs/ARCHITECTURE "Security" (currently says "There is no CSP yet").

## Changes

1. `src/lib/security/csp.ts` (new): `buildCsp({ supabaseUrl, storagePublicUrl, sentryDsn, isDev })` returning `{ policy: string, reportingEndpoint?: string }`.
2. `next.config.ts` `headers()`: add `Content-Security-Policy-Report-Only` (and `Reporting-Endpoints` when there is a report URL). Replace the "No CSP" comment. `next.config.ts` runs at build time; read env from `process.env` directly (as it already does for `VERCEL_ENV`) rather than importing `@/env` if that import is awkward there.
3. Run the app locally (`pnpm dev` in this worktree on a free port, e.g. `pnpm exec next dev -p 3011`, with `BETTER_AUTH_URL`/`NEXT_PUBLIC_APP_URL` set to that origin) only if practical; otherwise check the header with `curl -sI` against it. Report any CSP violations seen in the browser console of `/sign-in` if you can load it.

## Tests

- `src/lib/security/csp.test.ts`: "builds the Sentry security URL from a DSN", "omits report directives without a DSN", "includes Supabase https and wss origins in connect-src", "adds unsafe-eval only in development".

## Docs

- docs/ARCHITECTURE.md "Security": replace "There is no CSP yet" with a report-only CSP built in `src/lib/security/csp.ts`, reports to Sentry; enforcing it is a later change.

## Out of scope

- Enforcing the policy, nonces/hashes, Vercel Page Integrity.
