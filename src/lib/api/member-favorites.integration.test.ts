import type { MemberFavoriteList } from '@generated/prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovies, createUser } from '../../../tests/integration/factories';
import {
  getMemberFavorites,
  getMyFavorites,
  placeFavorite,
  removeFavorite,
  setFavoriteNote,
} from './member-favorites';

let userId: string;
let movies: number[];

beforeEach(async () => {
  await resetDatabase();
  userId = (await createUser()).id;
  movies = (await createMovies(10)).map((movie) => movie.id);
});

const add = (movieId: number, list: MemberFavoriteList, position = 5, user = userId) =>
  placeFavorite({ userId: user, movieId, list, position });

async function fill(podium: number[], runnersUp: number[] = []) {
  for (const id of podium) await add(id, 'PODIUM');
  for (const id of runnersUp) await add(id, 'RUNNER_UP');
}

/** Stored rows of one member: movie ids per list, after checking positions are 1..n. */
async function stored(user = userId) {
  const rows = await prisma.memberFavorite.findMany({
    where: { userId: user },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
  const of = (list: MemberFavoriteList) => {
    const inList = rows.filter((row) => row.list === list);
    expect(inList.map((row) => row.position)).toEqual(inList.map((_, i) => i + 1));
    return inList.map((row) => row.movieId);
  };
  return { podium: of('PODIUM'), runnersUp: of('RUNNER_UP') };
}

describe('member favourites', () => {
  it('holds three on the podium: a fourth sends the last to the top of "Casi entran"', async () => {
    const [a, b, c, d, e] = movies;
    await fill([a, b, c], [e]);

    await add(d, 'PODIUM', 1);

    expect(await stored()).toEqual({ podium: [d, a, b], runnersUp: [c, e] });
  });

  it('moves a runner-up into a full podium, even with "Casi entran" full', async () => {
    const [a, b, c, d, e, f, g, h] = movies;
    await fill([a, b, c], [d, e, f, g, h]);

    await add(f, 'PODIUM', 5);

    expect(await stored()).toEqual({ podium: [a, b, f], runnersUp: [c, d, e, g, h] });
  });

  it('refuses a sixth runner-up, new or coming down from the podium', async () => {
    const [a, b, c, d, e, f, g] = movies;
    await fill([a], [b, c, d, e, f]);

    await expect(add(g, 'RUNNER_UP')).rejects.toThrow(AppError);
    await expect(add(a, 'RUNNER_UP', 1)).rejects.toThrow(AppError);

    expect(await stored()).toEqual({ podium: [a], runnersUp: [b, c, d, e, f] });
  });

  it('refuses a new movie when both lists are full', async () => {
    const [a, b, c, d, e, f, g, h, i] = movies;
    await fill([a, b, c], [d, e, f, g, h]);

    await expect(add(i, 'PODIUM', 1)).rejects.toThrow(AppError);

    expect(await stored()).toEqual({ podium: [a, b, c], runnersUp: [d, e, f, g, h] });
  });

  it('keeps a movie in one list only and positions 1..n after moves and removals', async () => {
    const [a, b, c, d, e] = movies;
    await fill([a, b, c], [d, e]);

    await add(c, 'PODIUM', 1); // reorder
    expect(await stored()).toEqual({ podium: [c, a, b], runnersUp: [d, e] });

    await add(a, 'RUNNER_UP', 2); // down
    expect(await stored()).toEqual({ podium: [c, b], runnersUp: [d, a, e] });

    await add(e, 'PODIUM', 2); // up
    expect(await stored()).toEqual({ podium: [c, e, b], runnersUp: [d, a] });

    // The profile and the editor show that same order.
    const shown = await getMemberFavorites(userId);
    expect(shown.podium.map((m) => m.movieId)).toEqual([c, e, b]);
    expect(shown.runnersUp.map((m) => m.movieId)).toEqual([d, a]);
    const mine = await getMyFavorites(userId);
    expect(mine.podium.map((m) => m.id)).toEqual([c, e, b]);
    expect(mine.runnersUp.map((m) => m.id)).toEqual([d, a]);

    await removeFavorite({ userId, movieId: c });
    await removeFavorite({ userId, movieId: d });
    expect(await stored()).toEqual({ podium: [e, b], runnersUp: [a] });
  });

  it('keeps limits and positions when saves arrive at once', async () => {
    const results = await Promise.allSettled(movies.map((id) => add(id, 'PODIUM', 1)));

    const { podium, runnersUp } = await stored();
    expect(podium).toHaveLength(3);
    expect(runnersUp).toHaveLength(5);
    const refusals = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
    expect(refusals).toEqual([expect.any(AppError), expect.any(AppError)]);
  });

  it('never changes another member’s rows', async () => {
    const [a, b] = movies;
    await fill([a, b]);
    await setFavoriteNote({ userId, movieId: a, note: 'Mía' });
    const other = (await createUser()).id;

    await expect(removeFavorite({ userId: other, movieId: a })).rejects.toThrow(AppError);
    await expect(
      setFavoriteNote({ userId: other, movieId: a, note: 'Ajena' })
    ).rejects.toThrow(AppError);
    await add(b, 'PODIUM', 1, other);

    expect(await stored()).toEqual({ podium: [a, b], runnersUp: [] });
    expect(await stored(other)).toEqual({ podium: [b], runnersUp: [] });
    const row = await prisma.memberFavorite.findFirstOrThrow({ where: { userId, movieId: a } });
    expect(row.note).toBe('Mía');
  });

  it('never sends the note of a runner-up, and gives it back on the podium', async () => {
    const [a] = movies;
    await fill([a]);
    await setFavoriteNote({ userId, movieId: a, note: 'La vi con mi viejo' });

    expect((await getMemberFavorites(userId)).podium).toMatchObject([
      { movieId: a, note: 'La vi con mi viejo' },
    ]);

    await add(a, 'RUNNER_UP');
    const hidden = await getMemberFavorites(userId);
    expect(hidden.runnersUp).toMatchObject([{ movieId: a }]);
    expect(JSON.stringify(hidden)).not.toContain('La vi con mi viejo');

    await add(a, 'PODIUM');
    expect((await getMemberFavorites(userId)).podium).toMatchObject([
      { movieId: a, note: 'La vi con mi viejo' },
    ]);
  });

  it('takes a note only for a podium movie', async () => {
    const [a, b] = movies;
    await fill([], [a]);

    await expect(setFavoriteNote({ userId, movieId: a, note: 'No' })).rejects.toThrow(AppError);
    await expect(setFavoriteNote({ userId, movieId: b, note: 'No' })).rejects.toThrow(AppError);
  });
});
