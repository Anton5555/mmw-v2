import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  updateTag: vi.fn(),
  findOrCreateMovieByImdbId: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  updateTag: mocks.updateTag,
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
vi.mock('@/lib/api/movies', () => ({
  findOrCreateMovieByImdbId: mocks.findOrCreateMovieByImdbId,
}));

import { prisma, resetDatabase } from '../../../../tests/integration/db';
import { createOscarEdition, createUser } from '../../../../tests/integration/factories';
import {
  activateOscarEditionAction,
  previewOscarEditionAction,
  saveOscarEditionAction,
  updateOscarCeremonyDateAction,
} from './edition-setup';

const json = JSON.stringify({
  oscars_year: 2027,
  categories: [
    {
      category: 'Best Picture',
      nominees: [
        { nominee: 'Film A', imdb_id: 'tt0000001' },
        { nominee: 'Film B', imdb_id: 'tt0000002' },
      ],
    },
    {
      category: 'Best Director',
      nominees: [
        { nominee: 'Dir X', imdb_person_id: 'nm0000001', imdb_title_id: 'tt0000001', film: 'Film A' },
      ],
    },
  ],
});

const signInAs = (id: string, role: string) =>
  mocks.getSession.mockResolvedValue({ user: { id, email: 'a@b.c', name: 'A', role } });

beforeEach(async () => {
  await resetDatabase();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.findOrCreateMovieByImdbId.mockImplementation(async (imdbId: string) => {
    if (imdbId === 'tt0000002') throw new Error('not found');
    const movie = await prisma.movie.upsert({
      where: { imdbId },
      update: {},
      create: {
        title: `Movie ${imdbId}`,
        originalTitle: `Movie ${imdbId}`,
        originalLanguage: 'en',
        releaseDate: new Date('2027-01-01'),
        letterboxdUrl: `https://letterboxd.com/film/${imdbId}/`,
        imdbId,
        posterUrl: 'https://example.com/p.jpg',
      },
    });
    return movie;
  });
});

