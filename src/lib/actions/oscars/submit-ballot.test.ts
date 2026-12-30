import { revalidatePath, updateTag } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = {
    oscarBallot: { create: vi.fn() },
    oscarPick: { create: vi.fn() },
  };
  return {
    getSession: vi.fn(),
    sendBallotEmail: vi.fn(),
    tx,
    prisma: {
      oscarEdition: { findUnique: vi.fn() },
      oscarCategory: { findMany: vi.fn() },
      oscarNominee: { findFirst: vi.fn() },
      oscarBallot: { findUnique: vi.fn() },
      $transaction: vi.fn(),
    },
  };
});

vi.mock('@/lib/auth', () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/utils/emails', () => ({ sendBallotEmail: mocks.sendBallotEmail }));

import { submitBallotAction } from './submit-ballot';

const NOW = new Date('2026-03-01T12:00:00Z');
const SESSION = { user: { id: 'u1', email: 'ana@example.com', name: 'Ana' } };
const input = { editionId: 7, selections: { '1': 11, '2': 21 } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, 'error').mockImplementation(() => {});

  mocks.getSession.mockResolvedValue(SESSION);
  mocks.prisma.oscarEdition.findUnique.mockResolvedValue({
    isActive: true,
    ceremonyDate: null,
    year: 2026,
  });
  mocks.prisma.oscarCategory.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);
  mocks.prisma.oscarNominee.findFirst.mockResolvedValue({ id: 1 });
  mocks.prisma.$transaction.mockImplementation(async (cb: (tx: typeof mocks.tx) => unknown) => cb(mocks.tx));
  mocks.tx.oscarBallot.create.mockResolvedValue({ id: 'ballot-1' });
  mocks.tx.oscarPick.create.mockImplementation(async ({ data }) => data);
  mocks.prisma.oscarBallot.findUnique.mockResolvedValue({
    picks: [
      {
        category: { name: 'Best Picture' },
        nominee: { name: 'Anora', filmTitle: null },
      },
    ],
  });
  mocks.sendBallotEmail.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('submitBallotAction — guards', () => {
  it('requires a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(submitBallotAction(input)).resolves.toEqual({ ok: false, error: 'No autorizado' });
  });

  it('validates the payload shape', async () => {
    await expect(submitBallotAction({ editionId: -1, selections: {} })).resolves.toMatchObject({ ok: false });
    await expect(
      submitBallotAction({ editionId: 7, selections: { '1': 0 } })
    ).resolves.toMatchObject({ ok: false });
    expect(mocks.prisma.oscarEdition.findUnique).not.toHaveBeenCalled();
  });

  it('404s for an unknown edition', async () => {
    mocks.prisma.oscarEdition.findUnique.mockResolvedValue(null);
    await expect(submitBallotAction(input)).resolves.toEqual({ ok: false, error: 'Edición no encontrada' });
  });
});

describe('submitBallotAction — empty edition', () => {
  it('refuses an edition with no categories, returning the error', async () => {
    mocks.prisma.oscarCategory.findMany.mockResolvedValue([]);
    const result = await submitBallotAction({ editionId: 7, selections: {} });
    expect(result).toEqual({ ok: false, error: 'Todavía no están las nominaciones' });
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('submitBallotAction — ceremony cutoff (3h before)', () => {
  const ceremonyIn = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

  it('blocks exactly at the cutoff', async () => {
    mocks.prisma.oscarEdition.findUnique.mockResolvedValue({
      isActive: true,
      ceremonyDate: ceremonyIn(3),
      year: 2026,
    });
    await expect(submitBallotAction(input)).resolves.toMatchObject({
      ok: false,
      error: expect.stringMatching(
        /bloqueado.*Ceremonia: 1 de marzo de 2026 a las 12:00 \(hora de Argentina\)$/,
      ),
    });
  });

  it('allows submissions before the cutoff', async () => {
    mocks.prisma.oscarEdition.findUnique.mockResolvedValue({
      isActive: true,
      ceremonyDate: ceremonyIn(3.1),
      year: 2026,
    });
    await expect(submitBallotAction(input)).resolves.toMatchObject({ ok: true });
  });
});

describe('submitBallotAction — selection validation', () => {
  it('rejects selections for categories outside the edition', async () => {
    await expect(
      submitBallotAction({ editionId: 7, selections: { '1': 11, '99': 5 } })
    ).resolves.toEqual({ ok: false, error: 'Falta la selección para la categoría 2' });
  });
});

describe('submitBallotAction — saving', () => {
  it('creates the ballot and one pick per category, then revalidates', async () => {
    const result = await submitBallotAction(input);

    expect(result).toEqual({ ok: true, ballotId: 'ballot-1' });
    expect(mocks.tx.oscarBallot.create).toHaveBeenCalledWith({ data: { userId: 'u1', editionId: 7 } });
    expect(mocks.tx.oscarPick.create).toHaveBeenCalledTimes(2);
    expect(mocks.tx.oscarPick.create).toHaveBeenCalledWith({
      data: { ballotId: 'ballot-1', categoryId: 1, nomineeId: 11 },
    });
    expect(mocks.tx.oscarPick.create).toHaveBeenCalledWith({
      data: { ballotId: 'ballot-1', categoryId: 2, nomineeId: 21 },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/oscars');
    expect(revalidatePath).toHaveBeenCalledWith('/oscars/results');
    expect(updateTag).toHaveBeenCalledWith('oscars');
  });

  it('emails the picks to the user', async () => {
    await submitBallotAction(input);
    expect(mocks.sendBallotEmail).toHaveBeenCalledWith({
      to: 'ana@example.com',
      userName: 'Ana',
      editionYear: 2026,
      picks: [{ category: { name: 'Best Picture' }, nominee: { name: 'Anora', filmTitle: null } }],
    });
  });

  it('skips the email when the user has none', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'u1', email: '', name: 'Ana' } });
    await expect(submitBallotAction(input)).resolves.toMatchObject({ ok: true });
    expect(mocks.sendBallotEmail).not.toHaveBeenCalled();
  });

  it('still succeeds when the confirmation email fails', async () => {
    mocks.sendBallotEmail.mockRejectedValue(new Error('resend down'));
    await expect(submitBallotAction(input)).resolves.toEqual({ ok: true, ballotId: 'ballot-1' });
  });
});
