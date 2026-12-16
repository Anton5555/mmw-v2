import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ country: { findMany: vi.fn() } }));
vi.mock('@/lib/db', () => ({ prisma: db }));

import { getMamCountriesWithMovieCounts } from './mam';

beforeEach(() => {
  db.country.findMany.mockResolvedValue([]);
});

describe('getMamCountriesWithMovieCounts', () => {
  it('only offers countries with MAM movies and counts only those movies', async () => {
    await getMamCountriesWithMovieCounts();

    const args = db.country.findMany.mock.calls[0][0];
    const mamMovie = { movie: { mamTotalPicks: { gt: 0 } } };
    expect(args.where).toEqual({ movies: { some: mamMovie } });
    expect(args.include._count.select.movies).toEqual({ where: mamMovie });
  });
});
