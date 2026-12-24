import { describe, expect, it } from 'vitest';
import { getAuthBaseURL, getSocialProviders } from './auth-config';

const APP_URL = 'https://mmw.example.com';

describe('getAuthBaseURL', () => {
  it("preview uses dynamic base URL limited to this project's preview hosts", () => {
    const baseURL = getAuthBaseURL('preview', APP_URL);
    expect(baseURL).toEqual({
      allowedHosts: ['mmw-v2-*-anton-martinezs-projects.vercel.app'],
      fallback: APP_URL,
      protocol: 'https',
    });
  });

  it.each([undefined, 'production', 'development'])(
    'production and local keep the static base URL (VERCEL_ENV=%s)',
    (vercelEnv) => {
      expect(getAuthBaseURL(vercelEnv, APP_URL)).toBe(APP_URL);
    }
  );
});

describe('getSocialProviders', () => {
  const google = { clientId: 'id', clientSecret: 'secret' };

  it('preview has no Google provider', () => {
    expect(getSocialProviders('preview', google)).toEqual({});
  });

  it.each([undefined, 'production', 'development'])(
    'production keeps Google (VERCEL_ENV=%s)',
    (vercelEnv) => {
      expect(getSocialProviders(vercelEnv, google)).toEqual({ google });
    }
  );
});
