import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  createList: vi.fn(),
  createOpenList: vi.fn(),
  getListById: vi.fn(),
  addMovieToList: vi.fn(),
  removeMovieFromList: vi.fn(),
  setListStatus: vi.fn(),
  getListMovies: vi.fn(),
  getMovieById: vi.fn(),
  notifyListOpened: vi.fn(),
  notifyListMovieAdded: vi.fn(),
  notifyListClosed: vi.fn(),
  notifyListApproved: vi.fn(),
  isListOpenAnnounced: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/api/lists', async (importOriginal) => ({
  listMoviesSchema: (await importOriginal<typeof import('@/lib/api/lists')>())
    .listMoviesSchema,
  createList: mocks.createList,
  createOpenList: mocks.createOpenList,
  getListById: mocks.getListById,
  addMovieToList: mocks.addMovieToList,
  removeMovieFromList: mocks.removeMovieFromList,
  setListStatus: mocks.setListStatus,
  getListMovies: mocks.getListMovies,
}));
vi.mock('@/lib/tmdb', () => ({ getMovieById: mocks.getMovieById }));
vi.mock('@/lib/api/list-notifications', () => ({
  notifyListOpened: mocks.notifyListOpened,
  notifyListMovieAdded: mocks.notifyListMovieAdded,
  notifyListClosed: mocks.notifyListClosed,
  notifyListApproved: mocks.notifyListApproved,
  isListOpenAnnounced: mocks.isListOpenAnnounced,
}));
// `after` only works inside a request; run the callback right away.
vi.mock('next/server', () => ({
  after: (task: () => Promise<unknown>) => {
    void task();
  },
}));

import { AppError } from '@/lib/errors';
import { TelegramSendError } from '@/lib/utils/telegram-error';
import { createListAction } from './create-list';
import { addListMovieAction } from './add-list-movie';
import { removeListMovieAction } from './remove-list-movie';
import { closeListAction } from './close-list';
import { reopenListAction } from './reopen-list';
import { approveListAction } from './approve-list';
import { resendListAnnouncementAction } from './resend-list-announcement';
import { loadMoreMoviesAction } from './load-more-movies';
import { previewMoviesAction } from './preview-list';

const completeInput = {
  mode: 'complete',
  name: 'Best of 2025',
  description: 'Lo mejor',
  letterboxdUrl: 'https://letterboxd.com/list/x',
  imgUrl: 'https://img/x.jpg',
  tags: 'a, b',
  ownerId: 'owner',
  movies: 'tt1234567, tt7654321',
} as const;

const openInput = {
  mode: 'open',
  name: 'Abierta',
  description: 'Sumen pelis',
  letterboxdUrl: '',
  imgUrl: 'https://img/x.jpg',
  tags: 'a',
  ownerId: 'owner',
  exampleMovieId: 'tt1234567',
} as const;

describe('createListAction (admin only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(createListAction(completeInput as never)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.createList).not.toHaveBeenCalled();
  });

  it('rejects non-admin users', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u', role: 'user' } });
    await expect(createListAction(completeInput as never)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.createList).not.toHaveBeenCalled();
    expect(mocks.createOpenList).not.toHaveBeenCalled();
  });

  it('rejects input without an owner', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    await expect(
      createListAction({ ...completeInput, ownerId: '' } as never)
    ).resolves.toMatchObject({ ok: false });
    expect(mocks.createList).not.toHaveBeenCalled();
  });

  it('creates a complete list for admins and revalidates /lists', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    await expect(createListAction(completeInput as never)).resolves.toEqual({ ok: true });
    expect(mocks.createList).toHaveBeenCalledWith({
      data: completeInput,
      createdById: 'a',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/lists');
  });

  it('creates an open list for admins', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    mocks.createOpenList.mockResolvedValue({ id: 1 });
    await expect(createListAction(openInput as never)).resolves.toEqual({ ok: true });
    expect(mocks.createOpenList).toHaveBeenCalledWith({
      data: openInput,
      createdById: 'a',
    });
    expect(mocks.createList).not.toHaveBeenCalled();
  });

  it('announces an open list on Telegram', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    mocks.createOpenList.mockResolvedValue({ id: 9 });
    await createListAction(openInput as never);
    expect(mocks.notifyListOpened).toHaveBeenCalledWith(9);
  });

  it('a complete list is not announced', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    await createListAction(completeInput as never);
    expect(mocks.notifyListOpened).not.toHaveBeenCalled();
  });

  it('create returns telegramFailed when the announcement fails, and the list still exists', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    mocks.createOpenList.mockResolvedValue({ id: 9 });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.notifyListOpened.mockRejectedValue(new TelegramSendError('telegram down'));
    await expect(createListAction(openInput as never)).resolves.toEqual({
      ok: true,
      telegramFailed: true,
    });
    expect(mocks.createOpenList).toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith('/lists');
    expect(warn).toHaveBeenCalled();
  });

  it('create logs a non-Telegram announce failure as an error, still telegramFailed', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    mocks.createOpenList.mockResolvedValue({ id: 9 });
    mocks.notifyListOpened.mockRejectedValue(new Error('prisma exploded'));
    await expect(createListAction(openInput as never)).resolves.toEqual({
      ok: true,
      telegramFailed: true,
    });
    expect(error).toHaveBeenCalled();
  });

  it('shows an admin a known error, but never a raw one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getSession.mockResolvedValue({ user: { id: 'a', role: 'admin' } });
    mocks.createList.mockRejectedValueOnce(
      new AppError('El dueño elegido no existe')
    );
    await expect(createListAction(completeInput as never)).resolves.toEqual({
      ok: false,
      error: 'El dueño elegido no existe',
    });
    mocks.createList.mockRejectedValueOnce(
      new Error('Invalid prisma.list.create() invocation: connection refused')
    );
    await expect(createListAction(completeInput as never)).resolves.toEqual({
      ok: false,
      error: 'Error al crear la lista',
    });
  });
});

