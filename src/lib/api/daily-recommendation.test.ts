import { cacheTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  movie: { findMany: vi.fn() },
  mamPick: { findFirst: vi.fn() },
  list: { findMany: vi.fn() },
  user: { findUnique: vi.fn() },
  mamParticipant: { findMany: vi.fn() },
  dailyRecommendation: { create: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
}));

vi.mock('@/lib/db', () => ({ prisma: db }));

import { dateKeyToUTCDate, getDailyContentType, getDateSeed } from '@/lib/utils/daily-recommendation';
import { calculateAndSaveDailyRecommendation } from './calculate-daily-recommendation';
import { getDailyRecommendation } from './daily-recommendation';

type ContentType = 'movie' | 'list' | 'participant';

/** A date key (YYYY-MM-DD) whose deterministic seed selects the given content type. */
function dateFor(type: ContentType): string {
  for (let day = 1; day <= 10; day++) {
    const key = `2026-03-${String(day).padStart(2, '0')}`;
    if (getDailyContentType(getDateSeed(key)) === type) return key;
  }
  throw new Error(`no date found for ${type}`);
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('calculateAndSaveDailyRecommendation', () => {
  describe('movie day', () => {
    const date = dateFor('movie');
    const movies = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

    it('fails when there are no MAM top-100 movies', async () => {
      db.movie.findMany.mockResolvedValue([]);
      await expect(calculateAndSaveDailyRecommendation(date)).resolves.toEqual({
        success: false,
        error: 'No top 100 movies found',
      });
      expect(db.dailyRecommendation.create).not.toHaveBeenCalled();
    });

    it('picks deterministically by date seed and credits the top review author', async () => {
      db.movie.findMany.mockResolvedValue(movies);
      db.mamPick.findFirst.mockResolvedValue({
        participant: { displayName: 'Ana D.', user: { name: 'Ana', image: 'ana.png' } },
      });

      await expect(calculateAndSaveDailyRecommendation(date)).resolves.toEqual({
        success: true,
        type: 'movie',
        created: true,
      });

      const expected = movies[getDateSeed(date) % movies.length];
      expect(db.mamPick.findFirst.mock.calls[0][0].where).toMatchObject({
        movieId: expected.id,
        isSpecialMention: false,
      });
      const { data } = db.dailyRecommendation.create.mock.calls[0][0];
      expect(data.date).toEqual(dateKeyToUTCDate(date));
      expect(data).toMatchObject({
        type: 'movie',
        movieId: expected.id,
        curatorName: 'Ana',
        curatorImage: 'ana.png',
      });
    });

    it('falls back to the participant display name when they have no user account', async () => {
      db.movie.findMany.mockResolvedValue(movies);
      db.mamPick.findFirst.mockResolvedValue({ participant: { displayName: 'Ana D.', user: null } });

      await calculateAndSaveDailyRecommendation(date);

      expect(db.dailyRecommendation.create.mock.calls[0][0].data).toMatchObject({
        curatorName: 'Ana D.',
        curatorImage: null,
      });
    });

    it('leaves the curator empty when the movie has no review', async () => {
      db.movie.findMany.mockResolvedValue(movies);
      db.mamPick.findFirst.mockResolvedValue(null);

      await calculateAndSaveDailyRecommendation(date);

      expect(db.dailyRecommendation.create.mock.calls[0][0].data).toMatchObject({
        curatorName: undefined,
        curatorImage: null,
      });
    });
  });

  describe('list day', () => {
    const date = dateFor('list');
    const lists = [
      { id: 10, createdBy: 'u10' },
      { id: 11, createdBy: 'u11' },
      { id: 12, createdBy: 'u12' },
    ];

    it('fails when there are no lists', async () => {
      db.list.findMany.mockResolvedValue([]);
      await expect(calculateAndSaveDailyRecommendation(date)).resolves.toEqual({
        success: false,
        error: 'No lists found',
      });
    });

    it('only picks published lists, never open or closed ones', async () => {
      db.list.findMany.mockResolvedValue(lists);
      db.user.findUnique.mockResolvedValue({ name: 'Bruno', image: 'b.png' });

      await calculateAndSaveDailyRecommendation(date);

      expect(db.list.findMany.mock.calls[0][0].where).toEqual({
        status: 'PUBLISHED',
      });
    });

    it("credits the selected list's creator", async () => {
      db.list.findMany.mockResolvedValue(lists);
      db.user.findUnique.mockResolvedValue({ name: 'Bruno', image: 'b.png' });

      await expect(calculateAndSaveDailyRecommendation(date)).resolves.toMatchObject({
        success: true,
        type: 'list',
      });

      const expected = lists[getDateSeed(date) % lists.length];
      expect(db.user.findUnique.mock.calls[0][0].where).toEqual({ id: expected.createdBy });
      expect(db.dailyRecommendation.create.mock.calls[0][0].data).toMatchObject({
        type: 'list',
        listId: expected.id,
        curatorName: 'Bruno',
        curatorImage: 'b.png',
      });
    });

    it('credits "Comunidad" when the creator no longer exists', async () => {
      db.list.findMany.mockResolvedValue(lists);
      db.user.findUnique.mockResolvedValue(null);

      await calculateAndSaveDailyRecommendation(date);

      expect(db.dailyRecommendation.create.mock.calls[0][0].data).toMatchObject({
        curatorName: 'Comunidad',
        curatorImage: null,
      });
    });
  });

  describe('participant day', () => {
    const date = dateFor('participant');
    const participants = [
      { id: 1, displayName: 'P1', userId: 'u1' },
      { id: 2, displayName: 'P2', userId: null },
      { id: 3, displayName: 'P3', userId: 'u3' },
    ];

    it('fails when no participant has picks', async () => {
      db.mamParticipant.findMany.mockResolvedValue([]);
      await expect(calculateAndSaveDailyRecommendation(date)).resolves.toEqual({
        success: false,
        error: 'No participants with picks found',
      });
    });

    it('uses the participant name and their linked user image', async () => {
      // Force the linked-user branch regardless of which index the seed selects.
      const linked = { id: 1, displayName: 'P1', userId: 'u1' };
      db.mamParticipant.findMany.mockResolvedValue([linked]);
      db.user.findUnique.mockResolvedValue({ image: 'p1.png' });

      await calculateAndSaveDailyRecommendation(date);

      expect(db.dailyRecommendation.create.mock.calls[0][0].data).toMatchObject({
        type: 'participant',
        participantId: 1,
        curatorName: 'P1',
        curatorImage: 'p1.png',
      });
    });

    it('has no image for participants without a user account', async () => {
      db.mamParticipant.findMany.mockResolvedValue([participants[1]]);

      await calculateAndSaveDailyRecommendation(date);

      expect(db.user.findUnique).not.toHaveBeenCalled();
      expect(db.dailyRecommendation.create.mock.calls[0][0].data).toMatchObject({
        participantId: 2,
        curatorImage: null,
      });
    });
  });

  it('reports database failures instead of throwing', async () => {
    db.movie.findMany.mockRejectedValue(new Error('db down'));
    await expect(calculateAndSaveDailyRecommendation(dateFor('movie'))).resolves.toEqual({
      success: false,
      error: 'db down',
    });
  });

  it('does not overwrite an existing day: no create, no update', async () => {
    const date = dateFor('list');
    db.dailyRecommendation.findUnique.mockResolvedValue({ type: 'list' });

    await expect(calculateAndSaveDailyRecommendation(date)).resolves.toEqual({
      success: true,
      type: 'list',
      created: false,
    });

    expect(db.dailyRecommendation.findUnique.mock.calls[0][0].where).toEqual({
      date: dateKeyToUTCDate(date),
    });
    expect(db.dailyRecommendation.create).not.toHaveBeenCalled();
    expect(db.list.findMany).not.toHaveBeenCalled();
  });

  it('treats a unique violation from a concurrent run as already existing', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue(null);
    db.list.findMany.mockResolvedValue([{ id: 1, createdBy: 'u' }]);
    db.user.findUnique.mockResolvedValue(null);
    db.dailyRecommendation.create.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    );

    await expect(calculateAndSaveDailyRecommendation(dateFor('list'))).resolves.toEqual({
      success: true,
      type: 'list',
      created: false,
    });
    expect(db.dailyRecommendation.create).toHaveBeenCalledOnce();
  });
});

