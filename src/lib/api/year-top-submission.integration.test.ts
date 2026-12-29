import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createMovies, createUser } from '../../../tests/integration/factories';
import {
  getPublishedYears,
  getYearTopCovers,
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
  movePickToDraft,
  openSeason,
  placePick,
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

describe('placePick', () => {
  type Kind = 'TOP_10' | 'BEST_SEEN' | 'WORST_3';
  const place = (
    userId: string,
    movieId: number,
    pickType: Kind,
    position: number,
    from?: Kind
  ) => placePick({ ...pick(userId, movieId, pickType), position, from });

  const rows = async (pickType: Kind) =>
    (
      await prisma.yearTopPick.findMany({
        where: { pickType },
        orderBy: { position: 'asc' },
      })
    ).map((r) => [r.movieId, r.position, r.isTopPosition]);

  it('inserts a draft movie at the drop position and renumbers, rank 1 scores double', async () => {
    const user = await member();
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'TOP_10'));
    await addPick(pick(user.id, b.id, 'TOP_10'));

    await place(user.id, c.id, 'TOP_10', 1);
    expect(await rows('TOP_10')).toEqual([
      [c.id, 1, true],
      [a.id, 2, false],
      [b.id, 3, false],
    ]);
  });

  it('reorders a movie already in the list to the drop position', async () => {
    const user = await member();
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    for (const m of [a, b, c]) await addPick(pick(user.id, m.id, 'TOP_10'));

    await place(user.id, c.id, 'TOP_10', 1, 'TOP_10');
    expect((await getMyYearTop(user.id, YEAR)).top10.map((m) => m.id)).toEqual([c.id, a.id, b.id]);
    await place(user.id, c.id, 'TOP_10', 3);
    expect(await rows('TOP_10')).toEqual([
      [a.id, 1, true],
      [b.id, 2, false],
      [c.id, 3, false],
    ]);
  });

  it('clamps a position past the end to the last place', async () => {
    const user = await member();
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'TOP_10'));
    await addPick(pick(user.id, b.id, 'TOP_10'));

    await place(user.id, c.id, 'TOP_10', 10);
    expect(await rows('TOP_10')).toEqual([
      [a.id, 1, true],
      [b.id, 2, false],
      [c.id, 3, false],
    ]);
    await place(user.id, a.id, 'TOP_10', 10);
    expect((await rows('TOP_10')).map((r) => r[0])).toEqual([b.id, c.id, a.id]);
  });

  it('moves a pick from Top 10 to Peores in one save and renumbers both lists', async () => {
    const user = await member();
    const [a, b, c, w] = await createMovies(4);
    await openSeason({ year: YEAR, closesAt: null });
    for (const m of [a, b, c]) await addPick(pick(user.id, m.id, 'TOP_10'));
    await addPick(pick(user.id, w.id, 'WORST_3'));

    await place(user.id, a.id, 'WORST_3', 1, 'TOP_10');
    expect(await rows('TOP_10')).toEqual([
      [b.id, 1, true],
      [c.id, 2, false],
    ]);
    expect(await rows('WORST_3')).toEqual([
      [a.id, 1, true],
      [w.id, 2, false],
    ]);
  });

  it('moves a pick from Peores to Top 10', async () => {
    const user = await member();
    const [a, w1, w2] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'TOP_10'));
    await addPick(pick(user.id, w1.id, 'WORST_3'));
    await addPick(pick(user.id, w2.id, 'WORST_3'));

    await place(user.id, w1.id, 'TOP_10', 2, 'WORST_3');
    expect(await rows('TOP_10')).toEqual([
      [a.id, 1, true],
      [w1.id, 2, false],
    ]);
    expect(await rows('WORST_3')).toEqual([[w2.id, 1, true]]);
  });

  it('refuses a drop on a full Top 10 or Peores, also for a move, and changes nothing', async () => {
    const user = await member();
    const movies = await createMovies(15);
    await openSeason({ year: YEAR, closesAt: null });
    for (const m of movies.slice(0, 10)) await addPick(pick(user.id, m.id, 'TOP_10'));
    for (const m of movies.slice(10, 13)) await addPick(pick(user.id, m.id, 'WORST_3'));
    const before = await prisma.yearTopPick.findMany({ orderBy: { id: 'asc' } });

    // Draft movie into a full Top 10 and a full Peores.
    await expect(place(user.id, movies[13].id, 'TOP_10', 1)).rejects.toThrow(/10/);
    await expect(place(user.id, movies[13].id, 'WORST_3', 1)).rejects.toThrow(/3/);
    // Moves into a full list.
    await expect(place(user.id, movies[10].id, 'TOP_10', 1, 'WORST_3')).rejects.toThrow(/10/);
    await expect(place(user.id, movies[0].id, 'WORST_3', 1, 'TOP_10')).rejects.toThrow(/3/);
    // Copy into a full list from Mejor vista.
    await addPick(pick(user.id, movies[14].id, 'BEST_SEEN'));
    await expect(place(user.id, movies[14].id, 'TOP_10', 1, 'BEST_SEEN')).rejects.toThrow(/10/);

    const bestSeen = before.length + 1;
    const after = await prisma.yearTopPick.findMany({ orderBy: { id: 'asc' } });
    expect(after).toHaveLength(bestSeen);
    expect(after.slice(0, before.length)).toEqual(before);
  });

  it('refuses a Borrador movie in Top 10 when it is in Peores, and the reverse', async () => {
    const user = await member();
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'WORST_3'));
    await addPick(pick(user.id, b.id, 'TOP_10'));

    await expect(place(user.id, a.id, 'TOP_10', 1)).rejects.toThrow(/Peores/);
    await expect(place(user.id, b.id, 'WORST_3', 1)).rejects.toThrow(/Top 10/);
    // A move from a list the movie is not in is refused too.
    await expect(place(user.id, a.id, 'TOP_10', 1, 'TOP_10')).rejects.toThrow(/Peores/);
    await expect(place(user.id, c.id, 'WORST_3', 1, 'TOP_10')).rejects.toThrow(
      /no está en tu lista/i
    );
    expect(await rows('TOP_10')).toEqual([[b.id, 1, true]]);
    expect(await rows('WORST_3')).toEqual([[a.id, 1, true]]);
  });

  it('copies a pick into Mejor vista, replacing the old one and keeping the source', async () => {
    const user = await member();
    const [a, b] = await createMovies(2);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'TOP_10'));
    await addPick(pick(user.id, b.id, 'BEST_SEEN'));

    await place(user.id, a.id, 'BEST_SEEN', 1, 'TOP_10');
    const mine = await getMyYearTop(user.id, YEAR);
    expect(mine.bestSeen?.id).toBe(a.id);
    expect(mine.top10.map((m) => m.id)).toEqual([a.id]);
    expect(await prisma.yearTopPick.count({ where: { pickType: 'BEST_SEEN' } })).toBe(1);
  });

  it('refuses when the season is not OPEN', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await expect(place(user.id, movie.id, 'TOP_10', 1)).rejects.toThrow(/no está abierto/i);

    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await expect(place(user.id, movie.id, 'WORST_3', 1, 'TOP_10')).rejects.toThrow(
      /no está abierto/i
    );
    expect(await rows('TOP_10')).toEqual([[movie.id, 1, true]]);
  });
});

