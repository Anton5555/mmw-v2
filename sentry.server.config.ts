import * as Sentry from '@sentry/nextjs';
import { getSentryOptions, SENTRY_TUNNEL_PATH } from '@/lib/sentry/options';

Sentry.init({
  ...getSentryOptions(),
  integrations: [
    // Many actions catch an error, console.error it and return a friendly
    // message; this is how Sentry sees them.
    Sentry.captureConsoleIntegration({ levels: ['error'] }),
    // Forwards the browser's events sent to the same-origin tunnel.
    Sentry.serveTunnelIntegration({ path: SENTRY_TUNNEL_PATH }),
  ],
});
