import type { init } from '@sentry/nextjs';

/**
 * Shared Sentry init options for the browser, server and edge runtimes.
 *
 * Reads `process.env` directly: this file is imported from the Sentry config
 * files, which run before (and outside) `@/env` validation. Sentry only runs
 * on Vercel production and preview deployments, so local dev, tests and CI
 * send nothing.
 */

type SentryInitOptions = NonNullable<Parameters<typeof init>[0]>;
type DataCollection = NonNullable<SentryInitOptions['dataCollection']>;
type DeepRequired<T> = T extends (...args: never) => unknown
  ? T
  : T extends object
    ? { [K in keyof T]-?: DeepRequired<T[K]> }
    : T;

/** Same-origin path the browser sends events to; excluded in src/proxy.ts. */
export const SENTRY_TUNNEL_PATH = '/monitoring';

/**
 * What Sentry may collect: stack traces and the member id (set by
 * `SentryUser`), nothing else. Requests carry passwords, the VIP code, reset
 * tokens and IMDB LTA scores that members must not see before RATING_CLOSED,
 * so bodies, query strings, cookies, DB query data and local variables stay
 * off. `referer` is not allowed either: a header's value is sent whole, and on
 * /mam the URL holds what the member typed. Every key is listed (DeepRequired), so an SDK update that adds a new
 * category fails typecheck until someone decides on it.
 */
const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { allow: ['user-agent'] },
    response: false,
  },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies DeepRequired<DataCollection>;

/**
 * Next.js sets `http.target` to `req.url` on its server spans, and the SDK does
 * not apply `urlQueryParams` to it. It also names the span of an error page
 * (`GET /_error`) after that target.
 */
function cutTargetQuery<Span extends { name: string; attributes?: Record<string, unknown> }>(
  span: Span,
) {
  span.name = span.name.split('?')[0];
  for (const key of ['http.target', 'sentry.segment.name']) {
    const value = span.attributes?.[key];
    if (typeof value === 'string') span.attributes![key] = value.split('?')[0];
  }
  return span;
}

/**
 * Node prints process warnings (`(node:8) ExperimentalWarning: ...`,
 * `(node:1234) [DEP0040] DeprecationWarning: ...`) through console.error, so
 * the server's captureConsole integration turns each one into a Sentry error.
 * Used in `ignoreErrors` of the server config. Only Experimental and
 * Deprecation warnings are dropped: others, like MaxListenersExceededWarning,
 * can point at a real leak and stay visible. Ordinary app errors don't match.
 */
export const NODE_PROCESS_WARNING =
  /^\(node:\d+\) (\[\w+\] )?(Experimental|Deprecation)Warning: /;

export function getSentryOptions(
  env: Partial<Record<string, string | undefined>> = process.env,
) {
  const dsn = env.NEXT_PUBLIC_SENTRY_DSN || undefined;
  // `NEXT_PUBLIC_VERCEL_ENV` is inlined by Next.js for the browser bundle;
  // `VERCEL_ENV` only exists on the server and edge runtimes.
  const environment = env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
  const isDeployed = environment === 'production' || environment === 'preview';

  return {
    dsn,
    enabled: Boolean(dsn) && isDeployed,
    environment,
    // Free plan: sample 10% of production traces, none in preview.
    tracesSampleRate: environment === 'production' ? 0.1 : 0,
    dataCollection: SENTRY_DATA_COLLECTION,
    beforeSendSpan: cutTargetQuery,
    // `satisfies` rejects options the SDK no longer has (as happened with
    // `sendDefaultPii` in v11), which a spread into Sentry.init would hide.
  } satisfies SentryInitOptions;
}
