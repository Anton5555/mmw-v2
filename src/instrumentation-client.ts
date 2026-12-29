import * as Sentry from '@sentry/nextjs';
import { config } from 'zod/v4/core';
import { getSentryOptions, SENTRY_TUNNEL_PATH } from '@/lib/sentry/options';

// Zod probes `new Function('')` on its first object parse to pick its JIT path.
// The probe is caught, but the CSP (no 'unsafe-eval') still reports it as a
// violation (Sentry MMW-V2-C). jitless skips the probe; parsing is unchanged.
// Don't import `z` here: it pulls every locale into every page. The config lives
// on `globalThis`, so it also reaches schemas built with `zod`.
config({ jitless: true });

Sentry.init({
  // Literal process.env reads: Next.js only inlines NEXT_PUBLIC_* values into
  // the browser bundle when each one is written out by name.
  ...getSentryOptions({
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  }),
  // Same-origin tunnel so ad blockers do not drop browser errors. On Vercel a
  // build-generated sentry-tunnel route answers it (see ARCHITECTURE "Error
  // monitoring"). src/proxy.ts excludes this path.
  tunnel: { path: SENTRY_TUNNEL_PATH },
  // Known browser noise that is not actionable.
  ignoreErrors: ['ResizeObserver loop', 'Non-Error promise rejection captured'],
});

// Exported by the browser build; the lint resolver only sees the server types.
// oxlint-disable-next-line import/namespace
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