beforeEach(() => {
  mocks.notifyListOpened.mockResolvedValue(undefined);
  mocks.notifyListMovieAdded.mockResolvedValue(undefined);
  mocks.notifyListClosed.mockResolvedValue(undefined);
  mocks.notifyListApproved.mockResolvedValue(undefined);
  mocks.isListOpenAnnounced.mockResolvedValue(false);
});

const openList = { id: 1, status: 'OPEN', ownerId: 'owner' };
const closedList = { id: 1, status: 'CLOSED', ownerId: 'owner' };
const publishedList = { id: 1, status: 'PUBLISHED', ownerId: 'owner' };
const asUser = (id: string, role = 'user') =>
  mocks.getSession.mockResolvedValue({ user: { id, role } });

describe('addListMovieAction', () => {
  const input = { listId: 1, movieId: 5 };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getListById.mockResolvedValue(openList);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.addMovieToList).not.toHaveBeenCalled();
  });

  it('validates input', async () => {
    asUser('m');
    await expect(addListMovieAction({ listId: 0, movieId: 5 })).resolves.toMatchObject({ ok: false });
    await expect(addListMovieAction({ listId: 1, movieId: -1 })).resolves.toMatchObject({ ok: false });
    expect(mocks.addMovieToList).not.toHaveBeenCalled();
  });

  it('fails when the list does not exist', async () => {
    asUser('m');
    mocks.getListById.mockResolvedValue(null);
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: false, error: 'Lista no encontrada' });
  });

  it('rejects when the permission rule says no', async () => {
    asUser('m');
    mocks.getListById.mockResolvedValue(publishedList);
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    mocks.getListById.mockResolvedValue(closedList);
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.addMovieToList).not.toHaveBeenCalled();
  });

  it('lets any member add to an open list and records who added it', async () => {
    asUser('m');
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: true });
    expect(mocks.addMovieToList).toHaveBeenCalledWith({
      listId: 1,
      movieId: 5,
      addedById: 'm',
      expectedStatus: 'OPEN',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/lists');
    expect(revalidatePath).toHaveBeenCalledWith('/lists/1');
  });

  it('adding to an open list posts the movie', async () => {
    asUser('m');
    await addListMovieAction(input);
    expect(mocks.notifyListMovieAdded).toHaveBeenCalledWith(1, 5, 'm');
  });

  it('adding during review does not post', async () => {
    asUser('owner');
    mocks.getListById.mockResolvedValue(closedList);
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: true });
    expect(mocks.addMovieToList).toHaveBeenCalled();
    expect(mocks.notifyListMovieAdded).not.toHaveBeenCalled();
  });

  it('does not post when the add fails', async () => {
    asUser('m');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.addMovieToList.mockRejectedValueOnce(new Error('boom'));
    await addListMovieAction(input);
    expect(mocks.notifyListMovieAdded).not.toHaveBeenCalled();
  });

  it('still succeeds when the Telegram post fails', async () => {
    asUser('m');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.notifyListMovieAdded.mockRejectedValue(new Error('telegram down'));
    await expect(addListMovieAction(input)).resolves.toEqual({ ok: true });
  });
});

