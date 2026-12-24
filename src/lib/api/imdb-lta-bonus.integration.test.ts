import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import {
  createMovie,
  createMovies,
  createUser,
} from '../../../tests/integration/factories';
import { addNomination, updateImdbLtaPhase } from './imdb-lta';
import { loadMovieBatchStates, rotateBatch } from './imdb-lta-batches';
import {
  addBonusNomination,
  closeBonusNominationWindow,
  getBonusNominationStats,
  getBonusNominationWindow,
  getMyBonusNominationState,
  listBonusNominations,
  openBonusNominationWindow,
} from './imdb-lta-bonus';

const OPENED = new Date('2026-12-01T15:00:00Z');
const DURING = new Date('2026-12-02T15:00:00Z');
const DEADLINE = new Date('2026-12-31T23:59:59.999-03:00');
const AFTER_DEADLINE = new Date('2027-01-01T00:00:00-03:00');

/** Phase-1 rows straight into the DB, bypassing the API's phase checks. */
async function nominate(userId: string, movieIds: number[]) {
  const list = await prisma.imdbLtaNominationList.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
  await prisma.imdbLtaNomination.createMany({
    data: movieIds.map((movieId) => ({ listId: list.id, userId, movieId })),
  });
  return list;
}

beforeEach(async () => {
  await resetDatabase();
  await updateImdbLtaPhase('RATING_OPEN');
});

describe('bonus nomination window', () => {
  it('needs RATING_OPEN to open', async () => {
    await updateImdbLtaPhase('NOMINATION_CLOSED');
    await expect(openBonusNominationWindow(OPENED)).rejects.toThrow(
      'fase de puntajes'
    );
  });

  it('opens until the season end date, once per season', async () => {
    const { window, changed } = await openBonusNominationWindow(OPENED);
    expect(changed).toBe(true);
    expect(window.endsAt).toEqual(DEADLINE);
    expect((await getBonusNominationWindow(DURING)).endsAt).toEqual(DEADLINE);

    // Pressing Abrir again while open only allows a Telegram retry.
    await expect(openBonusNominationWindow(DURING)).resolves.toMatchObject({
      changed: false,
    });

    await closeBonusNominationWindow(DURING);
    await expect(openBonusNominationWindow(DURING)).rejects.toThrow(
      'ya se usó esta temporada'
    );
  });

  it('has the same deadline whichever day it is opened', async () => {
    const first = await openBonusNominationWindow(OPENED);
    await resetDatabase();
    await updateImdbLtaPhase('RATING_OPEN');
    const later = await openBonusNominationWindow(
      new Date('2026-12-30T15:00:00Z')
    );

    expect(first.window.endsAt).toEqual(DEADLINE);
    expect(later.window.endsAt).toEqual(DEADLINE);
  });

  it('refuses a first open after the season end date and writes nothing', async () => {
    await expect(openBonusNominationWindow(AFTER_DEADLINE)).rejects.toThrow(
      'La fecha límite de la nominación extra ya pasó'
    );
    await expect(
      getBonusNominationWindow(AFTER_DEADLINE)
    ).resolves.toEqual({
      status: 'inactive',
      openedAt: null,
      endsAt: null,
      closedAt: null,
    });
  });

  it('refuses a second open after the deadline passed, even unclosed', async () => {
    await openBonusNominationWindow(OPENED);
    await expect(openBonusNominationWindow(AFTER_DEADLINE)).rejects.toThrow(
      'ya se usó esta temporada'
    );
  });

  it('cannot close before it was opened', async () => {
    await expect(closeBonusNominationWindow(DURING)).rejects.toThrow(
      'todavía no se abrió'
    );
  });

  it('becomes expired after the deadline and can still be closed', async () => {
    await openBonusNominationWindow(OPENED);
    expect((await getBonusNominationWindow(AFTER_DEADLINE)).status).toBe(
      'expired'
    );

    const closed = await closeBonusNominationWindow(AFTER_DEADLINE);
    expect(closed).toMatchObject({ changed: true });
    expect(closed.window.status).toBe('closed');

    // A repeat close keeps the original closedAt (the Telegram key stays stable).
    const again = await closeBonusNominationWindow(
      new Date(AFTER_DEADLINE.getTime() + 60_000)
    );
    expect(again.changed).toBe(false);
    expect(again.window.closedAt).toEqual(AFTER_DEADLINE);
  });
});

