import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requireSession } from './require-session';

const mocks = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

vi.mock('@/lib/get-session', () => ({
  getCurrentSession: mocks.getCurrentSession,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

describe('requireSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([null, undefined, {}])(
    'redirects to clear-session when the session is %j',
    async (session) => {
      mocks.getCurrentSession.mockResolvedValue(session);

      await expect(requireSession()).rejects.toThrow(
        'redirect:/api/auth/clear-session'
      );
    }
  );

  it('returns the session', async () => {
    const session = { user: { id: 'u1' } };
    mocks.getCurrentSession.mockResolvedValue(session);

    await expect(requireSession()).resolves.toBe(session);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
