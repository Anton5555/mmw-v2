import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getPhase: vi.fn(),
  userFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  mamFindUnique: vi.fn(),
  yearTopFindMany: vi.fn(),
  yearTopSeasonFindMany: vi.fn(),
  listFindMany: vi.fn(),
  movieListGroupBy: vi.fn(),
  editionFindMany: vi.fn(),
  triviaFindMany: vi.fn(),
  nominationFindMany: vi.fn(),
}));

// Only the models the profile may read. Anything else (ImdbLtaRating,
// ImdbLtaSkip, ...) is undefined, so touching it throws and fails the test.
vi.mock('@/lib/db', () => ({
  prisma: {
    user: { findFirst: mocks.userFindFirst, findUnique: mocks.userFindUnique },
    mamParticipant: { findUnique: mocks.mamFindUnique },
    yearTopParticipant: { findMany: mocks.yearTopFindMany },
    yearTopSeason: { findMany: mocks.yearTopSeasonFindMany },
    list: { findMany: mocks.listFindMany },
    movieList: { groupBy: mocks.movieListGroupBy },
    oscarEdition: { findMany: mocks.editionFindMany },
    imdbLtaTriviaGame: { findMany: mocks.triviaFindMany },
    imdbLtaNomination: { findMany: mocks.nominationFindMany },
  },
}));
vi.mock('@/lib/api/imdb-lta', () => ({ getImdbLtaPhase: mocks.getPhase }));

import {
  getMemberProfile,
  presentOscarRows,
  resolveMemberParam,
} from './member-profile';

const NOMINATIONS = [
  { movie: { id: 2, title: 'Zodiac', posterUrl: '/z.jpg' } },
  { movie: { id: 1, title: 'Alien', posterUrl: '/a.jpg' } },
];

beforeEach(() => {
  mocks.getPhase.mockResolvedValue('RATING_OPEN');
  mocks.userFindFirst.mockResolvedValue(null);
  mocks.userFindUnique.mockResolvedValue(null);
  mocks.mamFindUnique.mockResolvedValue(null);
  mocks.yearTopFindMany.mockResolvedValue([]);
  mocks.yearTopSeasonFindMany.mockResolvedValue([]);
  mocks.listFindMany.mockResolvedValue([]);
  mocks.movieListGroupBy.mockResolvedValue([]);
  mocks.editionFindMany.mockResolvedValue([]);
  mocks.triviaFindMany.mockResolvedValue([]);
  mocks.nominationFindMany.mockResolvedValue(NOMINATIONS);
});

describe('LTA nominations appear on a profile only in RATING_CLOSED', () => {
  it.each(['NOMINATION_OPEN', 'NOMINATION_CLOSED', 'RATING_OPEN'])(
    'are absent in %s and never queried',
    async (phase) => {
      mocks.getPhase.mockResolvedValue(phase);
      const profile = await getMemberProfile('u1');
      expect(profile.ltaNominations).toBeNull();
      expect(mocks.nominationFindMany).not.toHaveBeenCalled();
    }
  );

  it('are present, ordered by title, in RATING_CLOSED', async () => {
    mocks.getPhase.mockResolvedValue('RATING_CLOSED');
    const profile = await getMemberProfile('u1');
    expect(profile.ltaNominations).toEqual([
      { movieId: 1, title: 'Alien', posterUrl: '/a.jpg' },
      { movieId: 2, title: 'Zodiac', posterUrl: '/z.jpg' },
    ]);
  });
});

describe('profile never includes IMDB LTA scores, rating counts or rankings', () => {
  it('selects only movie fields for nominations and has no rating-shaped keys', async () => {
    mocks.getPhase.mockResolvedValue('RATING_CLOSED');
    const profile = await getMemberProfile('u1');

    const args = mocks.nominationFindMany.mock.calls[0][0];
    expect(args.where).toEqual({ userId: 'u1' });
    expect(JSON.stringify(args.select)).not.toMatch(
      /rating|score|skip|average|batch|pinned/i
    );

    const keys = new Set<string>();
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          keys.add(k);
          walk(v);
        }
      }
    };
    walk(profile.ltaNominations);
    expect([...keys].sort()).toEqual(['movieId', 'posterUrl', 'title']);
  });
});

