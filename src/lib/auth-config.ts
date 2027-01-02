import type { PasskeyOptions } from '@better-auth/passkey';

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

/**
 * A passkey only works on the hostname it was made for, so changing the app
 * URL's hostname makes every saved one useless. It must be discoverable
 * (sign-in asks for no email) and adding one requires the fingerprint, face or
 * device PIN: `userVerification: 'required'` is what makes the plugin check it,
 * both when adding and at sign-in.
 */
export function getPasskeyOptions(appUrl: string) {
  return {
    rpID: new URL(appUrl).hostname,
    rpName: 'El VIP de MM',
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'required',
    },
  } satisfies PasskeyOptions;
}

/** Every preview has its own hostname, so previews have no passkeys. */
export function getPasskeyPlugins<T>(
  vercelEnv: string | undefined,
  plugin: T
): [T] | [] {
  return vercelEnv === 'preview' ? [] : [plugin];
}
