import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getStreamingProviderOptions: vi.fn(),
  getUserWatchPrefs: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/watch-availability', () => ({
  getStreamingProviderOptions: mocks.getStreamingProviderOptions,
  getUserWatchPrefs: mocks.getUserWatchPrefs,
}));

import { getStreamingProviderOptionsAction } from './get-streaming-provider-options';

beforeEach(() => {
  mocks.getSession.mockResolvedValue({ user: { id: 'u1' } });
  mocks.getStreamingProviderOptions.mockResolvedValue({
    options: [{ id: 8, name: 'Netflix', logoPath: null, movieCount: 2 }],
    tmdbAvailable: true,
  });
  mocks.getUserWatchPrefs.mockResolvedValue({ country: 'AR', providerIds: [8] });
});

describe('getStreamingProviderOptionsAction', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(await getStreamingProviderOptionsAction('AR')).toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.getStreamingProviderOptions).not.toHaveBeenCalled();
  });

  it('rejects a country outside the picker list', async () => {
    const result = await getStreamingProviderOptionsAction('XX');

    expect(result.ok).toBe(false);
    expect(mocks.getStreamingProviderOptions).not.toHaveBeenCalled();
  });

  it('returns the options and the saved services', async () => {
    const result = await getStreamingProviderOptionsAction('UY');

    expect(mocks.getStreamingProviderOptions).toHaveBeenCalledWith('UY');
    expect(result).toEqual({
      ok: true,
      options: [{ id: 8, name: 'Netflix', logoPath: null, movieCount: 2 }],
      tmdbAvailable: true,
      savedIds: [8],
    });
  });

  it('says when TMDB was unavailable, so the form keeps saved ids it cannot show', async () => {
    mocks.getStreamingProviderOptions.mockResolvedValue({ options: [], tmdbAvailable: false });
    mocks.getUserWatchPrefs.mockResolvedValue({ country: 'AR', providerIds: [11] });

    expect(await getStreamingProviderOptionsAction('AR')).toMatchObject({
      ok: true,
      tmdbAvailable: false,
      savedIds: [11],
    });
  });
});