describe('oscars', () => {
  it('Oscar picks of an edition whose ceremony has not passed are not on the profile', () => {
    const now = new Date('2027-03-10T12:00:00Z');
    const rows = presentOscarRows(
      [
        {
          year: 2027,
          ceremonyDate: new Date('2027-03-20T00:00:00Z'),
          isActive: true,
          score: 2,
          rank: 1,
          categoriesWithWinner: 3,
        },
        {
          year: 2026,
          ceremonyDate: new Date('2026-03-01T00:00:00Z'),
          isActive: false,
          score: 2,
          rank: 1,
          categoriesWithWinner: 3,
        },
      ],
      now
    );
    expect(rows[0]).toEqual({ year: 2027, closed: false });
    expect(rows[1]).toEqual({
      year: 2026,
      closed: true,
      score: 2,
      rank: 1,
      categoriesWithWinner: 3,
      isWinner: true,
    });
  });

  it('keeps an inactive edition with a future ceremony open (archive rule)', () => {
    const [row] = presentOscarRows(
      [
        {
          year: 2027,
          ceremonyDate: new Date('2027-03-20T00:00:00Z'),
          isActive: false,
          score: 2,
          rank: 1,
          categoriesWithWinner: 3,
        },
      ],
      new Date('2027-03-10T00:00:00Z')
    );
    expect(row).toEqual({ year: 2027, closed: false });
  });

  it('marks no winner when nobody has scored yet', () => {
    const [row] = presentOscarRows(
      [
        {
          year: 2026,
          ceremonyDate: new Date('2026-03-01T00:00:00Z'),
          isActive: false,
          score: 0,
          rank: 1,
          categoriesWithWinner: 0,
        },
      ],
      new Date('2027-01-01T00:00:00Z')
    );
    expect(row).toMatchObject({ closed: true, isWinner: false });
  });
});

describe('mam', () => {
  it('counts picks, mentions and tops; cards skip mentions, top first, max 12', async () => {
    const pick = (
      id: number,
      score: number,
      mentions = false,
      rank: number | null = null
    ) => ({
      score,
      review: score === 5 ? 'x'.repeat(300) : null,
      isSpecialMention: mentions,
      movie: {
        id,
        title: `M${id}`,
        originalTitle: `M${id}`,
        originalLanguage: 'en',
        posterUrl: '/p.jpg',
        mamRank: rank,
      },
    });
    mocks.mamFindUnique.mockResolvedValue({
      slug: 'anton',
      picks: [
        pick(1, 1, false, 5),
        pick(2, 5, false, 9),
        pick(3, 0, true),
        pick(4, 1, false, 2),
        ...Array.from({ length: 14 }, (_, i) => pick(10 + i, 1, false, 20 + i)),
      ],
    });
    const { mam } = await getMemberProfile('u1');
    expect(mam).toMatchObject({
      slug: 'anton',
      chosen: 17,
      top: 1,
      mentions: 1,
    });
    expect(mam!.picks).toHaveLength(12);
    expect(mam!.picks[0].movieId).toBe(2);
    expect(mam!.picks[0].reviewExcerpt!.length).toBeLessThanOrEqual(161);
    expect(mam!.picks.map((p) => p.movieId)).not.toContain(3);
    expect(mam!.picks[1].movieId).toBe(4);
  });
});

describe('year tops', () => {
  it('groups picks by year (newest first) and type, top position first', async () => {
    const pick = (
      year: number,
      pickType: string,
      id: number,
      isTopPosition = false
    ) => ({
      year,
      pickType,
      isTopPosition,
      position: null,
      movie: { id, title: `M${id}`, posterUrl: '/p.jpg' },
    });
    mocks.yearTopFindMany.mockResolvedValue([
      {
        slug: 'anton-yt',
        picks: [
          pick(2024, 'TOP_10', 1),
          pick(2025, 'WORST_3', 2),
          pick(2025, 'TOP_10', 3),
          pick(2025, 'TOP_10', 4, true),
        ],
      },
    ]);
    const { yearTops } = await getMemberProfile('u1');
    expect(yearTops.map((y) => y.year)).toEqual([2025, 2024]);
    expect(yearTops[0].groups.map((g) => g.type)).toEqual([
      'TOP_10',
      'WORST_3',
    ]);
    expect(yearTops[0].groups[0].picks.map((p) => p.movieId)).toEqual([4, 3]);
    expect(yearTops[0].participantSlug).toBe('anton-yt');
  });

  it('orders submitted picks by their stored rank', async () => {
    const movie = (id: number, title: string) => ({ id, title, posterUrl: '' });
    mocks.yearTopFindMany.mockResolvedValue([
      {
        slug: 'anton-yt',
        picks: [
          { year: 2026, pickType: 'TOP_10', isTopPosition: false, position: 2, movie: movie(1, 'A') },
          { year: 2026, pickType: 'TOP_10', isTopPosition: true, position: 1, movie: movie(2, 'B') },
        ],
      },
    ]);
    const { yearTops } = await getMemberProfile('u1');
    expect(yearTops[0].groups[0].picks.map((p) => p.movieId)).toEqual([2, 1]);
  });
});

describe('year-top picks of an unpublished year are never on a profile', () => {
  it('leaves years whose season is not PUBLISHED out of the pick query', async () => {
    mocks.yearTopSeasonFindMany.mockResolvedValue([{ year: 2026 }]);
    await getMemberProfile('u1');
    expect(mocks.yearTopSeasonFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: { not: 'PUBLISHED' } } })
    );
    const args = mocks.yearTopFindMany.mock.calls[0][0];
    expect(args.select.picks.where).toEqual({ year: { notIn: [2026] } });
  });
});

describe('resolveMemberParam', () => {
  it('is not found when neither slug nor id match', async () => {
    await expect(resolveMemberParam('nobody')).resolves.toEqual({
      kind: 'notFound',
    });
  });
});
