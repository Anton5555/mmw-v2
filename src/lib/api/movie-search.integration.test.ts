import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import {
  createList,
  createMovie,
  createOscarEdition,
  createUser,
} from '../../../tests/integration/factories';
import { getMoviePrimaryHref, searchMovies } from './movie-search';

beforeEach(async () => {
  await resetDatabase();
});

describe('getMoviePrimaryHref', () => {
  it('getMoviePrimaryHref prefers MAM, then a published list, then year tops, then IMDB LTA', async () => {
    const user = await createUser();
    const list = await createList({ status: 'PUBLISHED' });
    const openList = await createList({ status: 'OPEN' });
    const participant = await prisma.mamParticipant.create({
      data: { displayName: 'P', slug: 'p' },
    });
    const ytParticipant = await prisma.yearTopParticipant.create({
      data: { displayName: 'P', slug: 'p' },
    });
    const ltaList = await prisma.imdbLtaNominationList.create({
      data: { userId: user.id },
    });

    // One movie that is in every home: MAM wins.
    const everywhere = await createMovie({ mamTotalPicks: 2 });
    await prisma.movieList.create({
      data: { movieId: everywhere.id, listId: list.id },
    });
    await prisma.yearTopPick.create({
      data: {
        participantId: ytParticipant.id,
        movieId: everywhere.id,
        year: 2025,
        pickType: 'TOP_10',
      },
    });
    await prisma.imdbLtaNomination.create({
      data: { listId: ltaList.id, userId: user.id, movieId: everywhere.id },
    });
    await prisma.mamPick.create({
      data: { participantId: participant.id, movieId: everywhere.id, score: 5 },
    });

    // Published list beats year tops and IMDB LTA.
    const inList = await createMovie();
    await prisma.movieList.create({
      data: { movieId: inList.id, listId: list.id },
    });
    await prisma.yearTopPick.create({
      data: {
        participantId: ytParticipant.id,
        movieId: inList.id,
        year: 2025,
        pickType: 'TOP_10',
      },
    });

    // Year tops beat IMDB LTA.
    const yearTop = await createMovie();
    await prisma.yearTopPick.create({
      data: {
        participantId: ytParticipant.id,
        movieId: yearTop.id,
        year: 2025,
        pickType: 'BEST_SEEN',
      },
    });
    await prisma.imdbLtaNomination.create({
      data: { listId: ltaList.id, userId: user.id, movieId: yearTop.id },
    });

    // Only IMDB LTA.
    const lta = await createMovie();
    await prisma.imdbLtaNomination.create({
      data: { listId: ltaList.id, userId: user.id, movieId: lta.id },
    });

    // Only in an OPEN list: does not count as "in a list".
    const inOpenList = await createMovie();
    await prisma.movieList.create({
      data: { movieId: inOpenList.id, listId: openList.id },
    });

    // Oscar-only movie.
    const edition = await createOscarEdition({ categories: 1, nomineesPerCategory: 1 });
    const oscarOnly = await createMovie();
    await prisma.oscarNominee.update({
      where: { id: edition.categories[0].nominees[0].id },
      data: { movieId: oscarOnly.id },
    });

    expect(await getMoviePrimaryHref(everywhere.id)).toBe(
      `/mam/movie/${everywhere.id}`
    );
    expect(await getMoviePrimaryHref(inList.id)).toBe(
      `/lists/movie/${inList.id}?listId=${list.id}`
    );
    expect(await getMoviePrimaryHref(yearTop.id)).toBe(
      `/year-tops/movie/${yearTop.id}`
    );
    expect(await getMoviePrimaryHref(lta.id)).toBe(`/imdb-lta/movie/${lta.id}`);
    expect(await getMoviePrimaryHref(inOpenList.id)).toBe(
      `/year-tops/movie/${inOpenList.id}`
    );
    expect(await getMoviePrimaryHref(oscarOnly.id)).toBe(
      `/year-tops/movie/${oscarOnly.id}`
    );
    expect(await getMoviePrimaryHref(999_999)).toBeNull();
  });
});

describe('searchMovies', () => {
  it('matches a substring of the title and of the original title', async () => {
    const a = await createMovie({ title: 'El abrazo de la serpiente', originalTitle: 'El abrazo de la serpiente' });
    const b = await createMovie({ title: 'Cold War', originalTitle: 'Zimna wojna', originalLanguage: 'pl' });
    await createMovie({ title: 'Otra', originalTitle: 'Otra' });

    expect((await searchMovies('abrazo')).map((r) => r.id)).toEqual([a.id]);
    expect((await searchMovies('wojna')).map((r) => r.id)).toEqual([b.id]);
  });

  it('tolerates a missing accent and one typo', async () => {
    const m = await createMovie({ title: 'La ciénaga', originalTitle: 'La ciénaga', originalLanguage: 'es' });
    await createMovie({ title: 'Heat', originalTitle: 'Heat' });

    expect((await searchMovies('cienaga')).map((r) => r.id)).toContain(m.id);
    expect((await searchMovies('la cienga')).map((r) => r.id)).toContain(m.id);
  });

  it('sorts prefix matches first', async () => {
    const inside = await createMovie({ title: 'The Last Heat', originalTitle: 'The Last Heat' });
    const prefix = await createMovie({ title: 'Heat', originalTitle: 'Heat' });

    const ids = (await searchMovies('heat')).map((r) => r.id);
    expect(ids.indexOf(prefix.id)).toBeLessThan(ids.indexOf(inside.id));
  });

  it('looks up an IMDb id exactly', async () => {
    const m = await createMovie({ imdbId: 'tt0113277', title: 'Heat' });
    await createMovie({ imdbId: 'tt0113278', title: 'Heat 2' });

    expect((await searchMovies('tt0113277')).map((r) => r.id)).toEqual([m.id]);
    expect(await searchMovies('tt9999999')).toEqual([]);
  });

  it('respects the limit', async () => {
    for (let i = 0; i < 5; i++) await createMovie({ title: `Saga ${i}`, originalTitle: `Saga ${i}` });
    expect(await searchMovies('saga', 3)).toHaveLength(3);
  });

  it('matches % literally', async () => {
    const m = await createMovie({ title: '100% Wolf', originalTitle: '100% Wolf' });
    await createMovie({ title: 'Other', originalTitle: 'Other' });

    expect((await searchMovies('100%')).map((r) => r.id)).toEqual([m.id]);
    expect(await searchMovies('%%')).toEqual([]);
  });

  it('reports mamRank and whether the movie is in a published list', async () => {
    const list = await createList({ status: 'PUBLISHED' });
    const open = await createList({ status: 'OPEN' });
    const ranked = await createMovie({ title: 'Ranked Film', originalTitle: 'Ranked Film', mamRank: 12 });
    const listed = await createMovie({ title: 'Listed Film', originalTitle: 'Listed Film' });
    const openOnly = await createMovie({ title: 'Open Film', originalTitle: 'Open Film' });
    await prisma.movieList.create({ data: { movieId: listed.id, listId: list.id } });
    await prisma.movieList.create({ data: { movieId: openOnly.id, listId: open.id } });

    const byId = new Map(
      (await searchMovies('film')).map((r) => [r.id, r] as const)
    );
    expect(byId.get(ranked.id)).toMatchObject({ mamRank: 12, inPublishedList: false });
    expect(byId.get(listed.id)).toMatchObject({ mamRank: null, inPublishedList: true });
    expect(byId.get(openOnly.id)).toMatchObject({ inPublishedList: false });
  });
});
