import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createUser } from '../../../tests/integration/factories';
import { slugifyName } from './slug';

/**
 * The backfill block of the `user_slug` migration, run against seeded users
 * (the migration itself already ran on an empty table when the test database
 * was created, so every seeded user starts without a slug).
 */
function backfillSql() {
  const migration = readFileSync(
    path.join(
      process.cwd(),
      'prisma/migrations/20261215140300_user_slug/migration.sql'
    ),
    'utf8'
  );
  const start = migration.indexOf('-- BACKFILL START');
  const end = migration.indexOf('-- BACKFILL END');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return migration.slice(start, end);
}

const at = (day: number) => new Date(Date.UTC(2025, 0, day));

beforeEach(async () => {
  await resetDatabase();
});

describe('user_slug backfill', () => {
  it('carries over MAM slugs, then year-top slugs, then name slugs with collision suffixes', async () => {
    const mamLinked = await createUser({ name: 'Antón Pérez', createdAt: at(1) });
    const yearTopLinked = await createUser({ name: 'Beto', createdAt: at(2) });
    const yearTopTaken = await createUser({ name: 'Carla', createdAt: at(3) });
    const mamOther = await createUser({ name: 'Dani', createdAt: at(4) });
    const firstJose = await createUser({ name: 'José Ñandú', createdAt: at(5) });
    const secondJose = await createUser({ name: 'Jose Nandu', createdAt: at(6) });
    const thirdJose = await createUser({ name: 'JOSÉ ÑANDÚ', createdAt: at(7) });
    const emoji = await createUser({ name: '🎬🎬', createdAt: at(8) });
    // Name slug equals a carried-over MAM slug: must not collide with it.
    const clash = await createUser({ name: 'Anton-Mam', createdAt: at(9) });

    await prisma.mamParticipant.createMany({
      data: [
        { displayName: 'Anton', slug: 'anton-mam', userId: mamLinked.id },
        { displayName: 'Dani', slug: 'shared', userId: mamOther.id },
        { displayName: 'Sin cuenta', slug: 'sin-cuenta' },
      ],
    });
    await prisma.yearTopParticipant.createMany({
      data: [
        { displayName: 'Beto', slug: 'beto-yt', userId: yearTopLinked.id },
        // Taken by Dani's MAM slug, so Carla falls back to her name.
        { displayName: 'Carla', slug: 'shared', userId: yearTopTaken.id },
      ],
    });

    await prisma.$executeRawUnsafe(backfillSql());

    const users = await prisma.user.findMany({ select: { id: true, slug: true } });
    const slugOf = (id: string) => users.find((u) => u.id === id)?.slug;

    expect(slugOf(mamLinked.id)).toBe('anton-mam');
    expect(slugOf(yearTopLinked.id)).toBe('beto-yt');
    expect(slugOf(mamOther.id)).toBe('shared');
    expect(slugOf(yearTopTaken.id)).toBe('carla');
    expect(slugOf(firstJose.id)).toBe('jose-nandu');
    expect(slugOf(secondJose.id)).toBe('jose-nandu-2');
    expect(slugOf(thirdJose.id)).toBe('jose-nandu-3');
    expect(slugOf(emoji.id)).toBe('miembro');
    expect(slugOf(clash.id)).toBe('anton-mam-2');

    // Every user has a slug and none repeats.
    const slugs = users.map((u) => u.slug);
    expect(slugs.every((s) => typeof s === 'string' && s.length > 0)).toBe(true);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('matches slugifyName for names without collisions', async () => {
    const names = [
      'Martínez',
      '  Ana -- María!! ',
      'Åsa Öberg',
      'a'.repeat(39) + ' bcd',
      '***',
    ];
    const created = [];
    for (const [i, name] of names.entries()) {
      created.push(await createUser({ name, createdAt: at(i + 1) }));
    }

    await prisma.$executeRawUnsafe(backfillSql());

    for (const user of created) {
      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.slug).toBe(slugifyName(user.name));
    }
  });

  it('is a no-op for users that already have a slug', async () => {
    const user = await createUser({ name: 'Ana', slug: 'custom' });
    await prisma.$executeRawUnsafe(backfillSql());
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.slug).toBe('custom');
  });
});
