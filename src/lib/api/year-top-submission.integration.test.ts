import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createMovies, createUser } from '../../../tests/integration/factories';
import {
  getPublishedYears,
  getYearTopMovies,
  getYearTopParticipants,
  getYearTopStatsForMovie,
} from './year-top';
import {
  addDraft,
  addPick,
  getMyYearTop,
  listSubmissionStatus,
  movePick,
  openSeason,
  publishSeason,
  removeDraft,
  removePick,
  setSeasonStatus,
} from './year-top-submission';

const YEAR = 2026;

async function member(name = 'Ana Pérez') {
  return createUser({ name });
}

const pick = (userId: string, movieId: number, pickType: 'TOP_10' | 'BEST_SEEN' | 'WORST_3') => ({
  userId,
  userName: 'Ana Pérez',
  year: YEAR,
  movieId,
  pickType,
});

beforeEach(async () => {
  await resetDatabase();
});

describe('openSeason', () => {
  it('creates an OPEN season once per year', async () => {
    await openSeason({ year: YEAR, closesAt: null });
    expect(await prisma.yearTopSeason.findUnique({ where: { year: YEAR } })).toMatchObject({
      status: 'OPEN',
    });
    await expect(openSeason({ year: YEAR, closesAt: null })).rejects.toThrow(/ya está abierto/i);
  });
});

describe('openSeason guards', () => {
  it('refuses a year with imported picks and no season row', async () => {
    const [user, movie] = [await member(), await createMovie()];
    const participant = await prisma.yearTopParticipant.create({
      data: { displayName: 'Old', slug: 'old', userId: user.id },
    });
    await prisma.yearTopPick.create({
      data: { participantId: participant.id, movieId: movie.id, year: 2025, pickType: 'TOP_10' },
    });
    await expect(openSeason({ year: 2025, closesAt: null })).rejects.toThrow(/importadas/);
    expect(await prisma.yearTopSeason.count()).toBe(0);
  });

  it('refuses a year not after the latest season', async () => {
    await openSeason({ year: 2027, closesAt: null });
    await expect(openSeason({ year: 2026, closesAt: null })).rejects.toThrow(/posterior/);
    await expect(openSeason({ year: 2027, closesAt: null })).rejects.toThrow(/ya está abierto/);
    await expect(openSeason({ year: 2028, closesAt: null })).resolves.toBeDefined();
  });

  it('words the same-year refusal by season status', async () => {
    await openSeason({ year: 2027, closesAt: null });
    await prisma.yearTopSeason.update({ where: { year: 2027 }, data: { status: 'CLOSED' } });
    await expect(openSeason({ year: 2027, closesAt: null })).rejects.toThrow(
      /ya hay una temporada/i
    );
  });
});