describe('getDailyRecommendation', () => {
  const KEY = '2026-03-05';

  it('is cached under the daily-recommendation tag', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue(null);
    db.dailyRecommendation.findFirst.mockResolvedValue(null);
    await getDailyRecommendation(KEY);
    expect(cacheTag).toHaveBeenCalledWith('daily-recommendation');
  });

  it('looks up the row for the given Argentina date key', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue(null);
    db.dailyRecommendation.findFirst.mockResolvedValue(null);
    await expect(getDailyRecommendation(KEY)).resolves.toBeNull();
    expect(db.dailyRecommendation.findUnique.mock.calls[0][0].where).toEqual({
      date: new Date('2026-03-05T00:00:00Z'),
    });
  });

  it('falls back to the latest earlier row when today has none', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue(null);
    db.dailyRecommendation.findFirst.mockResolvedValue({
      type: 'movie',
      movie: { id: 9 },
      curatorName: null,
    });
    await expect(getDailyRecommendation(KEY)).resolves.toMatchObject({
      type: 'movie',
      movie: { id: 9 },
    });
    const args = db.dailyRecommendation.findFirst.mock.calls[0][0];
    expect(args.where).toEqual({ date: { lt: new Date('2026-03-05T00:00:00Z') } });
    expect(args.orderBy).toEqual({ date: 'desc' });
  });

  it('returns null when the table is empty', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue(null);
    db.dailyRecommendation.findFirst.mockResolvedValue(null);
    await expect(getDailyRecommendation(KEY)).resolves.toBeNull();
  });

  it('returns a movie recommendation with the stored curator', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue({
      type: 'movie',
      movie: { id: 1 },
      curatorName: 'Ana',
      curatorImage: 'ana.png',
    });
    await expect(getDailyRecommendation(KEY)).resolves.toEqual({
      type: 'movie',
      movie: { id: 1 },
      curator: { name: 'Ana', image: 'ana.png' },
    });
  });

  it('omits the curator when none was stored', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue({ type: 'movie', movie: { id: 1 }, curatorName: null });
    const result = await getDailyRecommendation(KEY);
    expect(result).toMatchObject({ type: 'movie', curator: undefined });
  });

  it.each([
    ['movie', { type: 'movie', movie: null }],
    ['list', { type: 'list', list: null }],
    ['participant', { type: 'participant', participant: null }],
    ['unknown', { type: 'weekly-special' }],
  ])('returns null when a %s recommendation has nothing to show', async (_label, row) => {
    db.dailyRecommendation.findUnique.mockResolvedValue(row);
    await expect(getDailyRecommendation(KEY)).resolves.toBeNull();
  });

  it('for lists, prefers the stored curator over the creator lookup', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue({
      type: 'list',
      list: { id: 5, createdBy: 'u5' },
      curatorName: 'Stored',
      curatorImage: null,
    });
    db.user.findUnique.mockResolvedValue({ name: 'Creator', image: 'c.png' });
    const result = await getDailyRecommendation(KEY);
    expect(result).toMatchObject({ curator: { name: 'Stored', image: undefined } });
  });

  it('for lists without a stored curator, falls back to the creator, then "Comunidad"', async () => {
    const row = { type: 'list', list: { id: 5, createdBy: 'u5' }, curatorName: null };
    db.dailyRecommendation.findUnique.mockResolvedValue(row);

    db.user.findUnique.mockResolvedValueOnce({ name: 'Creator', image: 'c.png' });
    await expect(getDailyRecommendation(KEY)).resolves.toMatchObject({
      curator: { name: 'Creator', image: 'c.png' },
    });

    db.user.findUnique.mockResolvedValueOnce(null);
    await expect(getDailyRecommendation(KEY)).resolves.toMatchObject({
      curator: { name: 'Comunidad', image: undefined },
    });
  });

  it('for participants without a stored curator, falls back to their display name and user image', async () => {
    db.dailyRecommendation.findUnique.mockResolvedValue({
      type: 'participant',
      curatorName: null,
      participant: { displayName: 'P1', user: { name: 'U', image: 'u.png' } },
    });
    await expect(getDailyRecommendation(KEY)).resolves.toMatchObject({
      type: 'participant',
      curator: { name: 'P1', image: 'u.png' },
    });
  });
});
