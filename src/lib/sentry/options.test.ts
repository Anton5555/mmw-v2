import { describe, expect, it } from 'vitest';
import { getSentryOptions, NODE_PROCESS_WARNING } from './options';

describe('NODE_PROCESS_WARNING', () => {
  it.each([
    '(node:8) ExperimentalWarning: vm.USE_MAIN_CONTEXT_DEFAULT_LOADER is an experimental feature and might change at any time\n(Use `node --trace-warnings ...` to show where the warning was created)',
    '(node:1234) [DEP0040] DeprecationWarning: The `punycode` module is deprecated.',
  ])('matches Node process warnings', (message) => {
    expect(NODE_PROCESS_WARNING.test(message)).toBe(true);
  });

  it.each([
    'Error: something',
    'Failed to send Telegram message',
    'Error: (node:8) ExperimentalWarning: wrapped in an app error',
    'No se pudo guardar la reseña',
    '(node:8) MaxListenersExceededWarning: Possible EventEmitter memory leak detected.',
  ])('does not match app errors or other Node warnings: %s', (message) => {
    expect(NODE_PROCESS_WARNING.test(message)).toBe(false);
  });
});

const DSN = 'https://public@example.ingest.sentry.io/1';

describe('getSentryOptions', () => {
  it('is enabled with a DSN on production', () => {
    const o = getSentryOptions({
      NEXT_PUBLIC_SENTRY_DSN: DSN,
      VERCEL_ENV: 'production',
    });
    expect(o.enabled).toBe(true);
    expect(o.environment).toBe('production');
    expect(o.tracesSampleRate).toBe(0.1);
  });

  it('collects no request bodies, query strings, cookies, IPs, DB data or local variables', () => {
    const { dataCollection } = getSentryOptions({
      NEXT_PUBLIC_SENTRY_DSN: DSN,
      VERCEL_ENV: 'production',
    });
    expect(dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      httpHeaders: { response: false },
    });
    // Not `referer`: its value is sent whole, query string included.
    expect(dataCollection.httpHeaders.request).toEqual({
      allow: ['user-agent'],
    });
  });

  // Next.js puts `req.url` here, which the SDK does not filter.
  it('cuts the query string from the request target of a span', () => {
    const { beforeSendSpan } = getSentryOptions({});
    const span = {
      name: 'GET /mam',
      attributes: { 'http.target': '/mam?title=algo', 'http.method': 'GET' },
    } as unknown as Parameters<typeof beforeSendSpan>[0];

    expect(beforeSendSpan(span).attributes).toEqual({
      'http.target': '/mam',
      'http.method': 'GET',
    });
    expect(
      beforeSendSpan({
        ...span,
        name: 'GET /mam?title=algo',
        attributes: { 'sentry.segment.name': 'GET /mam?title=algo' },
      } as typeof span),
    ).toMatchObject({ name: 'GET /mam', attributes: { 'sentry.segment.name': 'GET /mam' } });
    expect(beforeSendSpan({ ...span, attributes: undefined })).toMatchObject({
      name: 'GET /mam',
    });
  });

  it('is enabled on preview with no traces', () => {
    const o = getSentryOptions({
      NEXT_PUBLIC_SENTRY_DSN: DSN,
      VERCEL_ENV: 'preview',
    });
    expect(o.enabled).toBe(true);
    expect(o.tracesSampleRate).toBe(0);
  });

  it('reads the public env name in the browser', () => {
    const o = getSentryOptions({
      NEXT_PUBLIC_SENTRY_DSN: DSN,
      NEXT_PUBLIC_VERCEL_ENV: 'production',
    });
    expect(o.enabled).toBe(true);
    expect(o.environment).toBe('production');
  });

  it('is disabled without a DSN', () => {
    expect(getSentryOptions({ VERCEL_ENV: 'production' }).enabled).toBe(false);
    expect(
      getSentryOptions({ NEXT_PUBLIC_SENTRY_DSN: '', VERCEL_ENV: 'production' })
        .enabled,
    ).toBe(false);
  });

  it.each(['development', undefined])('is disabled on %s', (vercelEnv) => {
    const o = getSentryOptions({
      NEXT_PUBLIC_SENTRY_DSN: DSN,
      VERCEL_ENV: vercelEnv,
    });
    expect(o.enabled).toBe(false);
    expect(o.tracesSampleRate).toBe(0);
  });
});
