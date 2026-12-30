// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BatchDeckMovie } from './batch-deck-client';

const mocks = vi.hoisted(() => ({
  submitRatingAction: vi.fn(),
  markNotSeenAction: vi.fn(),
  markWantToWatchAction: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastMessage: vi.fn(),
  reduceMotion: true,
}));

vi.mock('@/lib/actions/imdb-lta/submit-rating', () => ({
  submitRatingAction: mocks.submitRatingAction,
}));
vi.mock('@/lib/actions/imdb-lta/mark-not-seen', () => ({
  markNotSeenAction: mocks.markNotSeenAction,
}));
vi.mock('@/lib/actions/imdb-lta/mark-want-to-watch', () => ({
  markWantToWatchAction: mocks.markWantToWatchAction,
}));
vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
    message: mocks.toastMessage,
  },
}));
vi.mock('motion/react', async () => {
  const actual =
    await vi.importActual<typeof import('motion/react')>('motion/react');
  return { ...actual, useReducedMotion: () => mocks.reduceMotion };
});

import { BatchDeckClient } from './batch-deck-client';
import { resetBatchVotes } from './batch-votes';

function movie(id: number, title: string): BatchDeckMovie {
  return {
    id,
    title,
    originalTitle: title,
    releaseDate: '2025-01-01T00:00:00.000Z',
    posterUrl: '',
    imdbId: `tt${id}`,
    userNominated: false,
  };
}

function deckElement(deck = [movie(1, 'First'), movie(2, 'Second')]) {
  return (
    <BatchDeckClient
      batch={{ id: 1, number: 1, openedAt: '2026-01-01' }}
      deck={deck}
      doneCount={10 - deck.length}
      skippedCount={0}
      totalInBatch={10}
      participation={{
        done: [{ userId: 'u2', name: 'Bea', doneCount: 10 }],
        pending: [
          { userId: 'me', name: 'Ana', doneCount: 9 },
          { userId: 'u3', name: 'Carlos', doneCount: 4 },
        ],
      }}
      currentUserId="me"
      isRatingOpen
    />
  );
}

function renderDeck(deck?: BatchDeckMovie[]) {
  return render(deckElement(deck));
}

