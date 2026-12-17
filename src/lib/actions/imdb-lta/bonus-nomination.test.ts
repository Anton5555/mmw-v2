import { revalidatePath } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import { TelegramSendError } from '@/lib/utils/telegram-error';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  bonus: {
    addBonusNomination: vi.fn(),
    closeBonusNominationWindow: vi.fn(),
    lookupBonusCandidate: vi.fn(),
    openBonusNominationWindow: vi.fn(),
    searchBonusCandidates: vi.fn(),
  },
  notify: {
    notifyBonusClosed: vi.fn(),
    notifyBonusOpened: vi.fn(),
  },
}));

vi.mock('@/lib/auth', () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('@/lib/api/imdb-lta-bonus', () => mocks.bonus);
vi.mock('@/lib/api/imdb-lta-notifications', () => mocks.notify);

import {
  addBonusNominationAction,
  closeBonusNominationWindowAction,
  lookupBonusCandidateAction,
  openBonusNominationWindowAction,
  searchBonusCandidatesAction,
} from './bonus-nomination';

const USER = { user: { id: 'u1', role: 'user' } };
const ADMIN = { user: { id: 'admin1', role: 'admin' } };
const openedAt = new Date('2026-12-01T15:00:00Z');
const endsAt = new Date('2026-12-04T15:00:00Z');
const closedAt = new Date('2026-12-04T20:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue(ADMIN);
  mocks.bonus.openBonusNominationWindow.mockResolvedValue({
    changed: true,
    window: { status: 'open', openedAt, endsAt, closedAt: null },
  });
  mocks.bonus.closeBonusNominationWindow.mockResolvedValue({
    changed: true,
    window: { status: 'closed', openedAt, endsAt, closedAt },
  });
  mocks.notify.notifyBonusOpened.mockResolvedValue(undefined);
  mocks.notify.notifyBonusClosed.mockResolvedValue(undefined);
});

describe('openBonusNominationWindowAction', () => {
  it('rejects unauthenticated callers', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(openBonusNominationWindowAction()).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.bonus.openBonusNominationWindow).not.toHaveBeenCalled();
  });

  it('rejects members who are not admins', async () => {
    mocks.getSession.mockResolvedValue(USER);
    await expect(openBonusNominationWindowAction()).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.bonus.openBonusNominationWindow).not.toHaveBeenCalled();
  });

  it('opens, revalidates, and announces', async () => {
    await expect(openBonusNominationWindowAction()).resolves.toEqual({
      ok: true,
      changed: true,
      endsAt: endsAt.toISOString(),
    });
    expect(mocks.notify.notifyBonusOpened).toHaveBeenCalledWith(openedAt, endsAt);
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/admin');
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/lote');
  });

  it('says the window is open when only Telegram failed', async () => {
    mocks.notify.notifyBonusOpened.mockRejectedValue(
      new TelegramSendError('chat not found')
    );
    const result = await openBonusNominationWindowAction();
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.error).toBe(
      'Nominación extra abierta, pero Telegram falló: chat not found. Volvé a tocar el botón para reintentar el anuncio.'
    );
  });

  it('a database error while announcing gets the fallback, not its message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.notify.notifyBonusOpened.mockRejectedValue(
      new Error('Invalid prisma.imdbLtaNotification.create() invocation')
    );
    await expect(openBonusNominationWindowAction()).resolves.toEqual({
      ok: false,
      error: 'No se pudo abrir la nominación extra',
    });
  });

  it('passes the one-shot refusal through', async () => {
    mocks.bonus.openBonusNominationWindow.mockRejectedValue(
      new AppError('La nominación extra ya se usó esta temporada')
    );
    await expect(openBonusNominationWindowAction()).resolves.toEqual({
      ok: false,
      error: 'La nominación extra ya se usó esta temporada',
    });
    expect(mocks.notify.notifyBonusOpened).not.toHaveBeenCalled();
  });
});

describe('closeBonusNominationWindowAction', () => {
  it('rejects members who are not admins', async () => {
    mocks.getSession.mockResolvedValue(USER);
    await expect(closeBonusNominationWindowAction()).resolves.toMatchObject({
      ok: false,
    });
    expect(mocks.bonus.closeBonusNominationWindow).not.toHaveBeenCalled();
  });

  it('closes and announces with the closedAt key', async () => {
    await expect(closeBonusNominationWindowAction()).resolves.toEqual({
      ok: true,
      changed: true,
    });
    expect(mocks.notify.notifyBonusClosed).toHaveBeenCalledWith(closedAt);
  });
});

describe('addBonusNominationAction', () => {
  it('rejects unauthenticated callers before doing any work', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(addBonusNominationAction(7)).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.bonus.addBonusNomination).not.toHaveBeenCalled();
  });

  it('adds for the session user', async () => {
    mocks.getSession.mockResolvedValue(USER);
    mocks.bonus.addBonusNomination.mockResolvedValue({
      movie: { id: 7, title: 'Stalker' },
    });
    await expect(addBonusNominationAction(7)).resolves.toEqual({
      ok: true,
      title: 'Stalker',
    });
    expect(mocks.bonus.addBonusNomination).toHaveBeenCalledWith('u1', 7);
    expect(revalidatePath).toHaveBeenCalledWith('/imdb-lta/rate');
  });

  it('returns the rule that blocked the add', async () => {
    mocks.getSession.mockResolvedValue(USER);
    mocks.bonus.addBonusNomination.mockRejectedValue(
      new AppError('Ya elegiste tu película extra')
    );
    await expect(addBonusNominationAction(7)).resolves.toEqual({
      ok: false,
      error: 'Ya elegiste tu película extra',
    });
  });
});

describe('search and lookup', () => {
  it('require a session', async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(searchBonusCandidatesAction('Heat')).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    await expect(lookupBonusCandidateAction('Heat')).resolves.toEqual({
      ok: false,
      error: 'No autorizado',
    });
    expect(mocks.bonus.searchBonusCandidates).not.toHaveBeenCalled();
    expect(mocks.bonus.lookupBonusCandidate).not.toHaveBeenCalled();
  });
});
