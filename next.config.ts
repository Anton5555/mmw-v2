import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';
import { buildCsp } from './src/lib/security/csp';

// Previews live on their own URL: Telegram buttons and the Better Auth fallback
// must point at it, not at production.
const previewHost = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;

const nextConfig: NextConfig = {
  // Lets the browser Sentry config know it runs on a Vercel deployment
  env: {
    NEXT_PUBLIC_VERCEL_ENV: process.env.VERCEL_ENV,
    ...(process.env.VERCEL_ENV === 'preview' && previewHost
      ? { NEXT_PUBLIC_APP_URL: `https://${previewHost}` }
      : {}),
  },

  // Enable React Compiler (stable in v16)
  reactCompiler: true,

  // Enable Cache Components (new caching model)
  cacheComponents: true,

  // Otherwise `next dev` creates an AGENTS.md (`experimental.agentUpgrade` below
  // writes its own block there too). This repo's instructions are in CLAUDE.md.
  agentRules: false,

  // Server actions default to a 1 MB body; avatars may be up to 4 MB
  // (Vercel caps function request bodies at 4.5 MB).
  experimental: {
    serverActions: { bodySizeLimit: '4.5mb' },
    // Upgrade reminders can stop `next dev` and `next build` when a coding agent
    // runs them.
    agentUpgrade: false,
  },

  async headers() {
    // CSP is report-only until the allowlist is tuned against real reports (see
    // src/lib/security/csp.ts). No HSTS: Vercel already sends it.
    const csp = buildCsp({
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      storagePublicUrl: process.env.STORAGE_PUBLIC_URL ?? '',
      sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: process.env.VERCEL_ENV,
      isDev: process.env.NODE_ENV === 'development',
      isPreview: process.env.VERCEL_ENV === 'preview',
    });
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          { key: 'Content-Security-Policy-Report-Only', value: csp.policy },
          ...(csp.reportingEndpoint
            ? [
                {
                  key: 'Reporting-Endpoints',
                  value: `csp-endpoint="${csp.reportingEndpoint}"`,
                },
              ]
            : []),
        ],
      },
    ];
  },

  images: {
    // Hobby plan: 5K transformations a month, and new ones fail with 402 once used up.
    // Previews share the allowance with production, so they never optimize.
    unoptimized: process.env.VERCEL_ENV === 'preview',

    // Optimize for movie posters: reduce variants to minimize optimization costs
    // Cache for 31 days (movie posters don't change)
    minimumCacheTTL: 2678400, // 31 days in seconds
    
    // Use only WebP format (good balance, reduces variants vs AVIF+WebP)
    formats: ['image/webp'],
    
    // Limit device sizes to common breakpoints (reduces unnecessary transformations)
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    
    // Limit image sizes to what we actually use for movie posters
    // Based on your usage: cards (25vw-50vw), hero (300px), lists (33vw-50vw)
    imageSizes: [300, 400, 500, 600, 750, 1000],
    
    remotePatterns: [
      {
        hostname: 'klqkextpvzmukkmlceai.supabase.co',
        protocol: 'https',
        port: '',
      },
      {
        hostname: 'image.tmdb.org',
        protocol: 'https',
        port: '',
      },
      {
        hostname: 'a.ltrbxd.com',
        protocol: 'https',
        port: '',
      },
    ],
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // Without an auth token (CI, local) the source map upload is skipped
  silent: !process.env.CI,
  widenClientFileUpload: true,
  // Drop the SDK's own debug logging from the bundles
  bundleSizeOptimizations: { excludeDebugStatements: true },
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
