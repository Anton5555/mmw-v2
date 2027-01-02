// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Link from 'next/link';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const path = vi.hoisted(() => ({ current: '/mam' }));
vi.mock('next/navigation', () => ({ usePathname: () => path.current }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));
const { getData } = vi.hoisted(() => ({ getData: vi.fn() }));
vi.mock('@/lib/actions/movies/get-movie-sheet-data', () => ({
  getMovieSheetDataAction: getData,
}));
vi.mock('@/lib/actions/movies/set-movie-seen', () => ({
  setMovieSeenAction: vi.fn(),
}));
vi.mock('@/lib/actions/movies/mark-movies-seen', () => ({
  markMoviesSeenAction: vi.fn(),
}));
vi.mock('./movie-detail', () => ({
  MovieDetail: ({ flightSizes }: { flightSizes?: string }) => (
    <p data-flight-sizes={flightSizes}>detalle</p>
  ),
}));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ fill: _fill, loader: _loader, alt, ...props }: Record<string, unknown>) => (
    <img alt={String(alt ?? '')} {...props} />
  ),
}));

import { QueVeoCard } from '@/app/(authed)/que-veo/_components/que-veo-card';
import { RandomPickButton } from '@/app/(authed)/que-veo/_components/random-pick-button';
import { MamMovieCard } from '@/components/mam-movie-card';
import { FocusCards } from '@/components/ui/focus-cards';
import { YearTopMovieCard } from '@/components/year-top-movie-card';
import type { QueVeoMovie } from '@/lib/api/watch-availability';
import type { MamMovieWithPicks } from '@/lib/validations/mam';
import type { YearTopMovieWithPicks } from '@/lib/validations/year-top';
import { MovieSheetProvider } from './movie-sheet-context';
import { MovieSheetHost } from './movie-sheet-host';

const movie = {
  id: 7,
  title: 'Metropolis',
  originalTitle: 'Metropolis',
  originalLanguage: 'de',
  releaseDate: new Date('1927-01-10'),
  posterUrl: '/p.jpg',
  picks: [],
  totalPoints: 0,
  totalPicks: 0,
} as unknown as MamMovieWithPicks;

const page = () => (
  <NuqsAdapter>
    <MovieSheetProvider>
      <MamMovieCard movie={movie} />
      <Link href="/mam/movie/9">Otra película</Link>
      <MovieSheetHost />
    </MovieSheetProvider>
  </NuqsAdapter>
);
const renderPage = () => render(page());

/** React only needs the method to exist; throwing makes it commit directly. */
const supportViewTransitions = () => {
  Object.assign(document, {
    startViewTransition: () => {
      throw new Error('jsdom cannot animate');
    },
  });
};

/** Not `queueMicrotask` and friends: React needs those to be real. */
const useFakeClock = () =>
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const cardLink = () =>
  document.querySelector<HTMLAnchorElement>('a[href="/mam/movie/7"]')!;
const posters = () => document.querySelectorAll('img[alt="Metropolis"]');
const dialog = () => screen.findByRole('dialog');
/** nuqs writes the URL on a timer; going back before that would go too far. */
const urlWritten = (search = '?movie=7') =>
  waitFor(() => expect(window.location.search).toContain(search));

const answerAtOnce = () =>
  getData.mockResolvedValue({ ok: true, data: { movie } });

beforeEach(() => {
  // Never answers unless a test says so.
  getData.mockReset().mockReturnValue(new Promise(() => {}));
  window.history.replaceState(null, '', '/mam');
  path.current = '/mam';
});

afterEach(async () => {
  if (vi.isFakeTimers()) {
    // nuqs batches URL writes on a timer: leave none behind.
    await act(() => vi.runOnlyPendingTimersAsync());
    vi.useRealTimers();
  } else if (screen.queryByRole('dialog')) {
    // The same with the real clock, or the next test starts with a sheet open.
    await urlWritten('?movie=');
  }
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(document, 'activeViewTransition');
});

