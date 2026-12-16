import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImdbLtaPhase } from '@generated/prisma/client';

const { getImdbLtaPhase, listOfficialRanking, prismaMock } = vi.hoisted(() => ({
  getImdbLtaPhase: vi.fn(),
  listOfficialRanking: vi.fn(),
  prismaMock: {
    imdbLtaRating: { findMany: vi.fn() },
    imdbLtaSkip: { groupBy: vi.fn() },
    imdbLtaNomination: { findMany: vi.fn() },
    imdbLtaBatch: { count: vi.fn() },
    movie: { findMany: vi.fn() },
  },
}));

vi.mock('next/cache', () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock('@/lib/db', () => ({ prisma: prismaMock }));
vi.mock('@/lib/api/imdb-lta', () => ({ getImdbLtaPhase, listOfficialRanking }));
vi.mock('@/lib/api/imdb-lta-batches', () => ({
  loadMovieBatchStates: vi.fn(async () => new Map()),
}));

import { loadMovieBatchStates } from '@/lib/api/imdb-lta-batches';
import {
  agreementPhrase,
  loadSeasonRecap,
  summarizeClubRecap,
  summarizePersonalRecap,
  type ClubRecap,
  type RecapMovie,
} from '@/lib/api/imdb-lta-recap';

function m(id: number, averageScore: number, ratingCount = 6): RecapMovie {
  return {
    id,
    title: `Movie ${id}`,
    originalTitle: `Movie ${id}`,
    posterUrl: '',
    averageScore,
    ratingCount,
  };
}

function scores(movieId: number, values: number[], startUser = 0) {
  return values.map((score, i) => ({
    userId: `u${startUser + i}`,
    movieId,
    score,
  }));
}

describe('loadSeasonRecap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ImdbLtaPhase.NOMINATION_OPEN,
    ImdbLtaPhase.NOMINATION_CLOSED,
    ImdbLtaPhase.RATING_OPEN,
  ])('returns null and reads nothing in %s', async (phase) => {
    getImdbLtaPhase.mockResolvedValue(phase);
    expect(await loadSeasonRecap('u1')).toBeNull();
    expect(listOfficialRanking).not.toHaveBeenCalled();
    expect(prismaMock.imdbLtaRating.findMany).not.toHaveBeenCalled();
    expect(prismaMock.imdbLtaNomination.findMany).not.toHaveBeenCalled();
  });

  it('only counts released movies, in the club totals and in the personal section', async () => {
    getImdbLtaPhase.mockResolvedValue(ImdbLtaPhase.RATING_CLOSED);
    // 1 and 2 are released; 3 is still open and 4 is locked.
    vi.mocked(loadMovieBatchStates).mockResolvedValue(
      new Map([
        [1, 'released'],
        [2, 'released'],
        [3, 'open'],
        [4, 'locked'],
      ]) as Awaited<ReturnType<typeof loadMovieBatchStates>>
    );
    listOfficialRanking.mockResolvedValue({
      movies: [m(1, 7), m(2, 6)],
    });
    const allRatings = [
      { userId: 'u1', movieId: 1, score: 8 },
      { userId: 'u1', movieId: 2, score: 6 },
      { userId: 'u1', movieId: 3, score: 10 },
      { userId: 'u1', movieId: 4, score: 10 },
      { userId: 'u2', movieId: 1, score: 6 },
      { userId: 'u3', movieId: 3, score: 2 },
      { userId: 'u3', movieId: 4, score: 2 },
    ];
    prismaMock.imdbLtaRating.findMany.mockImplementation(
      async (args?: { where?: { userId?: string } }) =>
        args?.where?.userId
          ? allRatings.filter((r) => r.userId === args.where?.userId)
          : allRatings
    );
    prismaMock.imdbLtaSkip.groupBy.mockResolvedValue([
      { movieId: 1, _count: { _all: 2 } },
      { movieId: 3, _count: { _all: 5 } },
      { movieId: 4, _count: { _all: 3 } },
    ]);
    prismaMock.imdbLtaBatch.count.mockResolvedValue(2);
    prismaMock.imdbLtaNomination.findMany.mockResolvedValue([
      { movieId: 2 },
      { movieId: 3 },
      { movieId: 4 },
    ]);
    prismaMock.movie.findMany.mockImplementation(
      async (args: { where: { id: { in: number[] } } }) =>
        args.where.id.in.map((id) => ({
          id,
          title: `Movie ${id}`,
          originalTitle: `Movie ${id}`,
          posterUrl: '',
        }))
    );

    const recap = await loadSeasonRecap('u1');
    expect(recap).not.toBeNull();
    const { club, personal } = recap!;

    expect(club.totals).toEqual({ lotes: 2, movies: 2, ratings: 3, raters: 2 });
    expect(club.seasonAverage).toBe(6.7);
    expect(club.mostWatched.map((x) => x.id)).toEqual([1, 2]);
    expect(club.mostDivisive.map((x) => x.movie.id)).toEqual([1, 2]);
    expect(club.mostWanted.map((x) => x.movie.id)).toEqual([1]);
    expect(club.mostWanted[0].count).toBe(2);

    expect(personal.scoredCount).toBe(2);
    expect(personal.myAverage).toBe(7);
    expect(personal.top3.map((t) => t.movie.id)).toEqual([1, 2]);
    expect(personal.nominations.map((n) => n.movie.id)).toEqual([2]);
  });
});

