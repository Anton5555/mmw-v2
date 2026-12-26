import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createMovies, createUser, createUsers } from '../../../tests/integration/factories';
import {
  addNomination,
  canUserRateMovie,
  getImdbLtaConfig,
  listAdminNominationSnapshot,
  listOfficialRanking,
  listRateableCandidates,
  markNotSeen,
  markWantToWatch,
  removeNomination,
  submitNominations,
  submitRating,
  updateImdbLtaPhase,
} from './imdb-lta';

/** Give `userId` a nomination list with the given movies (bypassing the API's phase checks). */
async function nominate(userId: string, movieIds: number[]) {
  const list = await prisma.imdbLtaNominationList.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
  await prisma.imdbLtaNomination.createMany({
    data: movieIds.map((movieId) => ({ listId: list.id, userId, movieId })),
  });
  return list;
}

/** Put movies in a closed lote so they are eligible to score. */
async function closeBatch(movieIds: number[]) {
  await prisma.imdbLtaBatch.create({
    data: {
      number: movieIds[0] ?? 1,
      status: 'CLOSED',
      closedAt: new Date(),
      movies: {
        create: movieIds.map((movieId, position) => ({ movieId, position })),
      },
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
  // The nomination deadline is 2026-11-06 (Argentina time); pin the clock before it.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T12:00:00-03:00'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('nominations', () => {
  it('creates the config row and nomination list lazily, then counts nominations', async () => {
    const user = await createUser();
    const [a, b] = await createMovies(2);

    await expect(addNomination(user.id, a.id)).resolves.toMatchObject({ count: 1 });
    await expect(addNomination(user.id, b.id)).resolves.toMatchObject({ count: 2 });

    expect(await prisma.imdbLtaConfig.findUnique({ where: { id: 1 } })).toMatchObject({
      phase: 'NOMINATION_OPEN',
    });
    expect(await prisma.imdbLtaNominationList.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.imdbLtaNomination.count({ where: { userId: user.id } })).toBe(2);
  });

  it('rejects a duplicate nomination through the real unique constraint', async () => {
    const user = await createUser();
    const movie = await createMovie();
    await addNomination(user.id, movie.id);

    await expect(addNomination(user.id, movie.id)).rejects.toThrow('Esta película ya está en tu lista');
    expect(await prisma.imdbLtaNomination.count()).toBe(1);
  });

  it('lets exactly one of two simultaneous identical nominations win', async () => {
    const user = await createUser();
    const movie = await createMovie();

    const results = await Promise.allSettled([
      addNomination(user.id, movie.id),
      addNomination(user.id, movie.id),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failure = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(failure.reason.message).toBe('Esta película ya está en tu lista');
    expect(await prisma.imdbLtaNomination.count()).toBe(1);
  });

  // A lost race fails with a raw P2002 without `rereadOnUniqueRace`. It does not show up on
  // every attempt, so these two repeat it.
  it('lets simultaneous first requests create the config row', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      await prisma.imdbLtaConfig.deleteMany();
      const configs = await Promise.all(Array.from({ length: 5 }, () => getImdbLtaConfig()));
      expect(new Set(configs.map((c) => c.phase))).toEqual(new Set(['NOMINATION_OPEN']));
    }
  });

  it('lets simultaneous first nominations of different movies share one new list', async () => {
    const movies = await createMovies(5);
    for (let attempt = 0; attempt < 10; attempt++) {
      const user = await createUser();
      await Promise.all(movies.map((movie) => addNomination(user.id, movie.id)));
      expect(await prisma.imdbLtaNomination.count({ where: { userId: user.id } })).toBe(5);
    }
  });

  it('enforces the 50-movie cap', async () => {
    const user = await createUser();
    await nominate(user.id, (await createMovies(50)).map((m) => m.id));
    const extra = await createMovie();

    await expect(addNomination(user.id, extra.id)).rejects.toThrow(/máximo de 50/);
    expect(await prisma.imdbLtaNomination.count()).toBe(50);
  });

  it('rejects unknown movies', async () => {
    const user = await createUser();
    await expect(addNomination(user.id, 999_999)).rejects.toThrow('Película no encontrada');
  });

  it('is closed once the phase changes', async () => {
    const user = await createUser();
    const movie = await createMovie();

    await updateImdbLtaPhase('NOMINATION_CLOSED');

    await expect(addNomination(user.id, movie.id)).rejects.toThrow(/nominaciones están cerradas/);
    expect(await prisma.imdbLtaNomination.count()).toBe(0);
  });

  it('is closed after the deadline even while the phase is still open', async () => {
    const user = await createUser();
    const movie = await createMovie();
    vi.setSystemTime(new Date('2026-11-07T00:00:00-03:00'));

    await expect(addNomination(user.id, movie.id)).rejects.toThrow(/plazo de nominaciones terminó/);
  });

  describe('submitting', () => {
    it.each([24, 51])('refuses a list of %d movies', async (count) => {
      const user = await createUser();
      await nominate(user.id, (await createMovies(count)).map((m) => m.id));

      await expect(submitNominations(user.id)).rejects.toThrow();
      const list = await prisma.imdbLtaNominationList.findUniqueOrThrow({ where: { userId: user.id } });
      expect(list.submittedAt).toBeNull();
    });

    it.each([25, 50])('saves a list of %d movies', async (count) => {
      const user = await createUser();
      await nominate(user.id, (await createMovies(count)).map((m) => m.id));

      const result = await submitNominations(user.id);

      expect(result.count).toBe(count);
      const list = await prisma.imdbLtaNominationList.findUniqueOrThrow({ where: { userId: user.id } });
      expect(list.submittedAt).toEqual(result.submittedAt);
    });

    it('un-submits the list when removing a movie drops it below 25', async () => {
      const user = await createUser();
      const movies = await createMovies(25);
      await nominate(user.id, movies.map((m) => m.id));
      await submitNominations(user.id);

      const result = await removeNomination(user.id, movies[0].id);

      expect(result).toEqual({ count: 24, submittedAt: null });
      const list = await prisma.imdbLtaNominationList.findUniqueOrThrow({ where: { userId: user.id } });
      expect(list.submittedAt).toBeNull();
    });

    it('keeps the submission when the list stays at or above 25', async () => {
      const user = await createUser();
      const movies = await createMovies(26);
      await nominate(user.id, movies.map((m) => m.id));
      await submitNominations(user.id);

      const result = await removeNomination(user.id, movies[0].id);

      expect(result.count).toBe(25);
      expect(result.submittedAt).toBeInstanceOf(Date);
    });

    it("only removes the caller's own nomination", async () => {
      const [alice, bob] = await createUsers(2);
      const movie = await createMovie();
      await nominate(alice.id, [movie.id]);

      await expect(removeNomination(bob.id, movie.id)).rejects.toThrow('Esta película no está en tu lista');
      expect(await prisma.imdbLtaNomination.count()).toBe(1);
    });
  });
});

describe('ratings', () => {
  beforeEach(async () => {
    await prisma.imdbLtaConfig.create({ data: { id: 1, phase: 'RATING_OPEN' } });
  });

  it('only opens with the RATING_OPEN phase', async () => {
    const [nominator, rater] = await createUsers(2);
    const movie = await createMovie();
    await nominate(nominator.id, [movie.id]);
    await updateImdbLtaPhase('NOMINATION_OPEN');

    await expect(submitRating(rater.id, movie.id, 8)).rejects.toThrow(/puntajes están cerrados/);
  });

  it('refuses a movie whose lote has not come out yet', async () => {
    const [nominator, rater] = await createUsers(2);
    const movie = await createMovie();
    await nominate(nominator.id, [movie.id]);

    await expect(submitRating(rater.id, movie.id, 8)).rejects.toThrow('todavía no salió en un lote');
    expect(await prisma.imdbLtaRating.count()).toBe(0);
  });

  it('stores a rating and updates it on a second submit (one row per user and movie)', async () => {
    const [nominator, rater] = await createUsers(2);
    const movie = await createMovie();
    await nominate(nominator.id, [movie.id]);
    await closeBatch([movie.id]);

    await expect(submitRating(rater.id, movie.id, 8)).resolves.toMatchObject({ movieId: movie.id, score: 8 });
    await expect(submitRating(rater.id, movie.id, 3)).resolves.toMatchObject({ movieId: movie.id, score: 3 });
    expect(await prisma.imdbLtaRating.findMany({ select: { score: true } })).toEqual([{ score: 3 }]);
  });

  it('turns a simultaneous double-submit into a single rating', async () => {
    const [nominator, rater] = await createUsers(2);
    const movie = await createMovie();
    await nominate(nominator.id, [movie.id]);
    await closeBatch([movie.id]);

    const results = await Promise.allSettled([
      submitRating(rater.id, movie.id, 8),
      submitRating(rater.id, movie.id, 8),
    ]);

    // Submitting again updates the rating, so a double-click must succeed twice, not error.
    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    expect(await prisma.imdbLtaRating.count()).toBe(1);
  });

  describe('markWantToWatch', () => {
    it('creates the skip already pinned, so it lands on Quiero ver and not No vistas', async () => {
      const [nominator, rater] = await createUsers(2);
      const movie = await createMovie();
      await nominate(nominator.id, [movie.id]);
      await closeBatch([movie.id]);

      await expect(markWantToWatch(rater.id, movie.id)).resolves.toEqual({
        movieId: movie.id,
        skipped: true,
        wantToWatch: true,
      });

      const skip = await prisma.imdbLtaSkip.findUniqueOrThrow({
        where: { userId_movieId: { userId: rater.id, movieId: movie.id } },
      });
      expect(skip.pinnedAt).toEqual(new Date('2026-10-01T12:00:00-03:00'));

      const wantToWatch = await listRateableCandidates(rater.id, { filter: 'want_to_watch' });
      const notSeen = await listRateableCandidates(rater.id, { filter: 'not_seen' });
      expect(wantToWatch.movies.map((m) => m.id)).toEqual([movie.id]);
      expect(notSeen.movies).toEqual([]);
    });

    it('pins an existing no-vista instead of failing', async () => {
      const [nominator, rater] = await createUsers(2);
      const movie = await createMovie();
      await nominate(nominator.id, [movie.id]);
      await closeBatch([movie.id]);
      await markNotSeen(rater.id, movie.id);

      await markWantToWatch(rater.id, movie.id);

      expect(await prisma.imdbLtaSkip.count()).toBe(1);
      const skip = await prisma.imdbLtaSkip.findFirstOrThrow();
      expect(skip.pinnedAt).not.toBeNull();
    });

    it('refuses a movie whose lote has not come out yet', async () => {
      const [nominator, rater] = await createUsers(2);
      const movie = await createMovie();
      await nominate(nominator.id, [movie.id]);

      await expect(markWantToWatch(rater.id, movie.id)).rejects.toThrow('todavía no salió en un lote');
      expect(await prisma.imdbLtaSkip.count()).toBe(0);
    });

    it('refuses a movie the user already scored', async () => {
      const [nominator, rater] = await createUsers(2);
      const movie = await createMovie();
      await nominate(nominator.id, [movie.id]);
      await closeBatch([movie.id]);
      await submitRating(rater.id, movie.id, 7);

      await expect(markWantToWatch(rater.id, movie.id)).rejects.toThrow('Ya puntuaste esta película');
      expect(await prisma.imdbLtaSkip.count()).toBe(0);
    });

    it('is closed once the rating phase ends', async () => {
      const [nominator, rater] = await createUsers(2);
      const movie = await createMovie();
      await nominate(nominator.id, [movie.id]);
      await closeBatch([movie.id]);
      await updateImdbLtaPhase('RATING_CLOSED');

      await expect(markWantToWatch(rater.id, movie.id)).rejects.toThrow(/puntajes están cerrados/);
      expect(await prisma.imdbLtaSkip.count()).toBe(0);
    });
  });

  it('lets anyone rate a nominated movie, including the sole nominator', async () => {
    const [alice, bob, carol] = await createUsers(3);
    const solo = await createMovie();
    const shared = await createMovie();
    const nobodys = await createMovie();
    await nominate(alice.id, [solo.id, shared.id]);
    await nominate(bob.id, [shared.id]);
    await closeBatch([solo.id, shared.id]);

    await expect(canUserRateMovie(carol.id, nobodys.id)).resolves.toMatchObject({ allowed: false });
    await expect(canUserRateMovie(alice.id, solo.id)).resolves.toEqual({ allowed: true });
    await expect(canUserRateMovie(carol.id, solo.id)).resolves.toEqual({ allowed: true });
    await expect(canUserRateMovie(alice.id, shared.id)).resolves.toEqual({ allowed: true });
    await expect(canUserRateMovie(bob.id, shared.id)).resolves.toEqual({ allowed: true });
  });

  it('lists rateable candidates from real aggregates, least-rated first', async () => {
    const [alice, bob] = await createUsers(2);
    const [mine, rated, fresh, popular] = await createMovies(4);
    await nominate(alice.id, [mine.id]);
    await nominate(bob.id, [rated.id, fresh.id, popular.id]);
    await closeBatch([mine.id, rated.id, fresh.id, popular.id]);
    await prisma.imdbLtaRating.create({ data: { userId: alice.id, movieId: rated.id, score: 7 } });
    await prisma.imdbLtaRating.createMany({
      data: (await createUsers(3)).map((u) => ({ userId: u.id, movieId: popular.id, score: 9 })),
    });

    const pending = await listRateableCandidates(alice.id, {
      filter: 'pending',
    });
    const pendingIds = pending.movies.map((m) => m.id);
    expect(pendingIds).toHaveLength(3);
    expect(pendingIds.at(-1)).toBe(popular.id);
    expect(new Set(pendingIds.slice(0, 2))).toEqual(new Set([mine.id, fresh.id]));
    expect(pending.movies.find((m) => m.id === popular.id)).toMatchObject({
      ratingCount: 3,
      averageScore: 9,
    });
    expect(pending.counts.pending).toBe(3);
    expect(pending.counts.mine_done).toBe(1);

    const done = await listRateableCandidates(alice.id, { filter: 'mine_done' });
    expect(done.movies.map((m) => m.id)).toEqual([rated.id]);
    expect(done.movies[0].userScore).toBe(7);
  });
});

describe('official ranking', () => {
  it('ranks by real average score, then rating count, and requires 5 ratings', async () => {
    const nominator = await createUser();
    const raters = await createUsers(7);
    const [best, popular, plain, tooFew] = await createMovies(4);
    await nominate(nominator.id, [best.id, popular.id, plain.id, tooFew.id]);
    // Only movies from released (closed) lotes are ranked.
    await closeBatch([best.id, popular.id, plain.id, tooFew.id]);

    const rate = (movie: { id: number }, scores: number[]) =>
      prisma.imdbLtaRating.createMany({
        data: scores.map((score, i) => ({ userId: raters[i].id, movieId: movie.id, score })),
      });
    await rate(best, [10, 9, 9, 10, 9]); // avg 9.4
    await rate(popular, [8, 8, 8, 8, 8, 8, 8]); // avg 8, 7 ratings
    await rate(plain, [8, 8, 8, 8, 8]); // avg 8, 5 ratings
    await rate(tooFew, [10, 10, 10, 10]); // 4 ratings -> not qualified

    await prisma.imdbLtaConfig.create({ data: { id: 1, phase: 'RATING_OPEN' } });
    const open = await listOfficialRanking();
    expect(open.isFinal).toBe(false);
    expect(open.movies.map((m) => [m.rank, m.id])).toEqual([
      [1, best.id],
      [2, popular.id], // ties on average, more ratings wins
      [3, plain.id],
    ]);
    expect(open.movies[0].averageScore).toBeCloseTo(9.4);
    expect(open.movies[0].nominationCount).toBe(1);

    await updateImdbLtaPhase('RATING_CLOSED');
    expect((await listOfficialRanking()).isFinal).toBe(true);
  });
});

describe('admin nomination snapshot', () => {
  it('aggregates lists, nominators and per-movie counts (drafts included)', async () => {
    const [ana, bruno] = await createUsers(2);
    await prisma.user.update({ where: { id: ana.id }, data: { name: 'Ana' } });
    await prisma.user.update({ where: { id: bruno.id }, data: { name: 'Bruno' } });
    const [shared, solo] = await createMovies(2);
    await nominate(ana.id, [shared.id, solo.id]);
    await nominate(bruno.id, [shared.id]);
    await prisma.imdbLtaNominationList.update({ where: { userId: ana.id }, data: { submittedAt: new Date() } });

    const snapshot = await listAdminNominationSnapshot();

    expect(snapshot).toMatchObject({
      uniqueMovies: 2,
      totalNominations: 3,
      listCount: 2,
      submittedListCount: 1,
    });
    expect(snapshot.participants.map((p) => [p.name, p.nominationCount])).toEqual([
      ['Ana', 2],
      ['Bruno', 1],
    ]);
    expect(snapshot.movies[0]).toMatchObject({ id: shared.id, nominationCount: 2, nominators: ['Ana', 'Bruno'] });
  });
});