describe('movePickToDraft', () => {
  it('a drop on Borrador removes the pick and saves it as a draft, also for a pick never drafted', async () => {
    const user = await member();
    const [a, b] = await createMovies(2);
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, a.id, 'TOP_10'));
    await addPick(pick(user.id, b.id, 'TOP_10'));

    await movePickToDraft(pick(user.id, a.id, 'TOP_10'));
    const mine = await getMyYearTop(user.id, YEAR);
    expect(mine.top10.map((m) => m.id)).toEqual([b.id]);
    expect(mine.drafts.map((m) => m.id)).toEqual([a.id]);
  });

  it('is idempotent when the movie is already a draft', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await addDraft({ userId: user.id, year: YEAR, movieId: movie.id });
    await addPick(pick(user.id, movie.id, 'BEST_SEEN'));

    await movePickToDraft(pick(user.id, movie.id, 'BEST_SEEN'));
    expect(await prisma.yearTopDraft.count()).toBe(1);
    expect(await prisma.yearTopPick.count()).toBe(0);
  });

  it('renumbers the source list and promotes the new rank 1', async () => {
    const user = await member();
    const [a, b, c] = await createMovies(3);
    await openSeason({ year: YEAR, closesAt: null });
    for (const m of [a, b, c]) await addPick(pick(user.id, m.id, 'WORST_3'));

    await movePickToDraft(pick(user.id, a.id, 'WORST_3'));
    const rows = await prisma.yearTopPick.findMany({ orderBy: { position: 'asc' } });
    expect(rows.map((r) => [r.movieId, r.position, r.isTopPosition])).toEqual([
      [b.id, 1, true],
      [c.id, 2, false],
    ]);
  });

  it('refuses a pick that is not in the list, and a season that is not OPEN, saving no draft', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await expect(movePickToDraft(pick(user.id, movie.id, 'TOP_10'))).rejects.toThrow(
      /no está en tu lista/i
    );
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await expect(movePickToDraft(pick(user.id, movie.id, 'TOP_10'))).rejects.toThrow(
      /no está abierto/i
    );
    expect(await prisma.yearTopDraft.count()).toBe(0);
    expect(await prisma.yearTopPick.count()).toBe(1);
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

describe('getYearTopCovers', () => {
  it('leaves out a year whose season is OPEN or CLOSED until it is PUBLISHED', async () => {
    const [user, movie] = [await member(), await createMovie()];
    await openSeason({ year: YEAR, closesAt: null });
    await addPick(pick(user.id, movie.id, 'TOP_10'));
    // Stats normally appear on publish: force them to prove the season decides.
    await prisma.yearTopMovieStats.create({
      data: { movieId: movie.id, year: YEAR, pickType: 'TOP_10', totalPoints: 2 },
    });
    expect((await getYearTopCovers())[YEAR]).toBeUndefined();

    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    expect((await getYearTopCovers())[YEAR]).toBeUndefined();

    await publishSeason(YEAR);
    expect((await getYearTopCovers())[YEAR]?.['top-10']).toEqual([
      { id: movie.id, posterUrl: movie.posterUrl },
    ]);
  });

  it('matches the first two movies of getYearTopMovies for each list', async () => {
    const [ana, beto] = [await member('Ana Pérez'), await member('Beto Gómez')];
    // Created out of title and date order, so ids cannot stand in for either.
    const movies = [];
    for (const [title, releaseDate] of [
      ['Delta', '2001-01-01'],
      ['Charlie', '2003-01-01'],
      ['Bravo', '2002-01-01'],
      ['Alpha', '2001-01-01'],
    ]) {
      movies.push(
        await createMovie({
          title,
          releaseDate: new Date(releaseDate),
          posterUrl: `/${title}.jpg`,
        })
      );
    }
    await openSeason({ year: YEAR, closesAt: null });
    for (const movie of movies) {
      await addPick(pick(ana.id, movie.id, 'TOP_10'));
    }
    // Peores holds three picks, so Duales has three movies.
    for (const movie of movies.slice(1)) {
      await addPick(pick(beto.id, movie.id, 'WORST_3'));
    }
    await addPick(pick(beto.id, movies[0].id, 'TOP_10'));
    // Mejor vista holds one pick per member.
    const carla = await member('Carla Díaz');
    for (const [i, user] of [ana, beto, carla].entries()) {
      await addPick(pick(user.id, movies[i].id, 'BEST_SEEN'));
    }
    await setSeasonStatus({ year: YEAR, from: 'OPEN', to: 'CLOSED' });
    await publishSeason(YEAR);

    const covers = (await getYearTopCovers())[YEAR];
    for (const [slug, pickType] of [
      ['top-10', 'TOP_10'],
      ['best-seen', 'BEST_SEEN'],
      ['worst-3', 'WORST_3'],
      ['best-and-worst', 'BEST_AND_WORST'],
    ] as const) {
      const page = await getYearTopMovies({ year: YEAR, pickType, page: 1, limit: 30 });
      expect(page.movies.length).toBeGreaterThan(2);
      expect(covers?.[slug]).toEqual(
        page.movies.slice(0, 2).map((m) => ({ id: m.id, posterUrl: m.posterUrl }))
      );
    }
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
