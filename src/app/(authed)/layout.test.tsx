import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCurrentSession, redirect } = vi.hoisted(() => ({
  getCurrentSession: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`redirect ${url}`);
  }),
}));

vi.mock('@/lib/get-session', () => ({ getCurrentSession }));
vi.mock('next/navigation', () => ({
  redirect,
  usePathname: () => '/home',
  useRouter: () => ({ push: vi.fn() }),
}));
// These reach the database or the browser, and none of them is under test
vi.mock('@/lib/actions/movies/palette-context', () => ({}));
vi.mock('@/lib/actions/movies/search-movies', () => ({}));
vi.mock('@/components/movie/movie-sheet-host', () => ({
  MovieSheetHost: () => null,
  useOpenMovieSheet: () => () => {},
}));
vi.mock('@/components/movie/movie-sheet-context', () => ({
  MovieSheetProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/shared/film-slate-wrapper', () => ({
  FilmSlateWrapper: () => null,
}));
vi.mock('@/components/shared/sentry-user', () => ({ SentryUser: () => null }));
vi.mock('@/components/shared/nav-user', () => ({
  NavUser: ({ user }: { user: { name: string } }) => <span>Cuenta de {user.name}</span>,
}));

import Layout from './layout';

const PAGE = 'contenido-de-la-pagina';

const render = (signal?: AbortSignal) =>
  renderToReadableStream(
    <Layout>
      <p>{PAGE}</p>
    </Layout>,
    { signal, onError: () => {} }
  );

const html = (stream: ReadableStream) => new Response(stream).text();

describe('signed-in layout', () => {
  beforeEach(() => {
    getCurrentSession.mockReset();
  });

  it('the nav shows before the session resolves', async () => {
    getCurrentSession.mockReturnValue(new Promise(() => {}));
    const controller = new AbortController();
    // Resolves once everything outside the Suspense boundaries is rendered;
    // aborting then leaves only that and the fallbacks.
    const stream = await render(controller.signal);
    controller.abort();
    const shell = await html(stream);

    expect(shell).toContain('aria-label="Principal"');
    expect(shell).toContain('aria-label="Secciones"');
    expect(shell).not.toContain(PAGE);
    expect(shell).not.toContain('Cuenta de');
  });

  it('an expired session redirects and the layout does not render its children', async () => {
    getCurrentSession.mockResolvedValue(null);
    const stream = await render();
    await stream.allReady;
    const output = await html(stream);

    expect(redirect).toHaveBeenCalledWith('/api/auth/clear-session');
    expect(output).not.toContain(PAGE);
    expect(output).not.toContain('Cuenta de');
  });

  it('a signed-in member gets the page and the account menu', async () => {
    getCurrentSession.mockResolvedValue({
      user: { id: 'u1', name: 'Ana', email: 'ana@example.com' },
    });
    const stream = await render();
    await stream.allReady;
    const output = await html(stream);

    expect(redirect).not.toHaveBeenCalled();
    expect(output).toContain(PAGE);
    expect(output).toContain('Cuenta de');
  });
});
