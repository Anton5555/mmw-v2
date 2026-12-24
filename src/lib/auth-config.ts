/** Preview hosts of this Vercel project: `mmw-v2-<hash|git-branch>-<team>.vercel.app`. */
const PREVIEW_HOST_PATTERN = 'mmw-v2-*-anton-martinezs-projects.vercel.app';

type BaseURL =
  | string
  | { allowedHosts: string[]; fallback: string; protocol: 'https' };

/**
 * Production and local keep the static URL. Previews have a different host per
 * deployment, so Better Auth derives it from the request, limited to this
 * project's preview hosts (anything else falls back to the app URL).
 */
export function getAuthBaseURL(
  vercelEnv: string | undefined,
  appUrl: string
): BaseURL {
  if (vercelEnv !== 'preview') return appUrl;
  return {
    allowedHosts: [PREVIEW_HOST_PATTERN],
    fallback: appUrl,
    protocol: 'https',
  };
}

/** Google redirect URIs cannot use wildcards, so previews sign in with email only. */
export function getSocialProviders<T extends object>(
  vercelEnv: string | undefined,
  google: T
): { google?: T } {
  return vercelEnv === 'preview' ? {} : { google };
}