describe('addBonusNomination', () => {
  it('adds one BONUS row to a phase-1 nominator and locks it', async () => {
    const user = await createUser();
    const [a, b, pick, second] = await createMovies(4);
    await nominate(user.id, [a.id, b.id]);
    await openBonusNominationWindow(OPENED);

    await expect(addBonusNomination(user.id, pick.id, DURING)).resolves.toMatchObject({
      movie: { id: pick.id },
    });
    await expect(addBonusNomination(user.id, second.id, DURING)).rejects.toThrow(
      'Ya elegiste tu película extra'
    );

    const row = await prisma.imdbLtaNomination.findUniqueOrThrow({
      where: { userId_movieId: { userId: user.id, movieId: pick.id } },
    });
    expect(row.source).toBe('BONUS');
    await expect(getMyBonusNominationState(user.id)).resolves.toMatchObject({
      eligible: true,
      bonusMovie: { id: pick.id },
    });
    await expect(getBonusNominationStats()).resolves.toEqual({
      eligibleCount: 1,
      usedCount: 1,
    });
  });

  it('rejects people who did not nominate in phase 1', async () => {
    const user = await createUser();
    const movie = await createMovie();
    await openBonusNominationWindow(OPENED);

    await expect(addBonusNomination(user.id, movie.id, DURING)).rejects.toThrow(
      'primera fase'
    );
    await expect(prisma.imdbLtaNominationList.count()).resolves.toBe(0);
  });

  it('rejects a movie someone already nominated', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const [aliceMovie, bobMovie] = await createMovies(2);
    await nominate(alice.id, [aliceMovie.id]);
    await nominate(bob.id, [bobMovie.id]);
    await openBonusNominationWindow(OPENED);

    await expect(
      addBonusNomination(bob.id, aliceMovie.id, DURING)
    ).rejects.toThrow('ya está nominada');
  });

  it('lets only one of two concurrent picks of the same movie win', async () => {
    const [alice, bob] = await Promise.all([createUser(), createUser()]);
    const [aliceMovie, bobMovie, contested] = await createMovies(3);
    await nominate(alice.id, [aliceMovie.id]);
    await nominate(bob.id, [bobMovie.id]);
    await openBonusNominationWindow(OPENED);

    const results = await Promise.allSettled([
      addBonusNomination(alice.id, contested.id, DURING),
      addBonusNomination(bob.id, contested.id, DURING),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await expect(
      prisma.imdbLtaNomination.count({ where: { movieId: contested.id } })
    ).resolves.toBe(1);
  });

  it('allows going past the phase-1 maximum of 50', async () => {
    const user = await createUser();
    const movies = await createMovies(51);
    await nominate(
      user.id,
      movies.slice(0, 50).map((m) => m.id)
    );
    await openBonusNominationWindow(OPENED);

    await addBonusNomination(user.id, movies[50]!.id, DURING);
    await expect(
      prisma.imdbLtaNomination.count({ where: { userId: user.id } })
    ).resolves.toBe(51);
  });

  it('is blocked before open, after the deadline, and after close', async () => {
    const user = await createUser();
    const [a, b] = await createMovies(2);
    await nominate(user.id, [a.id]);

    await expect(addBonusNomination(user.id, b.id, DURING)).rejects.toThrow(
      'no está abierta'
    );

    await openBonusNominationWindow(OPENED);
    await expect(
      addBonusNomination(user.id, b.id, AFTER_DEADLINE)
    ).rejects.toThrow('plazo de la nominación extra terminó');

    await closeBonusNominationWindow(DURING);
    await expect(addBonusNomination(user.id, b.id, DURING)).rejects.toThrow(
      'no está abierta'
    );
  });

  it('keeps phase-1 nomination edits closed during RATING_OPEN', async () => {
    const user = await createUser();
    const [a, b] = await createMovies(2);
    await nominate(user.id, [a.id]);
    await openBonusNominationWindow(OPENED);

    await expect(addNomination(user.id, b.id)).rejects.toThrow(
      'Las nominaciones están cerradas'
    );
  });

  it('puts the bonus movie in the never-batched pool for the next lote', async () => {
    const user = await createUser();
    const [a, pick] = await createMovies(2);
    await nominate(user.id, [a.id]);
    await openBonusNominationWindow(OPENED);
    await addBonusNomination(user.id, pick.id, DURING);

    const before = await loadMovieBatchStates([pick.id]);
    expect(before.get(pick.id)).toBe('locked');

    await rotateBatch();
    const batchMovies = await prisma.imdbLtaBatchMovie.findMany({
      select: { movieId: true },
    });
    expect(batchMovies.map((m) => m.movieId)).toContain(pick.id);
  });
});

describe('listBonusNominations', () => {
  it('returns only BONUS rows with movie and nominator, newest first', async () => {
    const alice = await createUser({ name: 'Alice' });
    const bob = await createUser({ name: 'Bob' });
    const [aliceMovie, bobMovie, alicePick, bobPick] = await createMovies(4);
    await nominate(alice.id, [aliceMovie.id]);
    await nominate(bob.id, [bobMovie.id]);
    await openBonusNominationWindow(OPENED);
    await addBonusNomination(alice.id, alicePick.id, DURING);
    await addBonusNomination(bob.id, bobPick.id, DURING);
    // Alice added first but gets the later date, so id order cannot pass for date order.
    await prisma.imdbLtaNomination.update({
      where: { userId_movieId: { userId: alice.id, movieId: alicePick.id } },
      data: { createdAt: DURING },
    });
    await prisma.imdbLtaNomination.update({
      where: { userId_movieId: { userId: bob.id, movieId: bobPick.id } },
      data: { createdAt: OPENED },
    });

    await expect(listBonusNominations()).resolves.toMatchObject([
      {
        nominatorName: 'Alice',
        createdAt: DURING,
        movie: { id: alicePick.id, title: alicePick.title },
      },
      {
        nominatorName: 'Bob',
        createdAt: OPENED,
        movie: { id: bobPick.id, title: bobPick.title },
      },
    ]);
  });

  it('is empty when nobody added a movie, even with phase-1 nominations', async () => {
    const user = await createUser();
    const movie = await createMovie();
    await nominate(user.id, [movie.id]);

    await expect(listBonusNominations()).resolves.toEqual([]);
  });
});
