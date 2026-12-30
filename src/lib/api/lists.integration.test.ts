import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/tmdb', () => ({
  getMovieById: vi.fn(),
  getMovieDetailsFull: vi.fn(),
}));

import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createUser } from '../../../tests/integration/factories';
import {
  addMovieToList,
  createOpenList,
  getListForMovie,
  getListMovies,
  getListsContainingMovie,
  getOpenListToFill,
  hasListTitleMatch,
  removeMovieFromList,
  setListStatus,
} from './lists';
import { NO_MOVIE_FILTERS, type MovieFilters } from '../movie-filters';

const openListData = (ownerId: string, exampleMovieId?: string) =>
  ({
    mode: 'open',
    name: 'Abierta',
    description: 'Sumen pelis',
    letterboxdUrl: '',
    imgUrl: 'https://img.example.com/x.jpg',
    tags: 'a',
    ownerId,
    exampleMovieId,
  }) as const;

beforeEach(async () => {
  await resetDatabase();
});

describe('createOpenList', () => {
  it('creates an OPEN list owned by the member, with their name as createdBy', async () => {
    const [admin, owner] = [await createUser(), await createUser({ name: 'Ana' })];
    const list = await createOpenList({
      data: openListData(owner.id),
      createdById: admin.id,
    });

    expect(list).toMatchObject({ status: 'OPEN', ownerId: owner.id, createdBy: 'Ana' });
  });

  it('seeds the example movie and records who added it', async () => {
    const [admin, owner] = [await createUser(), await createUser()];
    const movie = await createMovie();
    const list = await createOpenList({
      data: openListData(owner.id, movie.imdbId),
      createdById: admin.id,
    });

    const rows = await prisma.movieList.findMany({ where: { listId: list.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ movieId: movie.id, addedById: admin.id });
  });

  it('rejects an unknown or banned owner', async () => {
    const admin = await createUser();
    const banned = await createUser({ banned: true });
    await expect(
      createOpenList({ data: openListData('nope'), createdById: admin.id })
    ).rejects.toThrow('El dueño elegido no existe');
    await expect(
      createOpenList({ data: openListData(banned.id), createdById: admin.id })
    ).rejects.toThrow('El dueño elegido no existe');
  });
});

describe('addMovieToList / removeMovieFromList', () => {
  it('records addedById and rejects a duplicate cleanly', async () => {
    const [admin, member] = [await createUser(), await createUser()];
    const movie = await createMovie();
    const list = await createOpenList({
      data: openListData(admin.id),
      createdById: admin.id,
    });

    await addMovieToList({ listId: list.id, movieId: movie.id, addedById: member.id, expectedStatus: 'OPEN' });
    const row = await prisma.movieList.findFirstOrThrow({ where: { listId: list.id } });
    expect(row.addedById).toBe(member.id);

    await expect(
      addMovieToList({ listId: list.id, movieId: movie.id, addedById: admin.id, expectedStatus: 'OPEN' })
    ).rejects.toThrow('La película ya está en la lista');
    expect(await prisma.movieList.count({ where: { listId: list.id } })).toBe(1);
  });

  it('rejects a movie that does not exist', async () => {
    const admin = await createUser();
    const list = await createOpenList({
      data: openListData(admin.id),
      createdById: admin.id,
    });
    await expect(
      addMovieToList({ listId: list.id, movieId: 999999, addedById: admin.id, expectedStatus: 'OPEN' })
    ).rejects.toThrow('Película no encontrada');
  });

  it('removes the movie and exposes who added the rest', async () => {
    const [admin, member] = [await createUser({ name: 'Bea' }), await createUser()];
    const [a, b] = [await createMovie(), await createMovie()];
    const list = await createOpenList({
      data: openListData(admin.id),
      createdById: admin.id,
    });
    await addMovieToList({ listId: list.id, movieId: a.id, addedById: admin.id, expectedStatus: 'OPEN' });
    await addMovieToList({ listId: list.id, movieId: b.id, addedById: member.id, expectedStatus: 'OPEN' });

    await removeMovieFromList({ listId: list.id, movieId: b.id, actor: { userId: member.id, role: 'user' } });

    const { movies } = await getListMovies({ listId: list.id, take: 20, skip: 0 });
    expect(movies.map((m) => m.id)).toEqual([a.id]);
    expect(movies[0]!.MovieList[0]).toMatchObject({
      addedById: admin.id,
      addedBy: { name: 'Bea' },
    });
  });
});

describe('writes against the locked, current list state', () => {
  it('add with a stale expected status changes nothing', async () => {
    const admin = await createUser();
    const [a, b] = [await createMovie(), await createMovie()];
    const list = await createOpenList({ data: openListData(admin.id), createdById: admin.id });
    await addMovieToList({ listId: list.id, movieId: a.id, addedById: admin.id, expectedStatus: 'OPEN' });
    await setListStatus({ listId: list.id, from: 'OPEN', to: 'CLOSED' });

    await expect(
      addMovieToList({ listId: list.id, movieId: b.id, addedById: admin.id, expectedStatus: 'OPEN' })
    ).rejects.toThrow('La lista cambió de estado. Recargá la página.');

    const rows = await prisma.movieList.findMany({ where: { listId: list.id } });
    expect(rows.map((r) => r.movieId)).toEqual([a.id]);
  });

  it('remove checks the permission against the current status and adder', async () => {
    const [owner, member, other] = [await createUser(), await createUser(), await createUser()];
    const movie = await createMovie();
    const list = await createOpenList({ data: openListData(owner.id), createdById: owner.id });
    await addMovieToList({ listId: list.id, movieId: movie.id, addedById: member.id, expectedStatus: 'OPEN' });
    const as = (u: { id: string }, role = 'user') => ({ userId: u.id, role });
    const remaining = () => prisma.movieList.count({ where: { listId: list.id } });

    // Someone else cannot remove the member's movie while the list is open.
    await expect(
      removeMovieFromList({ listId: list.id, movieId: movie.id, actor: as(other) })
    ).rejects.toThrow('No autorizado');
    expect(await remaining()).toBe(1);

    // Once closed, even the adder can no longer remove it; the owner can.
    await setListStatus({ listId: list.id, from: 'OPEN', to: 'CLOSED' });
    await expect(
      removeMovieFromList({ listId: list.id, movieId: movie.id, actor: as(member) })
    ).rejects.toThrow('No autorizado');
    expect(await remaining()).toBe(1);

    await removeMovieFromList({ listId: list.id, movieId: movie.id, actor: as(owner) });
    expect(await remaining()).toBe(0);

    await expect(
      removeMovieFromList({ listId: list.id, movieId: movie.id, actor: as(owner) })
    ).rejects.toThrow('La película no está en la lista');
  });
});

describe('getListForMovie', () => {
  it('returns the list whatever its status, only when the movie is in it', async () => {
    const admin = await createUser();
    const [inList, notInList] = [await createMovie(), await createMovie()];
    const list = await createOpenList({ data: openListData(admin.id), createdById: admin.id });
    await addMovieToList({ listId: list.id, movieId: inList.id, addedById: admin.id, expectedStatus: 'OPEN' });

    expect((await getListForMovie({ listId: list.id, movieId: inList.id }))?.id).toBe(list.id);
    expect(await getListForMovie({ listId: list.id, movieId: notInList.id })).toBeNull();
  });
});

describe('setListStatus', () => {
  const makeList = async () => {
    const admin = await createUser();
    return createOpenList({ data: openListData(admin.id), createdById: admin.id });
  };

  it('allows OPEN -> CLOSED -> OPEN and CLOSED -> PUBLISHED', async () => {
    const list = await makeList();
    expect(await setListStatus({ listId: list.id, from: 'OPEN', to: 'CLOSED' })).toBe(true);
    expect(await setListStatus({ listId: list.id, from: 'CLOSED', to: 'OPEN' })).toBe(true);
    expect(await setListStatus({ listId: list.id, from: 'OPEN', to: 'CLOSED' })).toBe(true);
    expect(await setListStatus({ listId: list.id, from: 'CLOSED', to: 'PUBLISHED' })).toBe(true);
    const stored = await prisma.list.findUniqueOrThrow({ where: { id: list.id } });
    expect(stored.status).toBe('PUBLISHED');
  });

  it('changes nothing on an illegal transition', async () => {
    const list = await makeList();
    expect(await setListStatus({ listId: list.id, from: 'OPEN', to: 'PUBLISHED' })).toBe(false);
    await setListStatus({ listId: list.id, from: 'OPEN', to: 'CLOSED' });
    await setListStatus({ listId: list.id, from: 'CLOSED', to: 'PUBLISHED' });
    // A published list is final.
    expect(await setListStatus({ listId: list.id, from: 'PUBLISHED', to: 'OPEN' })).toBe(false);
    expect(await setListStatus({ listId: list.id, from: 'PUBLISHED', to: 'CLOSED' })).toBe(false);
    const stored = await prisma.list.findUniqueOrThrow({ where: { id: list.id } });
    expect(stored.status).toBe('PUBLISHED');
  });

  it('changes nothing when the current status is not the expected one', async () => {
    const list = await makeList();
    // The list is OPEN, the caller thinks it is CLOSED.
    expect(await setListStatus({ listId: list.id, from: 'CLOSED', to: 'PUBLISHED' })).toBe(false);
    const stored = await prisma.list.findUniqueOrThrow({ where: { id: list.id } });
    expect(stored.status).toBe('OPEN');
  });
});

describe('getListsContainingMovie', () => {
  it('only returns published lists', async () => {
    const admin = await createUser();
    const movie = await createMovie();
    const open = await createOpenList({ data: openListData(admin.id), createdById: admin.id });
    const closed = await createOpenList({ data: openListData(admin.id), createdById: admin.id });
    const published = await createOpenList({ data: openListData(admin.id), createdById: admin.id });
    for (const list of [open, closed, published]) {
      await addMovieToList({ listId: list.id, movieId: movie.id, addedById: admin.id, expectedStatus: 'OPEN' });
    }
    await setListStatus({ listId: closed.id, from: 'OPEN', to: 'CLOSED' });
    await setListStatus({ listId: published.id, from: 'OPEN', to: 'CLOSED' });
    await setListStatus({ listId: published.id, from: 'CLOSED', to: 'PUBLISHED' });

    const lists = await getListsContainingMovie(movie.id);
    expect(lists.map((l) => l.id)).toEqual([published.id]);
  });
});

describe('getOpenListToFill', () => {
  it('returns the newest open list the member added nothing to', async () => {
    const [admin, member] = [await createUser(), await createUser()];
    const movie = await createMovie();
    const make = () => createOpenList({ data: openListData(admin.id), createdById: admin.id });
    const add = (listId: number, addedById: string) =>
      addMovieToList({ listId, movieId: movie.id, addedById, expectedStatus: 'OPEN' });

    const othersOnly = await make();
    const added = await make();
    const closed = await make();
    const published = await make();
    await add(othersOnly.id, admin.id);
    await add(added.id, member.id);
    await setListStatus({ listId: closed.id, from: 'OPEN', to: 'CLOSED' });
    await setListStatus({ listId: published.id, from: 'OPEN', to: 'CLOSED' });
    await setListStatus({ listId: published.id, from: 'CLOSED', to: 'PUBLISHED' });

    expect((await getOpenListToFill(member.id))?.id).toBe(othersOnly.id);

    const newer = await make();
    expect((await getOpenListToFill(member.id))?.id).toBe(newer.id);
  });
});

describe('getListMovies with movie filters', () => {
  const genres = (...names: string[]) => ({
    create: names.map((name) => ({
      genre: { connectOrCreate: { where: { name }, create: { name } } },
    })),
  });

  const listWith = async (movies: { id: number }[]) => {
    const admin = await createUser();
    const list = await createOpenList({ data: openListData(admin.id), createdById: admin.id });
    await prisma.movieList.createMany({
      data: movies.map((movie) => ({ movieId: movie.id, listId: list.id })),
    });
    return list;
  };

  const find = async (listId: number, some: Partial<MovieFilters>) => {
    const result = await getListMovies({
      listId,
      take: 20,
      skip: 0,
      filters: { ...NO_MOVIE_FILTERS, ...some },
    });
    expect(result.totalMovies).toBe(result.movies.length);
    return result.movies.map((m) => m.id).toSorted((a, b) => a - b);
  };

  it('two genres need both, and a movie of another list never appears', async () => {
    const both = await createMovie({ genres: genres('Comedy', 'Romance') });
    const one = await createMovie({ genres: genres('Comedy') });
    const elsewhere = await createMovie({ genres: genres('Comedy', 'Romance') });
    const list = await listWith([both, one]);
    await listWith([elsewhere]);

    expect(await find(list.id, { genres: ['Comedy', 'Romance'] })).toEqual([both.id]);
  });

  it('narrows by decade and length', async () => {
    const wanted = await createMovie({ releaseDate: new Date('1999-12-31'), runtime: 90 });
    const long = await createMovie({ releaseDate: new Date('1995-01-01'), runtime: 150 });
    const later = await createMovie({ releaseDate: new Date('2000-01-01'), runtime: 80 });
    const unknown = await createMovie({ releaseDate: new Date('1995-01-01'), runtime: null });
    const list = await listWith([wanted, long, later, unknown]);

    expect(await find(list.id, { decades: ['1990'], length: 'hasta90' })).toEqual([wanted.id]);
  });

  it('the title check finds only movies of the list, as the grid does', async () => {
    const inList = await createMovie({ title: 'Alien', originalTitle: 'El octavo pasajero' });
    const elsewhere = await createMovie({ title: 'Heat', originalTitle: 'Heat' });
    const list = await listWith([inList]);
    await listWith([elsewhere]);

    expect(await hasListTitleMatch(list.id, 'ali')).toBe(true);
    expect(await hasListTitleMatch(list.id, 'OCTAVO')).toBe(true);
    expect(await hasListTitleMatch(list.id, 'heat')).toBe(false);
  });
});

describe('migration defaults', () => {
  it('a list inserted without a status is PUBLISHED with no owner', async () => {
    const list = await prisma.list.create({
      data: {
        name: 'Vieja',
        description: 'd',
        letterboxdUrl: 'https://letterboxd.com/x',
        imgUrl: 'https://img.example.com/x.jpg',
        createdBy: 'Alguien',
        tags: 't',
      },
    });
    expect(list).toMatchObject({ status: 'PUBLISHED', ownerId: null });
  });
});
