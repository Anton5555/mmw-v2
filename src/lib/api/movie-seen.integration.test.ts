import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createUser } from '../../../tests/integration/factories';
import { getListSeenProgress, getSeenMovieIds, getSeenProgress } from './movie-seen';

beforeEach(async () => {
  await resetDatabase();
});

describe('MovieSeen table', () => {
  it('is unique per (user, movie)', async () => {
    const [user, movie] = [await createUser(), await createMovie()];
    await prisma.movieSeen.create({ data: { userId: user.id, movieId: movie.id } });
    await expect(
      prisma.movieSeen.create({ data: { userId: user.id, movieId: movie.id } })
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('cascades on user and movie delete', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const [m1, m2] = [await createMovie(), await createMovie()];
    await prisma.movieSeen.createMany({
      data: [
        { userId: a.id, movieId: m1.id },
        { userId: b.id, movieId: m2.id },
      ],
    });
    await prisma.user.delete({ where: { id: a.id } });
    expect(await prisma.movieSeen.count()).toBe(1);
    await prisma.movie.delete({ where: { id: m2.id } });
    expect(await prisma.movieSeen.count()).toBe(0);
  });
});

describe('getSeenMovieIds', () => {
  it('returns only the given user ids', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const [m1, m2] = [await createMovie(), await createMovie()];
    await prisma.movieSeen.createMany({
      data: [
        { userId: a.id, movieId: m1.id },
        { userId: b.id, movieId: m2.id },
      ],
    });
    await expect(getSeenMovieIds(a.id)).resolves.toEqual([m1.id]);
  });
});

describe('getSeenProgress', () => {
  it('top MAM uses the real number of movies with mamRank <= 100 (ties make it 101)', async () => {
    const user = await createUser();
    const top = await Promise.all(
      Array.from({ length: 101 }, (_, i) =>
        createMovie({ mamTotalPicks: 1, mamRank: Math.min(i + 1, 100) })
      )
    );
    const outside = await createMovie({ mamTotalPicks: 1, mamRank: 101 });
    const noPicks = await createMovie({ mamTotalPicks: 0, mamRank: 5 });
    await prisma.movieSeen.createMany({
      data: [top[0], top[100], outside, noPicks].map((m) => ({
        userId: user.id,
        movieId: m.id,
      })),
    });

    await expect(getSeenProgress(user.id)).resolves.toEqual({
      mamTop: { seen: 2, total: 101 },
      mam: { seen: 3, total: 102 },
      all: 4,
    });
  });

  it('counts only that user', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const m = await createMovie({ mamTotalPicks: 1, mamRank: 1 });
    await prisma.movieSeen.create({ data: { userId: b.id, movieId: m.id } });
    await expect(getSeenProgress(a.id)).resolves.toEqual({
      mamTop: { seen: 0, total: 1 },
      mam: { seen: 0, total: 1 },
      all: 0,
    });
  });
});

describe('getListSeenProgress', () => {
  it('counts only that list', async () => {
    const user = await createUser();
    const [m1, m2, m3] = [await createMovie(), await createMovie(), await createMovie()];
    const mk = (name: string) =>
      prisma.list.create({
        data: {
          name,
          description: '',
          letterboxdUrl: '',
          imgUrl: 'https://img.example.com/x.jpg',
          tags: '',
          createdBy: 'x',
        },
      });
    const [l1, l2] = [await mk('A'), await mk('B')];
    await prisma.movieList.createMany({
      data: [
        { listId: l1.id, movieId: m1.id },
        { listId: l1.id, movieId: m2.id },
        { listId: l2.id, movieId: m3.id },
      ],
    });
    await prisma.movieSeen.createMany({
      data: [m1, m3].map((m) => ({ userId: user.id, movieId: m.id })),
    });
    await expect(getListSeenProgress(user.id, l1.id)).resolves.toEqual({ seen: 1, total: 2 });
  });
});

describe('IMDB LTA separation', () => {
  it('an LTA rating does not create a MovieSeen row', async () => {
    const [user, movie] = [await createUser(), await createMovie()];
    await prisma.imdbLtaRating.create({
      data: { userId: user.id, movieId: movie.id, score: 8 },
    });
    expect(await prisma.movieSeen.count()).toBe(0);
  });
});