describe('edition setup', () => {
  it('is admin-only', async () => {
    const user = await createUser();
    signInAs(user.id, 'user');
    const input = { year: 2027, ceremonyLocal: '', json };
    expect(await previewOscarEditionAction(input)).toMatchObject({ ok: false });
    expect(await saveOscarEditionAction(input)).toMatchObject({ ok: false });
    expect(await activateOscarEditionAction({ editionId: 1 })).toMatchObject({ ok: false });
    expect(await updateOscarCeremonyDateAction({ editionId: 1, ceremonyLocal: '' })).toMatchObject({
      ok: false,
    });
    expect(await prisma.oscarEdition.count()).toBe(0);

    mocks.getSession.mockResolvedValue(null);
    expect(await saveOscarEditionAction(input)).toMatchObject({ ok: false });
  });

  it('returns validation errors instead of throwing', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const result = await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json: 'nope' });
    expect(result).toMatchObject({ ok: false });
    expect(await prisma.oscarEdition.count()).toBe(0);
    expect(await previewOscarEditionAction({ year: 2027, ceremonyLocal: '', json: '{}' })).toMatchObject({
      ok: false,
    });
  });

  it('previews with matched and unmatched movies, writing no edition', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const result = await previewOscarEditionAction({ year: 2027, ceremonyLocal: '', json });
    if (!result.ok) throw new Error(result.error);
    expect(result.preview.mode).toBe('create');
    expect(result.preview.unmatchedCount).toBe(1);
    expect(result.preview.categories[0].nominees[0].movie?.title).toBe('Movie tt0000001');
    expect(result.preview.categories[0].nominees[1].movie).toBeNull();
    expect(await prisma.oscarEdition.count()).toBe(0);
  });

  it('creates an inactive edition with categories in JSON order and the ceremony in UTC', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const result = await saveOscarEditionAction({
      year: 2027,
      ceremonyLocal: '2027-03-15T22:00',
      json,
    });
    expect(result).toMatchObject({ ok: true });

    const edition = await prisma.oscarEdition.findUniqueOrThrow({
      where: { year: 2027 },
      include: {
        categories: { orderBy: { order: 'asc' }, include: { nominees: { orderBy: { id: 'asc' } } } },
      },
    });
    expect(edition.isActive).toBe(false);
    expect(edition.ceremonyDate?.toISOString()).toBe('2027-03-16T01:00:00.000Z');
    expect(edition.categories.map((c) => [c.order, c.slug, c.name])).toEqual([
      [1, 'best-picture', 'Best Picture'],
      [2, 'best-director', 'Best Director'],
    ]);
    const [a, b] = edition.categories[0].nominees;
    expect(a.movieId).not.toBeNull();
    expect(b.movieId).toBeNull();
    expect(edition.categories[1].nominees[0]).toMatchObject({
      imdbId: 'nm0000001',
      filmImdbId: 'tt0000001',
      filmTitle: 'Film A',
    });
    expect(mocks.updateTag).toHaveBeenCalledWith('oscars');
  });

  it('replaces categories while the edition has no ballots, and refuses once one exists', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json });

    const smaller = JSON.stringify({
      categories: [{ category: 'Best Actor', nominees: [{ nominee: 'Someone' }] }],
    });
    const replaced = await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json: smaller });
    expect(replaced).toMatchObject({ ok: true });
    const categories = await prisma.oscarCategory.findMany({ where: { edition: { year: 2027 } } });
    expect(categories.map((c) => c.slug)).toEqual(['best-actor']);

    const edition = await prisma.oscarEdition.findUniqueOrThrow({
      where: { year: 2027 },
      include: { categories: { include: { nominees: true } } },
    });
    const voter = await createUser();
    const ballot = await prisma.oscarBallot.create({ data: { userId: voter.id, editionId: edition.id } });
    await prisma.oscarPick.create({
      data: {
        ballotId: ballot.id,
        categoryId: edition.categories[0].id,
        nomineeId: edition.categories[0].nominees[0].id,
      },
    });

    const refused = await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json });
    expect(refused).toMatchObject({ ok: false });
    expect(
      await previewOscarEditionAction({ year: 2027, ceremonyLocal: '', json })
    ).toMatchObject({ ok: false });
    const after = await prisma.oscarCategory.findMany({ where: { editionId: edition.id } });
    expect(after.map((c) => c.slug)).toEqual(['best-actor']);
  });

  it('activates exactly one edition', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const old = await createOscarEdition({ year: 2026, isActive: true });
    await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json });
    const created = await prisma.oscarEdition.findUniqueOrThrow({ where: { year: 2027 } });

    const result = await activateOscarEditionAction({ editionId: created.id });
    expect(result).toMatchObject({ ok: true });
    const active = await prisma.oscarEdition.findMany({ where: { isActive: true } });
    expect(active.map((e) => e.id)).toEqual([created.id]);
    expect((await prisma.oscarEdition.findUniqueOrThrow({ where: { id: old.id } })).isActive).toBe(false);
    expect(mocks.updateTag).toHaveBeenCalledWith('oscars');
  });

  it('refuses to activate an edition without categories', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const empty = await prisma.oscarEdition.create({ data: { year: 2028, isActive: false } });
    expect(await activateOscarEditionAction({ editionId: empty.id })).toMatchObject({ ok: false });
  });

  it('edits the ceremony date in Argentina time, even with ballots', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const edition = await createOscarEdition({ year: 2027, isActive: false });
    const voter = await createUser();
    await prisma.oscarBallot.create({ data: { userId: voter.id, editionId: edition.id } });
    const result = await updateOscarCeremonyDateAction({
      editionId: edition.id,
      ceremonyLocal: '2027-03-15T22:00',
    });
    expect(result).toMatchObject({ ok: true });
    const stored = await prisma.oscarEdition.findUniqueOrThrow({ where: { id: edition.id } });
    expect(stored.ceremonyDate?.toISOString()).toBe('2027-03-16T01:00:00.000Z');
    expect(mocks.updateTag).toHaveBeenCalledWith('oscars');

    // Inactive edition: clearing is allowed.
    await updateOscarCeremonyDateAction({ editionId: edition.id, ceremonyLocal: '' });
    expect(
      (await prisma.oscarEdition.findUniqueOrThrow({ where: { id: edition.id } })).ceremonyDate
    ).toBeNull();
  });

  it('refuses to clear the ceremony date of an active edition with ballots', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    const date = new Date('2027-03-16T01:00:00.000Z');
    const edition = await createOscarEdition({ year: 2027, isActive: true, ceremonyDate: date });
    const voter = await createUser();
    await prisma.oscarBallot.create({ data: { userId: voter.id, editionId: edition.id } });

    const result = await updateOscarCeremonyDateAction({ editionId: edition.id, ceremonyLocal: '' });
    expect(result).toMatchObject({ ok: false });
    expect(
      (await prisma.oscarEdition.findUniqueOrThrow({ where: { id: edition.id } })).ceremonyDate
    ).toEqual(date);
  });

  it('keeps the existing ceremony date when replacing a year with an empty date field', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    await saveOscarEditionAction({ year: 2027, ceremonyLocal: '2027-03-15T22:00', json });
    const replaced = await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json });
    expect(replaced).toMatchObject({ ok: true });
    const stored = await prisma.oscarEdition.findUniqueOrThrow({ where: { year: 2027 } });
    expect(stored.ceremonyDate?.toISOString()).toBe('2027-03-16T01:00:00.000Z');
  });

  it('maps a duplicate year created after the preview to a clear error', async () => {
    const admin = await createUser();
    signInAs(admin.id, 'admin');
    // Another request inserted the same year between the check and the insert.
    const spy = vi
      .spyOn(prisma, '$transaction')
      .mockRejectedValueOnce(Object.assign(new Error('Unique constraint'), { code: 'P2002' }) as never);
    const result = await saveOscarEditionAction({ year: 2027, ceremonyLocal: '', json });
    spy.mockRestore();
    expect(result).toEqual({
      ok: false,
      error: 'La edición ya existe, volvé a generar la vista previa',
    });
  });
});