describe('removeListMovieAction', () => {
  const input = { listId: 1, movieId: 5 };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(removeListMovieAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.removeMovieFromList).not.toHaveBeenCalled();
  });

  it('validates input', async () => {
    asUser('m');
    await expect(removeListMovieAction({ listId: 1, movieId: 0 })).resolves.toMatchObject({ ok: false });
    expect(mocks.removeMovieFromList).not.toHaveBeenCalled();
  });

  it('hands the actor to the data layer, which checks the permission under the lock', async () => {
    asUser('m');
    await expect(removeListMovieAction(input)).resolves.toEqual({ ok: true });
    expect(mocks.removeMovieFromList).toHaveBeenCalledWith({
      listId: 1,
      movieId: 5,
      actor: { userId: 'm', role: 'user' },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/lists/1');
  });

  it('returns the data layer refusal instead of throwing', async () => {
    asUser('other');
    mocks.removeMovieFromList.mockRejectedValue(new AppError('No autorizado'));
    await expect(removeListMovieAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
  });

  it('hides unexpected errors behind a generic message', async () => {
    asUser('m');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.removeMovieFromList.mockRejectedValue(new Error('connection refused at db:5432'));
    await expect(removeListMovieAction(input)).resolves.toEqual({
      ok: false,
      error: 'Error al quitar la película',
    });
  });
});

describe('closeListAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getListById.mockResolvedValue(openList);
    mocks.setListStatus.mockResolvedValue(true);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(closeListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
  });

  it('validates input', async () => {
    asUser('a', 'admin');
    await expect(closeListAction({ listId: 'x' } as never)).resolves.toMatchObject({ ok: false });
  });

  it('rejects non-admins, even the owner', async () => {
    asUser('owner');
    await expect(closeListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.setListStatus).not.toHaveBeenCalled();
  });

  it('lets an admin close an open list', async () => {
    asUser('a', 'admin');
    await expect(closeListAction({ listId: 1 })).resolves.toEqual({ ok: true });
    expect(mocks.setListStatus).toHaveBeenCalledWith({
      listId: 1,
      from: 'OPEN',
      to: 'CLOSED',
    });
    expect(mocks.notifyListClosed).toHaveBeenCalledWith(1, expect.any(Date));
  });

  it('does not post when the transition did not apply', async () => {
    asUser('a', 'admin');
    mocks.setListStatus.mockResolvedValue(false);
    await closeListAction({ listId: 1 });
    expect(mocks.notifyListClosed).not.toHaveBeenCalled();
  });

  it('reports a stale state when the transition did not apply', async () => {
    asUser('a', 'admin');
    mocks.setListStatus.mockResolvedValue(false);
    await expect(closeListAction({ listId: 1 })).resolves.toMatchObject({ ok: false });
  });
});

describe('reopenListAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getListById.mockResolvedValue(closedList);
    mocks.setListStatus.mockResolvedValue(true);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(reopenListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
  });

  it('validates input', async () => {
    asUser('a', 'admin');
    await expect(reopenListAction({ listId: -3 })).resolves.toMatchObject({ ok: false });
  });

  it('rejects the owner', async () => {
    asUser('owner');
    await expect(reopenListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.setListStatus).not.toHaveBeenCalled();
  });

  it('lets an admin reopen a closed list', async () => {
    asUser('a', 'admin');
    await expect(reopenListAction({ listId: 1 })).resolves.toEqual({ ok: true });
    expect(mocks.setListStatus).toHaveBeenCalledWith({
      listId: 1,
      from: 'CLOSED',
      to: 'OPEN',
    });
  });
});

describe('approveListAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getListById.mockResolvedValue(closedList);
    mocks.setListStatus.mockResolvedValue(true);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(approveListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
  });

  it('validates input', async () => {
    asUser('owner');
    await expect(approveListAction({ listId: 0 })).resolves.toMatchObject({ ok: false });
  });

  it('rejects a member who is not the owner', async () => {
    asUser('someone');
    await expect(approveListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.setListStatus).not.toHaveBeenCalled();
  });

  it('rejects approving a list that is still open', async () => {
    asUser('owner');
    mocks.getListById.mockResolvedValue(openList);
    await expect(approveListAction({ listId: 1 })).resolves.toEqual({ ok: false, error: 'No autorizado' });
  });

  it('lets the owner approve', async () => {
    asUser('owner');
    await expect(approveListAction({ listId: 1 })).resolves.toEqual({ ok: true });
    expect(mocks.setListStatus).toHaveBeenCalledWith({
      listId: 1,
      from: 'CLOSED',
      to: 'PUBLISHED',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/lists');
    expect(mocks.notifyListApproved).toHaveBeenCalledWith(1);
  });

  it('lets an admin approve as fallback', async () => {
    asUser('a', 'admin');
    await expect(approveListAction({ listId: 1 })).resolves.toEqual({ ok: true });
  });
});

