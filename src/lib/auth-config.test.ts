import { describe, expect, it } from 'vitest';
import {
  getAuthBaseURL,
  getPasskeyOptions,
  getPasskeyPlugins,
  getSocialProviders,
} from './auth-config';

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

describe('getPasskeyOptions', () => {
  it.each([
    ['https://www.elvipdemm.com', 'www.elvipdemm.com'],
    ['http://localhost:3000', 'localhost'],
  ])('binds passkeys to the hostname of %s', (appUrl, rpID) => {
    expect(getPasskeyOptions(appUrl).rpID).toBe(rpID);
  });

  it('asks for a discoverable passkey and the fingerprint, face or PIN', () => {
    expect(getPasskeyOptions(APP_URL).authenticatorSelection).toEqual({
      residentKey: 'required',
      userVerification: 'required',
    });
  });
});

describe('getPasskeyPlugins', () => {
  const plugin = { id: 'passkey' };

  it('preview has no passkey plugin', () => {
    expect(getPasskeyPlugins('preview', plugin)).toEqual([]);
  });

  it.each([undefined, 'production', 'development'])(
    'production and local have it (VERCEL_ENV=%s)',
    (vercelEnv) => {
      expect(getPasskeyPlugins(vercelEnv, plugin)).toEqual([plugin]);
    }
  );
});