describe('concurrent saves', () => {
  it('give two simultaneous addPick calls positions 1 and 2, and only rank 1 scores double', async () => {
    const user = await member();
    const [a, b] = await createMovies(2);
    await openSeason({ year: YEAR, closesAt: null });

    await Promise.all([
      addPick(pick(user.id, a.id, 'TOP_10')),
      addPick(pick(user.id, b.id, 'TOP_10')),
    ]);

    const rows = await prisma.yearTopPick.findMany({ orderBy: { position: 'asc' } });
    expect(rows.map((r) => r.position)).toEqual([1, 2]);
    expect(rows.map((r) => r.isTopPosition)).toEqual([true, false]);

    // Even a stale isTopPosition flag cannot change the points: rank decides.
    await prisma.yearTopPick.update({ where: { id: rows[1].id }, data: { isTopPosition: true } });
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await publishSeason(YEAR);
    const stats = await prisma.yearTopMovieStats.findMany({ where: { year: YEAR } });
    expect(stats.find((s) => s.movieId === rows[0].movieId)?.totalPoints).toBe(2);
    expect(stats.find((s) => s.movieId === rows[1].movieId)?.totalPoints).toBe(1);
  });

  it('cannot exceed 10 in Top 10 with concurrent saves', async () => {
    const user = await member();
    const movies = await createMovies(12);
    await openSeason({ year: YEAR, closesAt: null });
    const results = await Promise.allSettled(
      movies.map((m) => addPick(pick(user.id, m.id, 'TOP_10')))
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    expect(await prisma.yearTopPick.count()).toBe(10);
  });
});

describe('getYearTopStatsForMovie', () => {
  it('ignores stats of a year whose season is not published', async () => {
    const movie = await createMovie();
    await prisma.yearTopSeason.create({ data: { year: YEAR, status: 'CLOSED' } });
    await prisma.yearTopMovieStats.create({
      data: { movieId: movie.id, year: YEAR, pickType: 'TOP_10', totalPoints: 2 },
    });
    expect(await getYearTopStatsForMovie(movie.id)).toEqual([]);
  });
});

describe('addPick', () => {
  it('refuses picks when the season is not OPEN or does not exist', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await expect(addPick(pick(user.id, movie.id, 'TOP_10'))).rejects.toThrow(/no está abierto/i);

    await openSeason({ year: YEAR, closesAt: null });
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await expect(addPick(pick(user.id, movie.id, 'TOP_10'))).rejects.toThrow(/no está abierto/i);
  });

  it('keeps editing after the soft deadline passed', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: new Date('2020-01-01') });
    await expect(addPick(pick(user.id, movie.id, 'TOP_10'))).resolves.toBeUndefined();
  });

  it('creates the participant on first save, linked by userId', async () => {
    const [user, movie] = [await member('Ana Pérez'), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, movie.id, 'TOP_10'));

    const participant = await prisma.yearTopParticipant.findUnique({ where: { userId: user.id } });
    expect(participant).toMatchObject({ displayName: 'Ana Pérez', slug: 'ana-perez' });
  });

  it('reuses the MAM participant slug when it is free', async () => {
    const [user, movie] = [await member('Ana Pérez'), await createMovie()];
    await prisma.mamParticipant.create({
      data: { displayName: 'Anita', slug: 'anita', userId: user.id },
    });
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    expect((await prisma.yearTopParticipant.findUnique({ where: { userId: user.id } }))?.slug).toBe(
      'anita'
    );
  });

  it('caps Top 10 at 10, Peores at 3 and Mejor vista at 1 (replacing)', async () => {
    const user = await member();
    const movies = await createMovies(14);
    await openSeason({ year: YEAR, closesAt: null });

    for (const m of movies.slice(0, 10)) await addPick(pick(user.id, m.id, 'TOP_10'));
    await expect(addPick(pick(user.id, movies[10].id, 'TOP_10'))).rejects.toThrow(/10/);

    for (const m of movies.slice(10, 13)) await addPick(pick(user.id, m.id, 'WORST_3'));
    await expect(addPick(pick(user.id, movies[13].id, 'WORST_3'))).rejects.toThrow(/3/);

    await addPick(pick(user.id, movies[0].id, 'BEST_SEEN'));
    await addPick(pick(user.id, movies[1].id, 'BEST_SEEN'));
    const mine = await getMyYearTop(user.id, YEAR);
    expect(mine.bestSeen?.id).toBe(movies[1].id);
  });

  it('refuses the same movie in Top 10 and Peores, allows Top 10 and Mejor vista', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    await expect(addPick(pick(user.id, movie.id, 'WORST_3'))).rejects.toThrow(/Top 10/);
    await expect(addPick(pick(user.id, movie.id, 'BEST_SEEN'))).resolves.toBeUndefined();
  });

  it('refuses a movie that is already in the list', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    await expect(addPick(pick(user.id, movie.id, 'TOP_10'))).rejects.toThrow(/ya está/i);
  });
});

