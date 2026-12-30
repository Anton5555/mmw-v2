import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import {
  createMovie,
  createOscarEdition,
  createUser,
} from '../../../tests/integration/factories';
import { updateImdbLtaPhase } from './imdb-lta';
import { getOscarLeaderboard } from './oscars';
import { getMemberNames } from './member-names';
import { getMemberProfile, resolveMemberParam } from './member-profile';

beforeEach(async () => {
  await resetDatabase();
});

describe('member profile (database)', () => {
  it('"Aportó a" excludes owned lists and ownerless lists', async () => {
    const [me, other] = [await createUser(), await createUser()];
    const movies = [await createMovie(), await createMovie(), await createMovie()];
    const listData = {
      description: '',
      letterboxdUrl: '',
      imgUrl: '',
      createdBy: 'x',
      tags: '',
    };
    const mine = await prisma.list.create({
      data: { ...listData, name: 'Mía', ownerId: me.id, status: 'OPEN' },
    });
    const theirs = await prisma.list.create({
      data: { ...listData, name: 'De otro', ownerId: other.id, status: 'OPEN' },
    });
    const ownerless = await prisma.list.create({
      data: { ...listData, name: 'Vieja' },
    });
    await prisma.movieList.createMany({
      data: [
        { listId: mine.id, movieId: movies[0].id, addedById: me.id },
        { listId: theirs.id, movieId: movies[0].id, addedById: me.id },
        { listId: theirs.id, movieId: movies[1].id, addedById: me.id },
        { listId: ownerless.id, movieId: movies[2].id, addedById: me.id },
      ],
    });

    const { lists } = await getMemberProfile(me.id);

    expect(lists.owned).toEqual([{ id: mine.id, name: 'Mía', status: 'OPEN' }]);
    expect(lists.contributed).toEqual([
      { id: theirs.id, name: 'De otro', count: 2 },
    ]);
  });

  it('Oscar ranks with ties match getOscarLeaderboard', async () => {
    const users = [
      await createUser(),
      await createUser(),
      await createUser(),
      await createUser(),
    ];
    const edition = await createOscarEdition({ year: 2026 });
    const scores = [3, 2, 2, 1];
    for (const [i, user] of users.entries()) {
      await prisma.oscarBallot.create({
        data: {
          userId: user.id,
          editionId: edition.id,
          score: scores[i],
          submittedAt: new Date(Date.UTC(2026, 2, i + 1)),
        },
      });
    }
    await prisma.oscarCategory.update({
      where: { id: edition.categories[0].id },
      data: { winnerId: edition.categories[0].nominees[0].id },
    });

    const leaderboard = await getOscarLeaderboard(edition.id);
    for (const entry of leaderboard) {
      const { oscars } = await getMemberProfile(entry.userId);
      expect(oscars).toHaveLength(1);
      expect(oscars[0]).toMatchObject({
        year: 2026,
        score: entry.score,
        rank: entry.rank,
        categoriesWithWinner: 1,
      });
    }
  });

  it('trivia wins count only SOLVED games', async () => {
    const [winner, admin] = [await createUser(), await createUser()];
    const [solvedMovie, abandonedMovie] = [await createMovie(), await createMovie()];
    const game = {
      backdropPath: '/b.jpg',
      focusX: 0.5,
      focusY: 0.5,
      createdById: admin.id,
      winnerUserId: winner.id,
    };
    await prisma.imdbLtaTriviaGame.createMany({
      data: [
        { ...game, number: 1, movieId: solvedMovie.id, status: 'SOLVED' },
        { ...game, number: 2, movieId: abandonedMovie.id, status: 'ABANDONED' },
      ],
    });

    const { trivia } = await getMemberProfile(winner.id);
    expect(trivia).toEqual([{ number: 1, movieTitle: solvedMovie.title }]);
  });

  it('shows LTA nominations only in RATING_CLOSED, and never ratings', async () => {
    const [me, other] = [await createUser(), await createUser()];
    const [first, second] = [await createMovie(), await createMovie()];
    const list = await prisma.imdbLtaNominationList.create({
      data: { userId: me.id },
    });
    await prisma.imdbLtaNomination.createMany({
      data: [
        { listId: list.id, userId: me.id, movieId: first.id },
        { listId: list.id, userId: me.id, movieId: second.id, source: 'BONUS' },
      ],
    });
    await prisma.imdbLtaRating.createMany({
      data: [
        { userId: me.id, movieId: first.id, score: 9 },
        { userId: other.id, movieId: first.id, score: 4 },
      ],
    });

    for (const phase of ['NOMINATION_OPEN', 'NOMINATION_CLOSED', 'RATING_OPEN'] as const) {
      await updateImdbLtaPhase(phase);
      expect((await getMemberProfile(me.id)).ltaNominations).toBeNull();
    }

    await updateImdbLtaPhase('RATING_CLOSED');
    const profile = await getMemberProfile(me.id);
    expect(profile.ltaNominations).toHaveLength(2);
    expect(profile.ltaNominations!.map((n) => Object.keys(n).sort())).toEqual([
      ['movieId', 'posterUrl', 'title'],
      ['movieId', 'posterUrl', 'title'],
    ]);
    // Nothing anywhere in the output looks like a score.
    expect(JSON.stringify(profile)).not.toMatch(/rating|average|"score":9|"score":4/i);
  });

  it('resolves slug, id redirect and banned members', async () => {
    const member = await createUser({ slug: 'ana' });
    const noSlug = await createUser();
    const banned = await createUser({ slug: 'baneado', banned: true });

    await expect(resolveMemberParam('ana')).resolves.toMatchObject({ kind: 'member' });
    await expect(resolveMemberParam(member.id)).resolves.toEqual({
      kind: 'redirect',
      slug: 'ana',
    });
    await expect(resolveMemberParam(noSlug.id)).resolves.toMatchObject({
      kind: 'member',
    });
    await expect(resolveMemberParam('baneado')).resolves.toEqual({ kind: 'notFound' });
    await expect(resolveMemberParam(banned.id)).resolves.toEqual({ kind: 'notFound' });
  });
});

// These names are taken out of any text before it leaves the app.
it('getMemberNames has every account, banned too, and every participant', async () => {
  await createUser({ name: 'Sin Lista', slug: 'sin-lista' });
  await createUser({ name: 'Con Ban', slug: null, banned: true });
  await prisma.mamParticipant.create({ data: { displayName: 'De Mam', slug: 'de-mam' } });
  await prisma.yearTopParticipant.create({ data: { displayName: 'Del Top', slug: 'del-top' } });

  const names = await getMemberNames();

  expect(names.filter(Boolean).sort()).toEqual(
    ['Sin Lista', 'sin-lista', 'Con Ban', 'De Mam', 'de-mam', 'Del Top', 'del-top'].sort()
  );
});
