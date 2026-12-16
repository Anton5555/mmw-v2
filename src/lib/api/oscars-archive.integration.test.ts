import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import {
  createOscarEdition,
  createUsers,
} from '../../../tests/integration/factories';
import {
  getArchivedEditions,
  getClosedEditionArchive,
} from './oscars-archive';

const NOW = new Date('2026-06-01T12:00:00Z');
const PAST = new Date('2026-03-15T01:00:00Z');

type Edition = Awaited<ReturnType<typeof createOscarEdition>>;

async function ballotFor(userId: string, edition: Edition, picks: number[]) {
  return prisma.oscarBallot.create({
    data: {
      userId,
      editionId: edition.id,
      picks: {
        create: edition.categories.map((c, i) => ({
          categoryId: c.id,
          nomineeId: c.nominees[picks[i]].id,
        })),
      },
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
});

describe('getClosedEditionArchive', () => {
  it('counts hits per category and joins ballots to their picks', async () => {
    const [alice, bob, carol] = await createUsers(3);
    const edition = await createOscarEdition({
      year: 2025,
      isActive: false,
      ceremonyDate: PAST,
      categories: 2,
    });
    const [c1, c2] = edition.categories;
    await ballotFor(alice.id, edition, [0, 0]);
    await ballotFor(bob.id, edition, [0, 1]);
    await ballotFor(carol.id, edition, [1, 1]);
    await prisma.oscarCategory.update({
      where: { id: c1.id },
      data: { winnerId: c1.nominees[0].id },
    });
    await prisma.oscarBallot.updateMany({ where: { userId: alice.id }, data: { score: 1 } });
    await prisma.oscarBallot.updateMany({ where: { userId: bob.id }, data: { score: 1 } });
    await prisma.oscarBallot.updateMany({ where: { userId: carol.id }, data: { score: 0 } });

    const archive = await getClosedEditionArchive(2025, NOW);

    expect(archive).not.toBeNull();
    expect(archive!.categoriesWithWinner).toBe(1);

    const first = archive!.categories.find((c) => c.id === c1.id)!;
    expect(first.winner?.nomineeId).toBe(c1.nominees[0].id);
    expect(first.hitUsers.map((u) => u.userId).sort()).toEqual([alice.id, bob.id].sort());

    const second = archive!.categories.find((c) => c.id === c2.id)!;
    expect(second.winner).toBeNull();
    expect(second.hitUsers).toEqual([]);

    const bobBallot = archive!.ballots.find((b) => b.userId === bob.id)!;
    expect(bobBallot.picks).toEqual(
      expect.arrayContaining([
        { categoryId: c1.id, nomineeId: c1.nominees[0].id },
        { categoryId: c2.id, nomineeId: c2.nominees[1].id },
      ]),
    );
    expect(bobBallot.picks).toHaveLength(2);
    expect(archive!.leaderboard.map((e) => [e.userId === carol.id, e.rank])).toEqual([
      [false, 1],
      [false, 1],
      [true, 3],
    ]);
  });

  it('returns null for an edition that is still open', async () => {
    const [alice] = await createUsers(1);
    const edition = await createOscarEdition({
      year: 2027,
      isActive: true,
      ceremonyDate: new Date('2027-03-15T01:00:00Z'),
    });
    await ballotFor(alice.id, edition, [0, 0]);

    await expect(getClosedEditionArchive(2027, NOW)).resolves.toBeNull();
    await expect(getClosedEditionArchive(1999, NOW)).resolves.toBeNull();
  });
});

describe('getArchivedEditions', () => {
  it('an edition with no winners has no winner and zero categories with a winner', async () => {
    const [alice] = await createUsers(1);
    const empty = await createOscarEdition({ year: 2024, isActive: false });
    await ballotFor(alice.id, empty, [0, 0]);
    await createOscarEdition({
      year: 2027,
      isActive: true,
      ceremonyDate: new Date('2027-03-15T01:00:00Z'),
    });

    const editions = await getArchivedEditions(NOW);

    expect(editions).toHaveLength(1);
    expect(editions[0]).toMatchObject({
      year: 2024,
      ballots: 1,
      categories: 2,
      categoriesWithWinner: 0,
      winners: null,
    });
  });
});