describe('MovieSheetHost opened from a MAM card', () => {
  it('shows the title and poster before the data arrives', async () => {
    supportViewTransitions();
    renderPage();

    fireEvent.click(cardLink());

    const sheet = await dialog();
    expect(
      sheet.querySelector('h1')?.textContent
    ).toBe('Metropolis');
    expect(sheet.querySelector('img[alt="Metropolis"]')).toHaveAttribute(
      'src',
      'https://image.tmdb.org/t/p/w500/p.jpg'
    );
    // The card handed its poster over.
    expect(posters()).toHaveLength(1);
  });

  it('holds a quick answer until the poster has landed', async () => {
    useFakeClock();
    supportViewTransitions();
    answerAtOnce();
    renderPage();

    fireEvent.click(cardLink());
    await advance(100);

    const sheet = screen.getByRole('dialog');
    expect(sheet.querySelector('h1')?.textContent).toBe('Metropolis');
    expect(screen.queryByText('detalle')).toBeNull();

    await advance(400);
    expect(screen.getByText('detalle')).toBeInTheDocument();
    expect(getData).toHaveBeenCalledTimes(1);
  });

  it('also waits for a transition still running after the hold', async () => {
    useFakeClock();
    supportViewTransitions();
    answerAtOnce();
    let finish = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    Object.assign(document, { activeViewTransition: { finished } });
    renderPage();

    fireEvent.click(cardLink());
    // Past the hold.
    await advance(600);
    expect(screen.queryByText('detalle')).toBeNull();

    finish();
    await advance(0);
    expect(screen.getByText('detalle')).toBeInTheDocument();
  });

  it('shows a quick answer at once outside a flight', async () => {
    supportViewTransitions();
    answerAtOnce();
    renderPage();

    fireEvent.click(screen.getByRole('link', { name: 'Otra película' }));

    // Shorter than the flight's hold.
    expect(
      await screen.findByText('detalle', {}, { timeout: 300 })
    ).toBeInTheDocument();
  });

  it('gives the card its poster and focus back on close', async () => {
    supportViewTransitions();
    renderPage();
    const link = cardLink();
    link.focus();
    fireEvent.click(link);
    await dialog();
    await urlWritten();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(link.querySelector('img')).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it('adds one history entry when the same card is tapped twice', async () => {
    supportViewTransitions();
    renderPage();
    const push = vi.spyOn(window.history, 'pushState');
    const link = cardLink();

    fireEvent.click(link);
    await dialog();
    await urlWritten();
    fireEvent.click(link);
    // Longer than nuqs holds back a URL write.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(push).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    push.mockRestore();
  });

  it('flies again on forward, but not for the same movie on another page', async () => {
    supportViewTransitions();
    renderPage();
    fireEvent.click(cardLink());
    await dialog();
    await urlWritten();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    window.history.forward();
    expect((await dialog()).querySelector('h1')?.textContent).toBe(
      'Metropolis'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    path.current = '/que-veo';
    window.history.pushState(null, '', '/que-veo?movie=7');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect((await dialog()).querySelector('h1')).toBeNull();
  });

  it('keeps the same sheet when the page changes under it', async () => {
    supportViewTransitions();
    const { rerender } = renderPage();
    fireEvent.click(cardLink());
    const sheet = await dialog();
    await urlWritten();

    // Leaving from inside the sheet: `?movie=` outlives the first commit.
    path.current = '/lists/3';
    rerender(page());

    expect(screen.getAllByRole('dialog')).toEqual([sheet]);
    expect(sheet.querySelector('h1')?.textContent).toBe('Metropolis');
  });

  it('keeps the skeleton for a movie link outside a card', async () => {
    supportViewTransitions();
    renderPage();

    fireEvent.click(screen.getByRole('link', { name: 'Otra película' }));

    const sheet = await dialog();
    expect(sheet.querySelector('h1')).toBeNull();
    expect(sheet.querySelector('img')).toBeNull();
    expect(posters()).toHaveLength(1);
  });

  it('does not fly without document.startViewTransition', async () => {
    renderPage();

    fireEvent.click(cardLink());

    const sheet = await dialog();
    expect(sheet.querySelector('h1')).toBeNull();
    expect(sheet.querySelector('img')).toBeNull();
    expect(posters()).toHaveLength(1);
  });
});

const queVeoMovie = {
  ...movie,
  releaseYear: 1927,
  providers: [],
} as unknown as QueVeoMovie;

const CARDS = [
  {
    name: 'MAM',
    pathname: '/mam',
    card: <MamMovieCard movie={movie} />,
    opener: 'a',
  },
  {
    name: 'Top del Año',
    pathname: '/year-tops/top-10',
    card: <YearTopMovieCard movie={movie as unknown as YearTopMovieWithPicks} />,
    opener: 'a',
  },
  {
    name: '¿Qué veo?',
    pathname: '/que-veo',
    card: <QueVeoCard movie={queVeoMovie} />,
    opener: 'button',
  },
  {
    name: 'lists',
    pathname: '/lists/3',
    card: (
      <FocusCards
        cards={[
          {
            id: 7,
            title: 'Metropolis',
            src: 'https://image.tmdb.org/t/p/w500/p.jpg',
            href: '/lists/movie/7?listId=3',
          },
        ]}
      />
    ),
    opener: 'a',
  },
];

const cardPage = (pathname: string, card: React.ReactNode) => {
  path.current = pathname;
  window.history.replaceState(null, '', pathname);
  return render(
    <NuqsAdapter>
      <MovieSheetProvider>
        <div data-testid="card">{card}</div>
        <RandomPickButton movieIds={[7]} />
        <MovieSheetHost />
      </MovieSheetProvider>
    </NuqsAdapter>
  );
};
const inCard = <T extends Element = HTMLElement>(selector: string) =>
  screen.getByTestId('card').querySelector<T>(selector);
const closeSheet = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

describe.each(CARDS)('the $name card', ({ pathname, card, opener }) => {
  it('hands its poster to the sheet and gets it back with focus', async () => {
    supportViewTransitions();
    cardPage(pathname, card);
    const sizes = inCard('img')!.getAttribute('sizes')!;
    const trigger = inCard(opener)!;
    trigger.focus();

    fireEvent.click(trigger);

    const sheet = await dialog();
    expect(sheet.querySelector('h1')?.textContent).toBe('Metropolis');
    // Same file as the card's, so nothing new is downloaded.
    expect(sheet.querySelector('img')).toHaveAttribute('sizes', sizes);
    expect(inCard('img')).toBeNull();

    await urlWritten();
    await closeSheet();
    expect(inCard('img')).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('keeps the card sizes once the data is in', async () => {
    useFakeClock();
    supportViewTransitions();
    answerAtOnce();
    cardPage(pathname, card);
    const sizes = inCard('img')!.getAttribute('sizes');

    fireEvent.click(inCard(opener)!);
    await advance(500);

    expect(screen.getByText('detalle')).toHaveAttribute('data-flight-sizes', sizes);
  });

  it('does not fly without document.startViewTransition', async () => {
    cardPage(pathname, card);

    fireEvent.click(inCard(opener)!);

    expect((await dialog()).querySelector('h1')).toBeNull();
    expect(inCard('img')).not.toBeNull();
  });

  it('does not fly when the same movie is later opened without a card', async () => {
    supportViewTransitions();
    cardPage(pathname, card);
    fireEvent.click(inCard(opener)!);
    await dialog();
    await urlWritten();
    await closeSheet();

    fireEvent.click(screen.getByRole('button', { name: 'Elegí por mí' }));

    expect((await dialog()).querySelector('h1')).toBeNull();
    expect(inCard('img')).not.toBeNull();
  });
});

describe('the ¿Qué veo? card button', () => {
  it('adds one history entry when tapped twice', async () => {
    supportViewTransitions();
    cardPage('/que-veo', <QueVeoCard movie={queVeoMovie} />);
    const push = vi.spyOn(window.history, 'pushState');
    const button = inCard('button')!;

    fireEvent.click(button);
    await dialog();
    await urlWritten();
    fireEvent.click(button);
    // Longer than nuqs holds back a URL write.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(push).toHaveBeenCalledTimes(1);

    await closeSheet();
    push.mockRestore();
  });

  it('keeps the open sheet when its movie is chosen again without a card', async () => {
    supportViewTransitions();
    cardPage('/que-veo', <QueVeoCard movie={queVeoMovie} />);
    const push = vi.spyOn(window.history, 'pushState');

    fireEvent.click(inCard('button')!);
    await dialog();
    await urlWritten();
    fireEvent.click(
      screen.getByRole('button', { name: 'Elegí por mí', hidden: true })
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(push).toHaveBeenCalledTimes(1);
    // Still paired with its card.
    expect(inCard('img')).toBeNull();

    await closeSheet();
    push.mockRestore();
  });
});