describe('movePick / removePick', () => {
  it('reorders and keeps isTopPosition on rank 1', async () => {
    const user = await member();
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    for (const m of [a, b, c]) await addPick(pick(user.id, m.id, 'TOP_10'));

    await movePick({ ...pick(user.id, c.id, 'TOP_10'), direction: 'up' });
    await movePick({ ...pick(user.id, c.id, 'TOP_10'), direction: 'up' });

    const mine = await getMyYearTop(user.id, YEAR);
    expect(mine.top10.map((m) => m.id)).toEqual([c.id, a.id, b.id]);
    const rows = await prisma.yearTopPick.findMany({ orderBy: { position: 'asc' } });
    expect(rows.map((r) => [r.movieId, r.isTopPosition])).toEqual([
      [c.id, true],
      [a.id, false],
      [b.id, false],
    ]);
  });

  it('renumbers after a removal and promotes the new rank 1', async () => {
    const user = await member();
    const [a, b] = await createMovies(2);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'WORST_3'));
    await addPick(pick(user.id, b.id, 'WORST_3'));
    await removePick(pick(user.id, a.id, 'WORST_3'));
    const rows = await prisma.yearTopPick.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ movieId: b.id, position: 1, isTopPosition: true });
  });

  it('only the owner edits their picks, and only while OPEN', async () => {
    const [ana, beto] = [await member(), await member('Beto')];
    const movie = await createMovie();
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(ana.id, movie.id, 'TOP_10'));

    // Beto's removal targets Beto's own (empty) list, so Ana's pick is untouched.
    await expect(removePick(pick(beto.id, movie.id, 'TOP_10'))).rejects.toThrow();
    expect(await prisma.yearTopPick.count()).toBe(1);

    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await expect(removePick(pick(ana.id, movie.id, 'TOP_10'))).rejects.toThrow(/no está abierto/i);
    expect(await prisma.yearTopPick.count()).toBe(1);
  });
});

describe('drafts', () => {
  it('are private, idempotent, editable while OPEN or CLOSED and frozen after publish', async () => {
    const [ana, beto] = [await member(), await member('Beto')];
    const movie = await createMovie();
    await expect(addDraft({ userId: ana.id, year: YEAR, movieId: movie.id })).rejects.toThrow(
      /no está abierto/i
    );

    await openSeason({ year: YEAR, closesAt: null });
    await addDraft({ userId: ana.id, year: YEAR, movieId: movie.id });
    await addDraft({ userId: ana.id, year: YEAR, movieId: movie.id });
    expect((await getMyYearTop(ana.id, YEAR)).drafts).toHaveLength(1);
    expect((await getMyYearTop(beto.id, YEAR)).drafts).toHaveLength(0);

    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    const other = await createMovie();
    await addDraft({ userId: ana.id, year: YEAR, movieId: other.id });
    await removeDraft({ userId: ana.id, year: YEAR, movieId: other.id });

    await publishSeason(YEAR);
    await expect(addDraft({ userId: ana.id, year: YEAR, movieId: other.id })).rejects.toThrow();
    expect((await getMyYearTop(ana.id, YEAR)).drafts).toHaveLength(1);
  });

  it('survive when the movie is removed from a pick list', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await addDraft({ userId: user.id, year: YEAR, movieId: movie.id });
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    await removePick(pick(user.id, movie.id, 'TOP_10'));
    expect((await getMyYearTop(user.id, YEAR)).drafts).toHaveLength(1);
  });
});

describe('season status transitions', () => {
  it('only allows OPEN -> CLOSED, CLOSED -> OPEN and a conditional update', async () => {
    await openSeason({ year: YEAR, closesAt: null });
    expect(await setSeasonStatus({ year: YEAR, from: 'CLOSED', to: 'OPEN' })).toBe(false);
    expect(await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' })).toBe(true);
    expect(await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' })).toBe(false);
    expect(await setSeasonStatus({ year: YEAR, from: 'CLOSED', to: 'OPEN' })).toBe(true);
    expect(await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'PUBLISHED' })).toBe(false);
  });

  it('publish requires CLOSED', async () => {
    await openSeason({ year: YEAR, closesAt: null });
    expect(await publishSeason(YEAR)).toBe(false);
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    expect(await publishSeason(YEAR)).toBe(true);
    expect(await publishSeason(YEAR)).toBe(false);
  });
});

