import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie } from '../../../tests/integration/factories';

const migrationSql = readFileSync(
  path.join(
    process.cwd(),
    'prisma/migrations/20261215140200_watch_offers_and_streaming_providers/migration.sql'
  ),
  'utf8'
);
const MARKER = '-- BACKFILL';
// Re-runs exactly what the migration ran, read from the file so they cannot drift.
const backfillSql = migrationSql.slice(migrationSql.indexOf(MARKER));

const p = (id: number, name: string, logoPath: string | null = `/${id}.jpg`) => ({
  id,
  name,
  logoPath,
});

async function seed(movieId: number, country: string, providers: string) {
  await prisma.movieWatchProviders.create({ data: { movieId, country, providers } });
}

beforeEach(async () => {
  await resetDatabase();
});

describe('watch offers backfill (migration)', () => {
  it('the migration file has a backfill section', () => {
    expect(migrationSql.indexOf(MARKER)).toBeGreaterThan(0);
  });

  it('derives offers and the provider catalogue from the stored JSON, ignoring buy', async () => {
    const movie = await createMovie();
    await seed(
      movie.id,
      'AR',
      JSON.stringify({
        flatrate: [p(8, 'Netflix'), p(11, 'MUBI')],
        free: [p(300, 'Pluto')],
        ads: [p(300, 'Pluto')],
        rent: [p(2, 'Apple TV', null)],
        buy: [p(3, 'Google Play')],
      })
    );

    await prisma.$executeRawUnsafe(backfillSql);

    const offers = await prisma.movieWatchOffer.findMany({
      orderBy: [{ providerId: 'asc' }, { kind: 'asc' }],
    });
    expect(offers.map((o) => [o.country, o.providerId, o.kind])).toEqual([
      ['AR', 2, 'RENT'],
      ['AR', 8, 'FLATRATE'],
      ['AR', 11, 'FLATRATE'],
      ['AR', 300, 'FREE'],
      ['AR', 300, 'ADS'],
    ]);
    const catalogue = await prisma.watchProvider.findMany({ orderBy: { id: 'asc' } });
    expect(catalogue).toEqual([
      { id: 2, name: 'Apple TV', logoPath: null },
      { id: 8, name: 'Netflix', logoPath: '/8.jpg' },
      { id: 11, name: 'MUBI', logoPath: '/11.jpg' },
      { id: 300, name: 'Pluto', logoPath: '/300.jpg' },
    ]);
  });

  it('keeps one catalogue row per provider across countries and movies', async () => {
    const a = await createMovie();
    const b = await createMovie();
    await seed(a.id, 'AR', JSON.stringify({ flatrate: [p(8, 'Netflix')] }));
    await seed(a.id, 'UY', JSON.stringify({ flatrate: [p(8, 'Netflix')] }));
    await seed(b.id, 'AR', JSON.stringify({ flatrate: [p(8, 'Netflix')] }));

    await prisma.$executeRawUnsafe(backfillSql);

    expect(await prisma.watchProvider.count()).toBe(1);
    expect(await prisma.movieWatchOffer.count()).toBe(3);
  });

  it('handles missing keys and empty arrays', async () => {
    const movie = await createMovie();
    await seed(movie.id, 'AR', JSON.stringify({ flatrate: [] }));
    await seed(movie.id, 'UY', JSON.stringify({}));
    await seed(movie.id, 'CL', JSON.stringify({ ads: [p(300, 'Pluto')] }));

    await prisma.$executeRawUnsafe(backfillSql);

    const offers = await prisma.movieWatchOffer.findMany();
    expect(offers.map((o) => [o.country, o.providerId, o.kind])).toEqual([['CL', 300, 'ADS']]);
  });

  it('skips rows that are not valid JSON or have an unexpected shape, and keeps the good ones', async () => {
    const bad = await createMovie();
    const good = await createMovie();
    await seed(bad.id, 'AR', '{not json');
    await seed(bad.id, 'UY', '[]');
    await seed(bad.id, 'CL', JSON.stringify({ flatrate: 'oops' }));
    await seed(bad.id, 'BR', JSON.stringify({ flatrate: [{ id: 'x', name: 'Bad id' }, null, 7] }));
    await seed(bad.id, 'MX', JSON.stringify({ flatrate: [{ id: 99999999999, name: 'Huge' }] }));
    await seed(good.id, 'AR', JSON.stringify({ flatrate: [p(8, 'Netflix')] }));

    await expect(prisma.$executeRawUnsafe(backfillSql)).resolves.toBeDefined();

    const offers = await prisma.movieWatchOffer.findMany();
    expect(offers.map((o) => [o.movieId, o.country, o.providerId])).toEqual([[good.id, 'AR', 8]]);
    expect(await prisma.watchProvider.count()).toBe(1);
  });

  it('is idempotent', async () => {
    const movie = await createMovie();
    await seed(movie.id, 'AR', JSON.stringify({ flatrate: [p(8, 'Netflix')], free: [p(300, 'Pluto')] }));

    await prisma.$executeRawUnsafe(backfillSql);
    await prisma.$executeRawUnsafe(backfillSql);

    expect(await prisma.movieWatchOffer.count()).toBe(2);
    expect(await prisma.watchProvider.count()).toBe(2);
  });
});
