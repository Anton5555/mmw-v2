import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  oscarEdition: { findMany: vi.fn(), findUnique: vi.fn() },
  oscarCategory: { findMany: vi.fn() },
  oscarBallot: { findMany: vi.fn() },
  oscarPick: { findMany: vi.fn() },
}));

vi.mock('@/lib/db', () => ({ prisma: db }));

import {
  getArchivedEditions,
  getClosedEditionArchive,
  hasArchiveLink,
  isEditionClosed,
} from './oscars-archive';

const NOW = new Date('2026-06-01T12:00:00Z');
const PAST = new Date('2026-03-15T01:00:00Z');
const FUTURE = new Date('2027-03-15T01:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isEditionClosed', () => {
  it('an edition is closed once its ceremony has passed, or it is inactive with no ceremony date', () => {
    // future date + active = open
    expect(isEditionClosed({ ceremonyDate: FUTURE, isActive: true }, NOW)).toBe(false);
    // past date = closed, even while still flagged active
    expect(isEditionClosed({ ceremonyDate: PAST, isActive: true }, NOW)).toBe(true);
    expect(isEditionClosed({ ceremonyDate: PAST, isActive: false }, NOW)).toBe(true);
    // inactive without a date = closed
    expect(isEditionClosed({ ceremonyDate: null, isActive: false }, NOW)).toBe(true);
    // active without a date = open
    expect(isEditionClosed({ ceremonyDate: null, isActive: true }, NOW)).toBe(false);
  });

  it('inactive with a future date is open (draft or paused edition)', () => {
    expect(isEditionClosed({ ceremonyDate: FUTURE, isActive: false }, NOW)).toBe(false);
  });

  it('treats the exact ceremony instant as closed', () => {
    expect(isEditionClosed({ ceremonyDate: NOW, isActive: true }, NOW)).toBe(true);
  });
});

describe('getClosedEditionArchive', () => {
  const ballot = (id: string, score: number | null, submittedAt: string) => ({
    score,
    submittedAt: new Date(submittedAt),
    user: { id, name: `User ${id}`, image: null },
  });

  it('per-member ballots are not shown for an edition that is still open', async () => {
    db.oscarEdition.findUnique.mockResolvedValue({
      id: 1,
      year: 2027,
      ceremonyDate: FUTURE,
      isActive: true,
    });

    await expect(getClosedEditionArchive(2027, NOW)).resolves.toBeNull();

    // Nothing about ballots or picks was even read.
    expect(db.oscarBallot.findMany).not.toHaveBeenCalled();
    expect(db.oscarPick.findMany).not.toHaveBeenCalled();
    expect(db.oscarCategory.findMany).not.toHaveBeenCalled();
  });

  it('returns null for an edition that does not exist', async () => {
    db.oscarEdition.findUnique.mockResolvedValue(null);
    await expect(getClosedEditionArchive(1999, NOW)).resolves.toBeNull();
  });

  it('archive leaderboard ties share a rank', async () => {
    db.oscarEdition.findUnique.mockResolvedValue({
      id: 1,
      year: 2026,
      ceremonyDate: PAST,
      isActive: false,
    });
    db.oscarCategory.findMany.mockResolvedValue([]);
    db.oscarPick.findMany.mockResolvedValue([]);
    db.oscarBallot.findMany.mockResolvedValue([
      ballot('a', 5, '2026-03-01'),
      ballot('b', 5, '2026-03-02'),
      ballot('c', 3, '2026-03-03'),
    ]);

    const archive = await getClosedEditionArchive(2026, NOW);

    expect(archive?.leaderboard.map((e) => [e.userId, e.rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 3],
    ]);
  });
});

describe('getArchivedEditions', () => {
  it('lists only closed editions, newest first', async () => {
    const edition = (year: number, isActive: boolean, ceremonyDate: Date | null) => ({
      id: year,
      year,
      isActive,
      ceremonyDate,
      categories: [],
      ballots: [{ score: 1, user: { name: 'Ana' } }],
    });
    db.oscarEdition.findMany.mockResolvedValue([
      edition(2027, true, FUTURE),
      edition(2026, true, PAST),
      edition(2025, false, null),
    ]);

    const editions = await getArchivedEditions(NOW);

    expect(editions.map((e) => e.year)).toEqual([2026, 2025]);
  });

  it('skips editions with no ballots', async () => {
    db.oscarEdition.findMany.mockResolvedValue([
      { id: 1, year: 2024, isActive: false, ceremonyDate: null, categories: [], ballots: [] },
      {
        id: 2,
        year: 2023,
        isActive: false,
        ceremonyDate: null,
        categories: [],
        ballots: [{ score: null, user: { name: 'Ana' } }],
      },
    ]);

    const editions = await getArchivedEditions(NOW);

    expect(editions.map((e) => e.year)).toEqual([2023]);
  });
});

describe('hasArchiveLink', () => {
  const edition = (id: number, isActive: boolean, ceremonyDate: Date | null) => ({
    id,
    year: 2000 + id,
    isActive,
    ceremonyDate,
    categories: [],
    ballots: [{ score: null, user: { name: 'Ana' } }],
  });

  it('offers the link when a closed edition other than the active one exists', async () => {
    db.oscarEdition.findMany.mockResolvedValue([edition(2, true, FUTURE), edition(1, false, null)]);
    await expect(hasArchiveLink(2, NOW)).resolves.toBe(true);
  });

  it('hides it when the only closed edition is the active one', async () => {
    db.oscarEdition.findMany.mockResolvedValue([edition(2, true, PAST)]);
    await expect(hasArchiveLink(2, NOW)).resolves.toBe(false);
  });

  it('offers it with no active edition as soon as any edition is closed', async () => {
    db.oscarEdition.findMany.mockResolvedValue([edition(1, false, null)]);
    await expect(hasArchiveLink(null, NOW)).resolves.toBe(true);
  });
});