describe('publish and visibility', () => {
  async function setup() {
    const [ana, beto] = [await member('Ana Pérez'), await member('Beto Gómez')];
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    // Ana: a is her #1, b her #2. Beto: b is his #1, c his Peores #1. Both saw a as best seen.
    await addPick(pick(ana.id, a.id, 'TOP_10'));
    await addPick(pick(ana.id, b.id, 'TOP_10'));
    await addPick(pick(beto.id, b.id, 'TOP_10'));
    await addPick(pick(beto.id, c.id, 'WORST_3'));
    await addPick(pick(ana.id, a.id, 'BEST_SEEN'));
    await addPick(pick(beto.id, a.id, 'BEST_SEEN'));
    return { a, b, c };
  }

  it('hides an unpublished year from community reads and available years', async () => {
    await createMovie();
    await setup();
    expect(await getPublishedYears()).not.toContain(YEAR);
    expect(await getYearTopParticipants(YEAR)).toEqual([]);
    for (const pickType of ['TOP_10', 'WORST_3', 'BEST_SEEN', 'BEST_AND_WORST'] as const) {
      const result = await getYearTopMovies({ year: YEAR, pickType, page: 1, limit: 30 });
      expect(result.movies).toEqual([]);
    }
  });

  it('years without a season row count as published', async () => {
    const [user, movie] = [await member(), await createMovie()];
    const participant = await prisma.yearTopParticipant.create({
      data: { displayName: 'Old', slug: 'old', userId: user.id },
    });
    await prisma.yearTopPick.create({
      data: { participantId: participant.id, movieId: movie.id, year: 2025, pickType: 'TOP_10' },
    });
    expect(await getPublishedYears()).toContain(2025);
  });

  it('computes stats on publish with 2 points for rank 1 and 1 otherwise', async () => {
    const { a, b, c } = await setup();
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    expect(await prisma.yearTopMovieStats.count()).toBe(0);
    await publishSeason(YEAR);

    const stats = await prisma.yearTopMovieStats.findMany({ where: { year: YEAR } });
    const points = (movieId: number, pickType: string) =>
      stats.find((s) => s.movieId === movieId && s.pickType === pickType)?.totalPoints;
    expect(points(a.id, 'TOP_10')).toBe(2); // Ana's #1
    expect(points(b.id, 'TOP_10')).toBe(3); // Ana's #2 (1) + Beto's #1 (2)
    expect(points(c.id, 'WORST_3')).toBe(2);
    expect(points(a.id, 'BEST_SEEN')).toBe(2); // always 1 each

    expect(await getPublishedYears()).toContain(YEAR);
    const top = await getYearTopMovies({ year: YEAR, pickType: 'TOP_10', page: 1, limit: 30 });
    expect(top.movies.map((m) => m.id)).toEqual([b.id, a.id]);
  });

  it('keeps one stats row per movie and type', async () => {
    await setup();
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await publishSeason(YEAR);
    expect(await prisma.yearTopMovieStats.count()).toBe(4);
  });
});

describe('listSubmissionStatus', () => {
  it('reports names and complete / incomplete / none, never picks', async () => {
    const [ana, beto] = [await member('Ana'), await member('Beto')];
    await member('Carla');
    await openSeason({ year: YEAR, closesAt: null });
    const movies = await createMovies(10);
    for (const m of movies) await addPick(pick(ana.id, m.id, 'TOP_10'));
    await addPick({ ...pick(beto.id, movies[0].id, 'TOP_10'), userName: 'Beto' });

    const list = await listSubmissionStatus(YEAR);
    expect(list.map((r) => [r.name, r.status])).toEqual([
      ['Ana', 'complete'],
      ['Beto', 'incomplete'],
      ['Carla', 'none'],
    ]);
    for (const row of list) {
      expect(Object.keys(row).sort()).toEqual(['name', 'status', 'userId']);
    }
  });
});
