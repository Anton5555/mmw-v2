import type { YearTopPickType } from '@generated/prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createMovie, createMovies, createUser } from '../../../tests/integration/factories';
import { getMemberCommon } from './member-common';

beforeEach(async () => {
  await resetDatabase();
});

/** A member with a linked MAM participant and year-top participant. */
async function createMember() {
  const user = await createUser();
  const linked = { displayName: user.name, slug: user.id, userId: user.id };
  const mam = await prisma.mamParticipant.create({ data: linked });
  const top = await prisma.yearTopParticipant.create({ data: linked });

  return {
    id: user.id,
    mam: (movieId: number, data: { score?: number; isSpecialMention?: boolean } = {}) =>
      prisma.mamPick.create({ data: { participantId: mam.id, movieId, score: 1, ...data } }),
    top: (
      movieId: number,
      year: number,
      data: { pickType?: YearTopPickType; isTopPosition?: boolean; position?: number } = {}
    ) =>
      prisma.yearTopPick.create({
        data: { participantId: top.id, movieId, year, pickType: 'TOP_10', ...data },
      }),
  };
}

const ids = (movies: { movieId: number }[]) => movies.map((m) => m.movieId);

describe('getMemberCommon', () => {
  it('with no shared movies, still returns their picks as missing', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [mine, theirs] = await createMovies(2);
    await me.mam(mine.id);
    await them.mam(theirs.id);

    const result = await getMemberCommon(me.id, them.id);

    expect(result.shared).toEqual([]);
    expect(result.missing).toEqual([
      {
        movieId: theirs.id,
        title: theirs.title,
        posterUrl: theirs.posterUrl,
        href: `/mam/movie/${theirs.id}`,
        labels: ['MAM'],
      },
    ]);
  });

  it('matches across MAM and published years, with labels', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const both = await createMovie({ title: 'Ambas en MAM' });
    const year = await createMovie({ title: 'Mismo año' });
    const across = await createMovie({ title: 'Cruzada' });
    await prisma.yearTopSeason.create({ data: { year: 2026, status: 'PUBLISHED' } });
    await me.mam(both.id);
    await them.mam(both.id);
    await me.top(year.id, 2026);
    await them.top(year.id, 2026, { pickType: 'BEST_SEEN' });
    await me.mam(across.id);
    await them.top(across.id, 2023);
    await them.top(across.id, 2024);

    const { shared, missing } = await getMemberCommon(me.id, them.id);

    expect(shared.map((m) => [m.movieId, m.labels, m.href])).toEqual([
      [both.id, ['MAM'], `/mam/movie/${both.id}`],
      [year.id, ['Top del Año 2026'], `/year-tops/movie/${year.id}`],
      // No shared source: theirs.
      [across.id, ['Top del Año 2024', 'Top del Año 2023'], `/year-tops/movie/${across.id}`],
    ]);
    expect(missing).toEqual([]);
  });

  it('drops the viewer’s own favourites from "Te faltan", in either list', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [podium, runnerUp, other] = await createMovies(3);
    for (const movie of [podium, runnerUp, other]) await them.mam(movie.id);
    await prisma.memberFavorite.createMany({
      data: [
        { userId: me.id, movieId: podium.id, list: 'PODIUM', position: 1 },
        { userId: me.id, movieId: runnerUp.id, list: 'RUNNER_UP', position: 1 },
      ],
    });

    const { shared, missing } = await getMemberCommon(me.id, them.id);

    expect(ids(missing)).toEqual([other.id]);
    expect(shared).toEqual([]);
  });

  it('never shows unpublished years or drafts, for either member', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [openShared, closedTheirs, openMine, draft] = await createMovies(4);
    await prisma.yearTopSeason.createMany({
      data: [
        { year: 2027, status: 'OPEN' },
        { year: 2026, status: 'CLOSED' },
      ],
    });
    await me.top(openShared.id, 2027);
    await them.top(openShared.id, 2027);
    await them.top(closedTheirs.id, 2026);
    await me.top(openMine.id, 2027);
    await them.mam(openMine.id);
    await prisma.yearTopDraft.createMany({
      data: [
        { userId: me.id, year: 2027, movieId: draft.id },
        { userId: them.id, year: 2027, movieId: draft.id },
      ],
    });

    const result = await getMemberCommon(me.id, them.id);

    // `openMine` is not a match: the viewer's pick of an open year is private.
    expect(result).toEqual({ shared: [], missing: [] });
  });

  it('never shows special mentions or Peores', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [mention, worst] = await createMovies(2);
    await me.mam(mention.id);
    await them.mam(mention.id, { isSpecialMention: true, score: 0 });
    await me.top(worst.id, 2024);
    await them.top(worst.id, 2024, { pickType: 'WORST_3' });

    await expect(getMemberCommon(me.id, them.id)).resolves.toEqual({
      shared: [],
      missing: [],
    });
  });

  it('gives missing to a viewer with no picks and no linked participant', async () => {
    const viewer = await createUser();
    const them = await createMember();
    const movie = await createMovie();
    await them.mam(movie.id);

    const { shared, missing } = await getMemberCommon(viewer.id, them.id);

    expect(shared).toEqual([]);
    expect(ids(missing)).toEqual([movie.id]);
  });

  it('gives nothing for a member with no linked participant', async () => {
    const me = await createMember();
    const them = await createUser();
    await me.mam((await createMovie()).id);

    await expect(getMemberCommon(me.id, them.id)).resolves.toEqual({
      shared: [],
      missing: [],
    });
  });

  it("is not changed by the other member's seen marks or ratings", async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [shared, theirs, private1, private2] = await createMovies(4);
    await me.mam(shared.id);
    await them.mam(shared.id);
    await them.mam(theirs.id);
    const before = await getMemberCommon(me.id, them.id);

    await prisma.movieSeen.createMany({
      data: [shared, theirs, private1].map((m) => ({ userId: them.id, movieId: m.id })),
    });
    await prisma.imdbLtaRating.createMany({
      data: [theirs, private2].map((m) => ({ userId: them.id, movieId: m.id, score: 7 })),
    });

    await expect(getMemberCommon(me.id, them.id)).resolves.toEqual(before);
    expect(ids(before.missing)).toEqual([theirs.id]);
  });

  it("removes the viewer's seen and rated movies from missing, never from shared", async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [shared, seen, rated, left] = await createMovies(4);
    await me.mam(shared.id);
    for (const movie of [shared, seen, rated, left]) await them.mam(movie.id);
    await prisma.movieSeen.createMany({
      data: [shared, seen].map((m) => ({ userId: me.id, movieId: m.id })),
    });
    await prisma.imdbLtaRating.create({
      data: { userId: me.id, movieId: rated.id, score: 3 },
    });

    const result = await getMemberCommon(me.id, them.id);

    expect(ids(result.shared)).toEqual([shared.id]);
    expect(ids(result.missing)).toEqual([left.id]);
  });

  it('leaves out of missing what the viewer picked as Peores, mention or in an open year', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const [worst, mention, open] = await createMovies(3);
    await prisma.yearTopSeason.create({ data: { year: 2027, status: 'OPEN' } });
    await me.top(worst.id, 2024, { pickType: 'WORST_3' });
    await me.mam(mention.id, { isSpecialMention: true, score: 0 });
    await me.top(open.id, 2027);
    for (const movie of [worst, mention, open]) await them.mam(movie.id);

    await expect(getMemberCommon(me.id, them.id)).resolves.toEqual({
      shared: [],
      missing: [],
    });
  });

  it('returns at most 6 missing, strongest first', async () => {
    const viewer = await createUser();
    const them = await createMember();
    const yearOld = await createMovie({ title: 'B' });
    const yearNewSecond = await createMovie({ title: 'A' });
    const yearNewFirst = await createMovie({ title: 'C' });
    const mamLow = await createMovie({ mamRank: 40 });
    const mamHigh = await createMovie({ mamRank: 2 });
    const numberOneOld = await createMovie();
    const numberOneNew = await createMovie();
    const mamTop = await createMovie({ mamRank: 90 });
    await them.top(yearOld.id, 2023, { position: 2 });
    await them.top(yearNewSecond.id, 2025, { position: 3 });
    await them.top(yearNewFirst.id, 2025, { position: 2 });
    await them.mam(mamLow.id);
    await them.mam(mamHigh.id);
    await them.top(numberOneOld.id, 2022, { isTopPosition: true });
    await them.top(numberOneNew.id, 2024, { isTopPosition: true });
    // A movie takes its best place.
    await them.top(mamTop.id, 2022);
    await them.mam(mamTop.id, { score: 5 });

    const { missing } = await getMemberCommon(viewer.id, them.id);

    expect(ids(missing)).toEqual(
      [mamTop, numberOneNew, numberOneOld, mamHigh, mamLow, yearNewFirst].map((m) => m.id)
    );
  });

  it('breaks ties by title, in both rows', async () => {
    const [me, them] = [await createMember(), await createMember()];
    const sharedB = await createMovie({ title: 'B' });
    const sharedA = await createMovie({ title: 'A' });
    const missingB = await createMovie({ title: 'B2' });
    const missingA = await createMovie({ title: 'A2' });
    for (const movie of [sharedB, sharedA]) await me.top(movie.id, 2024);
    for (const movie of [sharedB, sharedA, missingB, missingA]) {
      await them.top(movie.id, 2024);
    }

    const { shared, missing } = await getMemberCommon(me.id, them.id);

    expect(ids(shared)).toEqual([sharedA.id, sharedB.id]);
    expect(ids(missing)).toEqual([missingA.id, missingB.id]);
  });

  it('gives nothing for your own id', async () => {
    const me = await createMember();
    await me.mam((await createMovie()).id);

    await expect(getMemberCommon(me.id, me.id)).resolves.toEqual({
      shared: [],
      missing: [],
    });
  });
});