describe('summarizeClubRecap', () => {
  const qualified = [m(1, 9), m(2, 8.5), m(3, 8), m(4, 7)];

  it('builds podium, top 10 and totals from the qualified ranking only', () => {
    const club = summarizeClubRecap({
      qualified,
      releasedScores: [
        ...scores(1, [9, 9, 9, 9, 9, 9]),
        ...scores(99, [1, 10], 0), // released but not qualified
      ],
      wantCounts: [],
      loteCount: 3,
      releasedMovieCount: 12,
    });
    expect(club.podium.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(club.top10).toHaveLength(4);
    expect(club.totals).toEqual({
      lotes: 3,
      movies: 12,
      ratings: 8,
      raters: 6,
    });
    // Not qualified, so never in the highlights.
    expect(club.mostDivisive.map((x) => x.movie.id)).not.toContain(99);
    expect(club.mostWatched.map((x) => x.id)).not.toContain(99);
  });

  it('picks the most divisive by spread among qualified movies', () => {
    const club = summarizeClubRecap({
      qualified: [m(1, 7), m(2, 7)],
      releasedScores: [
        ...scores(1, [7, 7, 7, 7, 7, 7]),
        ...scores(2, [1, 10, 1, 10, 1, 10]),
      ],
      wantCounts: [],
      loteCount: 1,
      releasedMovieCount: 2,
    });
    expect(club.mostDivisive[0].movie.id).toBe(2);
    expect(club.mostDivisive[0].spread).toBeCloseTo(4.5, 5);
  });

  it('orders most watched by rating count', () => {
    const club = summarizeClubRecap({
      qualified: [m(1, 9, 6), m(2, 8, 10), m(3, 7, 8)],
      releasedScores: [],
      wantCounts: [],
      loteCount: 1,
      releasedMovieCount: 3,
    });
    expect(club.mostWatched.map((x) => x.id)).toEqual([2, 3, 1]);
  });

  it('lists the most wanted Quiero ver, ignoring movies without any pin', () => {
    const club = summarizeClubRecap({
      qualified,
      releasedScores: [],
      wantCounts: [
        { movie: m(3, 8), count: 2 },
        { movie: m(4, 7), count: 5 },
      ],
      loteCount: 1,
      releasedMovieCount: 4,
    });
    expect(club.mostWanted.map((x) => x.movie.id)).toEqual([4, 3]);
    expect(club.mostWanted[0].count).toBe(5);
  });

  it('has empty highlights when nothing qualified', () => {
    const club = summarizeClubRecap({
      qualified: [],
      releasedScores: [],
      wantCounts: [],
      loteCount: 0,
      releasedMovieCount: 0,
    });
    expect(club.podium).toEqual([]);
    expect(club.mostDivisive).toEqual([]);
    expect(club.seasonAverage).toBeNull();
  });
});

describe('summarizePersonalRecap', () => {
  const club = {
    qualified: [m(1, 9), m(2, 8), m(3, 7), m(4, 6), m(5, 5)],
    seasonAverage: 7,
  } as unknown as ClubRecap;
  const allMovies = new Map(
    [1, 2, 3, 4, 5, 6].map((id) => [id, m(id, 0, 0)])
  );

  it('computes counts, averages, top 3 and diffs against the club', () => {
    const personal = summarizePersonalRecap({
      club,
      movies: allMovies,
      myScores: [
        { movieId: 1, score: 10 }, // +1
        { movieId: 2, score: 5 }, // -3
        { movieId: 3, score: 8 }, // +1
        { movieId: 4, score: 6 }, // 0
        { movieId: 6, score: 9 }, // not qualified
      ],
      myNominationMovieIds: [],
    });
    expect(personal.scoredCount).toBe(5);
    expect(personal.myAverage).toBe(7.6);
    expect(personal.clubAverage).toBe(7);
    expect(personal.top3.map((x) => x.movie.id)).toEqual([1, 6, 3]);
    expect(personal.aboveClub.map((x) => x.movie.id)).toEqual([1, 3]);
    expect(personal.belowClub.map((x) => x.movie.id)).toEqual([2]);
    // Not qualified movies are excluded from the club comparison.
    expect(personal.aboveClub.map((x) => x.movie.id)).not.toContain(6);
  });

  it('never exposes another member score, only club averages', () => {
    const personal = summarizePersonalRecap({
      club,
      movies: allMovies,
      myScores: [{ movieId: 1, score: 10 }],
      myNominationMovieIds: [1],
    });
    const json = JSON.stringify(personal);
    expect(json).not.toContain('userId');
    expect(Object.keys(personal.top3[0]).sort()).toEqual(
      ['movie', 'score'].sort()
    );
  });

  it('reports where nominations finished, with and without ranking', () => {
    const personal = summarizePersonalRecap({
      club,
      movies: allMovies,
      myScores: [],
      myNominationMovieIds: [2, 6],
    });
    const byId = new Map(personal.nominations.map((n) => [n.movie.id, n]));
    expect(byId.get(2)?.rank).toBe(2);
    expect(byId.get(2)?.of).toBe(5);
    expect(byId.get(6)?.rank).toBeNull();
  });

  it('measures agreement as mean absolute difference on qualified movies', () => {
    const personal = summarizePersonalRecap({
      club,
      movies: allMovies,
      myScores: [
        { movieId: 1, score: 10 }, // 1
        { movieId: 2, score: 6 }, // 2
        { movieId: 3, score: 7 }, // 0
        { movieId: 6, score: 1 }, // ignored
      ],
      myNominationMovieIds: [],
    });
    expect(personal.agreement?.meanDifference).toBe(1);
    expect(personal.agreement?.phrase).toBe('Bastante alineado');
  });

  it('has no agreement with fewer than 3 comparable scores', () => {
    const personal = summarizePersonalRecap({
      club,
      movies: allMovies,
      myScores: [
        { movieId: 1, score: 10 },
        { movieId: 2, score: 6 },
      ],
      myNominationMovieIds: [],
    });
    expect(personal.agreement).toBeNull();
  });

  it('handles a member who scored nothing', () => {
    const personal = summarizePersonalRecap({
      club,
      movies: allMovies,
      myScores: [],
      myNominationMovieIds: [],
    });
    expect(personal.scoredCount).toBe(0);
    expect(personal.myAverage).toBeNull();
    expect(personal.top3).toEqual([]);
  });
});

describe('agreementPhrase', () => {
  it.each([
    [0, 'Muy alineado'],
    [0.8, 'Muy alineado'],
    [0.81, 'Bastante alineado'],
    [1.3, 'Bastante alineado'],
    [1.31, 'Con criterio propio'],
    [2, 'Con criterio propio'],
    [2.01, 'A contramano del club'],
  ])('maps %s to %s', (value, phrase) => {
    expect(agreementPhrase(value)).toBe(phrase);
  });
});
