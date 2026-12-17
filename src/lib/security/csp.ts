export type CspInput = {
  supabaseUrl: string;
  storagePublicUrl: string;
  sentryDsn?: string;
  /** Sentry environment tag for the reports, e.g. the Vercel environment. */
  environment?: string;
  isDev: boolean;
  /** Vercel preview deployments load the Vercel toolbar (vercel.live). */
  isPreview?: boolean;
};

export type CspResult = {
  policy: string;
  /** Sentry security endpoint. Absent without a DSN. */
  reportingEndpoint?: string;
};

// Same-origin tunnel (`/monitoring`-style, see src/lib/sentry/options.ts) carries
// browser Sentry events, so connect-src needs no Sentry ingest origin.
const IMAGE_ORIGINS = [
  'https://image.tmdb.org',
  'https://a.ltrbxd.com',
  'https://lh3.googleusercontent.com',
  // react-country-flag's `svg` flags. Only this path: the rest of jsDelivr
  // serves any GitHub or npm file. The trailing slash makes it a prefix match.
  'https://cdn.jsdelivr.net/gh/lipis/flag-icons/flags/4x3/',
];

function parseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/** `https://<key>@<host>/<projectId>` -> Sentry's CSP report URL. */
function buildReportingEndpoint(
  dsn: string | undefined,
  environment: string | undefined
): string | undefined {
  if (!dsn) return undefined;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.split('/').findLast(Boolean);
    if (!url.username || !projectId) return undefined;
    const params = new URLSearchParams({ sentry_key: url.username });
    params.set('sentry_environment', environment || 'development');
    return `${url.protocol}//${url.host}/api/${projectId}/security/?${params.toString()}`;
  } catch {
    return undefined;
  }
}

/**
 * Builds the Content-Security-Policy. Sent in report-only mode for now; the
 * same string can be enforced later.
 */
export function buildCsp(input: CspInput): CspResult {
  // next.config.ts reads env at build time; a missing value must not break it.
  const supabase = parseUrl(input.supabaseUrl);
  const supabaseHttps = supabase?.origin;
  const supabaseWss = supabase && `wss://${supabase.host}`;
  const storageOrigin = parseUrl(input.storagePublicUrl)?.origin;
  const live = input.isPreview ? ['https://vercel.live'] : [];
  const optional = (value: string | undefined) => (value ? [value] : []);
  const reportingEndpoint = buildReportingEndpoint(
    input.sentryDsn,
    input.environment
  );

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      ...(input.isDev ? ["'unsafe-eval'"] : []),
      ...live,
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': [
      "'self'",
      'data:',
      'blob:',
      ...IMAGE_ORIGINS,
      ...optional(storageOrigin),
      ...optional(supabaseHttps),
      ...live,
    ],
    'font-src': ["'self'", 'data:'],
    'connect-src': [
      "'self'",
      ...optional(supabaseHttps),
      ...optional(supabaseWss),
      ...live,
      ...(input.isPreview ? ['wss://*.pusher.com'] : []),
    ],
    'frame-src': input.isPreview ? live : ["'none'"],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'", 'https://accounts.google.com'],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
  };

  const parts = Object.entries(directives).map(
    ([name, sources]) => `${name} ${[...new Set(sources)].join(' ')}`
  );
  if (reportingEndpoint) {
    parts.push(`report-uri ${reportingEndpoint}`, 'report-to csp-endpoint');
  }

  return { policy: parts.join('; '), reportingEndpoint };
}
