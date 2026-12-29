// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = { push: vi.fn(), prefetch: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { FilmSlateWrapper } from '@/components/shared/film-slate-wrapper';
import { FilmSlateProvider, useFilmSlate } from './film-slate-context';

function OpenList() {
  const { triggerSlate } = useFilmSlate();
  return (
    <button type="button" onClick={() => triggerSlate('Noir', '/lists/1')}>
      Abrir
    </button>
  );
}

// jsdom has no matchMedia and runs no CSS animations. It has no AnimationEvent
// either, so React listens for the prefixed name.
const endAnimation = (testId: string) =>
  fireEvent(
    screen.getByTestId(testId),
    new Event('webkitAnimationEnd', { bubbles: true })
  );
const openList = ({ reducedMotion }: { reducedMotion: boolean }) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  render(
    <FilmSlateProvider>
      <OpenList />
      <FilmSlateWrapper />
    </FilmSlateProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
};

describe('film slate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('pushes the route after the clap and the hold, then leaves', () => {
    openList({ reducedMotion: false });
    const overlay = screen.getByTestId('film-slate');
    expect(overlay).toHaveTextContent('Noir');

    // The overlay's own entrance ending changes nothing.
    endAnimation('film-slate');
    act(() => vi.advanceTimersByTime(1000));
    expect(router.push).not.toHaveBeenCalled();

    endAnimation('film-slate-hinge');
    act(() => vi.advanceTimersByTime(149));
    expect(router.push).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/lists/1');

    // Stays up while it fades out, and goes when its own animation ends.
    endAnimation('film-slate-hinge');
    expect(screen.getByTestId('film-slate')).toBeInTheDocument();
    endAnimation('film-slate');
    expect(screen.queryByTestId('film-slate')).toBeNull();
  });

  it('pushes at once, with no slate, when motion is reduced', () => {
    openList({ reducedMotion: true });
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/lists/1');
    expect(screen.queryByTestId('film-slate')).toBeNull();
  });
});