describe('BatchDeckClient', () => {
  beforeEach(() => {
    mocks.submitRatingAction.mockReset();
    mocks.markNotSeenAction.mockReset();
    mocks.markWantToWatchAction.mockReset();
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
    mocks.toastMessage.mockReset();
    mocks.reduceMotion = true;
    resetBatchVotes();
  });

  // As the two mounted routes, /imdb-lta and /imdb-lta/lote, with the same props.
  function renderTwoDecks() {
    const first = renderDeck();
    const second = renderDeck();
    return {
      here: within(first.container),
      there: within(second.container),
      rerenderThere: (deck: BatchDeckMovie[]) =>
        second.rerender(deckElement(deck)),
    };
  }

  it('a vote in one deck removes the card from the other and counts it once', async () => {
    const user = userEvent.setup();
    mocks.markNotSeenAction.mockResolvedValue({ ok: true });
    const { here, there, rerenderThere } = renderTwoDecks();

    await user.click(here.getByRole('button', { name: 'No la vi' }));

    for (const deck of [here, there]) {
      expect(deck.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
      expect(deck.getByText('9 / 10')).toBeInTheDocument();
      expect(deck.getByRole('link', { name: '1 no vista' })).toBeInTheDocument();
    }

    // Fresh props: the server no longer lists the movie and already counts it.
    rerenderThere([movie(2, 'Second')]);
    expect(there.getByText('9 / 10')).toBeInTheDocument();
  });

  it('a failed save brings the card back in both decks', async () => {
    const user = userEvent.setup();
    let resolveSave: (value: unknown) => void = () => {};
    mocks.submitRatingAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    const { here, there } = renderTwoDecks();

    await user.click(here.getByRole('button', { name: '8' }));
    expect(there.getByRole('heading', { name: 'Second' })).toBeInTheDocument();

    resolveSave({ ok: false, error: 'No se pudo guardar' });

    for (const deck of [here, there]) {
      expect(
        await deck.findByRole('heading', { name: 'First' })
      ).toBeInTheDocument();
      expect(deck.getByText('8 / 10')).toBeInTheDocument();
    }
  });

  it('keeps the flying card when fresh props arrive before it lands', async () => {
    const user = userEvent.setup();
    mocks.reduceMotion = false;
    mocks.submitRatingAction.mockResolvedValue({ ok: true });
    const view = renderDeck();

    await user.click(screen.getByRole('button', { name: '8' }));
    view.rerender(deckElement([movie(2, 'Second')]));

    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Second' })
    ).toBeInTheDocument();
  });

  it('leaves the next card clickable while the previous score is still saving', async () => {
    const user = userEvent.setup();
    let resolveSave: (value: unknown) => void = () => {};
    mocks.submitRatingAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );

    renderDeck();
    await user.click(screen.getByRole('button', { name: '8' }));

    expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '7' })).toBeEnabled();
    expect(mocks.submitRatingAction).toHaveBeenCalledWith(1, 8);

    resolveSave({ ok: true, id: 1, movieId: 1, score: 8 });
    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalled();
    });
    expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
  });

  it('puts a failed "no la vi" back and rolls the skipped count back', async () => {
    const user = userEvent.setup();
    mocks.markNotSeenAction.mockResolvedValue({
      ok: false,
      error: 'No se pudo guardar',
    });

    renderDeck();
    await user.click(screen.getByRole('button', { name: 'No la vi' }));

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith('No se pudo guardar');
    });
    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: '1 no vista' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No la vi' })).toBeEnabled();
  });

  it('"Quiero ver" calls the action with the movie id and advances', async () => {
    const user = userEvent.setup();
    mocks.markWantToWatchAction.mockResolvedValue({
      ok: true,
      movieId: 1,
      skipped: true,
      wantToWatch: true,
    });

    renderDeck();
    await user.click(screen.getByRole('button', { name: 'Quiero ver' }));

    expect(mocks.markWantToWatchAction).toHaveBeenCalledWith(1);
    expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument();
    await waitFor(() => {
      expect(mocks.toastMessage).toHaveBeenCalledWith(
        'Agregada a Quiero ver',
        expect.objectContaining({
          description: 'Queda en Tus puntajes → Quiero ver.',
        })
      );
    });
  });

  it('puts a failed "quiero ver" back', async () => {
    const user = userEvent.setup();
    mocks.markWantToWatchAction.mockResolvedValue({
      ok: false,
      error: 'No se pudo guardar',
    });

    renderDeck();
    await user.click(screen.getByRole('button', { name: 'Quiero ver' }));

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith('No se pudo guardar');
    });
    expect(screen.getByRole('heading', { name: 'First' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quiero ver' })).toBeEnabled();
  });

  it('lists who finished the lote once the viewer finishes it', async () => {
    const user = userEvent.setup();
    mocks.submitRatingAction.mockResolvedValue({
      ok: true,
      id: 1,
      movieId: 1,
      score: 8,
    });

    renderDeck([movie(1, 'Last')]);
    expect(
      screen.queryByRole('region', { name: 'Ya votaron' })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '8' }));

    const done = screen.getByRole('region', { name: 'Ya votaron' });
    expect(within(done).getByText('Ana')).toBeInTheDocument();
    expect(within(done).getByText('Bea')).toBeInTheDocument();
    const pending = screen.getByRole('region', { name: 'Faltan votar' });
    expect(within(pending).getByText('Carlos')).toBeInTheDocument();
    expect(within(pending).getByText('4/10')).toBeInTheDocument();
    expect(within(pending).queryByText('Ana')).not.toBeInTheDocument();
  });
});