describe('resendListAnnouncementAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getListById.mockResolvedValue(openList);
    mocks.notifyListOpened.mockResolvedValue(undefined);
    mocks.isListOpenAnnounced.mockResolvedValue(false);
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
  });

  it('only admins can resend the announcement, only while open', async () => {
    asUser('owner');
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.notifyListOpened).not.toHaveBeenCalled();

    asUser('a', 'admin');
    mocks.getListById.mockResolvedValue(closedList);
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toMatchObject({
      ok: false,
    });
    expect(mocks.notifyListOpened).not.toHaveBeenCalled();

    mocks.getListById.mockResolvedValue(openList);
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toEqual({ ok: true });
    expect(mocks.notifyListOpened).toHaveBeenCalledWith(1);
  });

  it('refuses when the announcement was already sent', async () => {
    asUser('a', 'admin');
    mocks.isListOpenAnnounced.mockResolvedValue(true);
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toMatchObject({
      ok: false,
    });
    expect(mocks.notifyListOpened).not.toHaveBeenCalled();
  });

  it('returns an error instead of throwing when Telegram fails', async () => {
    asUser('a', 'admin');
    mocks.notifyListOpened.mockRejectedValue(new TelegramSendError('telegram down'));
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toEqual({
      ok: false,
      error: 'No se pudo enviar el anuncio de Telegram',
    });
  });

  it('gives the fallback for a non-Telegram failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    asUser('a', 'admin');
    mocks.notifyListOpened.mockRejectedValue(new Error('prisma exploded'));
    await expect(resendListAnnouncementAction({ listId: 1 })).resolves.toEqual({
      ok: false,
      error: 'Error al reenviar el anuncio',
    });
  });
});

describe('loadMoreMoviesAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(loadMoreMoviesAction({ listId: 1 } as never)).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.getListMovies).not.toHaveBeenCalled();
  });

  it('rejects invalid input', async () => {
    asUser('m');
    await expect(
      loadMoreMoviesAction({ listId: 'x' } as never)
    ).resolves.toMatchObject({ ok: false });
    expect(mocks.getListMovies).not.toHaveBeenCalled();
  });

  it('delegates to getListMovies with the parsed input', async () => {
    asUser('m');
    mocks.getListMovies.mockResolvedValue({ movies: [] });
    await expect(
      loadMoreMoviesAction({ listId: 1, skip: 20, take: 20 } as never)
    ).resolves.toEqual({ ok: true, movies: [] });
    expect(mocks.getListMovies).toHaveBeenCalledWith(
      expect.objectContaining({ listId: 1, skip: 20, take: 20 })
    );
  });
});

describe('previewMoviesAction (admin only)', () => {
  const A = 'tt1234567';
  const B = 'tt7654321';

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getMovieById.mockReset();
    asUser('a', 'admin');
  });

  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(previewMoviesAction([A])).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.getMovieById).not.toHaveBeenCalled();
  });

  it('rejects non-admin users', async () => {
    asUser('m');
    await expect(previewMoviesAction([A])).resolves.toEqual({ ok: false, error: 'No autorizado' });
    expect(mocks.getMovieById).not.toHaveBeenCalled();
  });

  it('requires at least one IMDb id', async () => {
    await expect(previewMoviesAction([])).resolves.toEqual({
      ok: false,
      error: 'No se proporcionaron IDs de IMDB',
    });
    expect(mocks.getMovieById).not.toHaveBeenCalled();
  });

  it('rejects malformed IMDb ids', async () => {
    await expect(previewMoviesAction(['tt1', A])).resolves.toMatchObject({ ok: false });
    expect(mocks.getMovieById).not.toHaveBeenCalled();
  });

  it('maps TMDB data to previews, keeping the input order', async () => {
    mocks.getMovieById.mockImplementation(async (imdbId: string) => ({
      title: `Title ${imdbId}`,
      original_title: `Original ${imdbId}`,
      poster_path: `https://img/${imdbId}.jpg`,
      imdbId,
    }));

    await expect(previewMoviesAction([A, B])).resolves.toEqual({
      ok: true,
      previews: [
        { title: `Title ${A}`, originalTitle: `Original ${A}`, posterUrl: `https://img/${A}.jpg`, imdbId: A },
        { title: `Title ${B}`, originalTitle: `Original ${B}`, posterUrl: `https://img/${B}.jpg`, imdbId: B },
      ],
    });
  });

  it('falls back to an empty poster url', async () => {
    mocks.getMovieById.mockResolvedValue({
      title: 'A',
      original_title: 'A',
      poster_path: '',
      imdbId: A,
    });
    const result = await previewMoviesAction([A]);
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.previews[0].posterUrl).toBe('');
  });

  it('fails the whole preview naming the first movie TMDB could not resolve', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getMovieById.mockResolvedValue(null);
    await expect(previewMoviesAction([B])).resolves.toEqual({
      ok: false,
      error: `No se pudo obtener la información de la película ${B}`,
    });
  });

  it('hides an unexpected TMDB error behind the fallback', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.getMovieById.mockRejectedValue(new Error('fetch failed: 500'));
    await expect(previewMoviesAction([B])).resolves.toEqual({
      ok: false,
      error: 'Error al obtener la vista previa',
    });
  });
});
