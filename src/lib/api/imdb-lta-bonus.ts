import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  ImdbLtaNominationSource,
  ImdbLtaPhase,
} from '@generated/prisma/client';
import {
  findMovieByImdbId,
  searchInternalMoviesByName,
  type MovieCardData,
} from '@/lib/api/movies';
import { getImdbLtaConfig, lookupMovie } from '@/lib/api/imdb-lta';
import {
  bonusCloseNotificationKey,
  bonusOpenNotificationKey,
} from '@/lib/api/imdb-lta-notifications';
import {
  IMDB_ID_REGEX,
  IMDB_LTA_BONUS_ENDS_AT,
} from '@/lib/validations/imdb-lta';

const CONFIG_ID = 1;

/**
 * Serializes bonus adds. Phase-1 lets many users nominate the same movie, so
 * "nobody has nominated this yet" cannot be a unique constraint. Holding one
 * transaction-scoped advisory lock makes the eligibility checks and the insert
 * atomic for both rules: one BONUS per user, one nominator per bonus movie.
 */
const BONUS_ADD_LOCK_KEY = 7_311_001;

export type BonusWindowStatus = 'inactive' | 'open' | 'expired' | 'closed';

export type BonusWindowFields = {
  bonusNominationOpenedAt: Date | null;
  bonusNominationEndsAt: Date | null;
  bonusNominationClosedAt: Date | null;
};

export type BonusWindow = {
  status: BonusWindowStatus;
  openedAt: Date | null;
  endsAt: Date | null;
  closedAt: Date | null;
};

export type MyBonusNominationState = {
  /** Nominated at least one movie in phase 1. */
  eligible: boolean;
  /** The locked bonus pick, if the user already made it. */
  bonusMovie: MovieCardData | null;
};

export type BonusCandidate = MovieCardData & { alreadyNominated: boolean };

export type BonusCandidateLookup =
  | { status: 'found'; movie: BonusCandidate }
  | { status: 'multiple'; movies: BonusCandidate[] }
  | { status: 'need_imdb_id'; message: string }
  | { status: 'not_found'; message: string };

const movieCardSelect = {
  id: true,
  title: true,
  originalTitle: true,
  originalLanguage: true,
  releaseDate: true,
  posterUrl: true,
  imdbId: true,
  tmdbId: true,
} as const;

/** Status is derived from the timestamps; `now === endsAt` still counts as open. */
export function deriveBonusWindowStatus(
  config: BonusWindowFields,
  now: Date = new Date()
): BonusWindowStatus {
  if (!config.bonusNominationOpenedAt) return 'inactive';
  if (config.bonusNominationClosedAt) return 'closed';
  if (
    config.bonusNominationEndsAt &&
    now.getTime() > config.bonusNominationEndsAt.getTime()
  ) {
    return 'expired';
  }
  return 'open';
}

function toWindow(config: BonusWindowFields, now: Date): BonusWindow {
  return {
    status: deriveBonusWindowStatus(config, now),
    openedAt: config.bonusNominationOpenedAt,
    endsAt: config.bonusNominationEndsAt,
    closedAt: config.bonusNominationClosedAt,
  };
}

export async function getBonusNominationWindow(
  now: Date = new Date()
): Promise<BonusWindow> {
  const config = await getImdbLtaConfig();
  return toWindow(config, now);
}

export async function getMyBonusNominationState(
  userId: string
): Promise<MyBonusNominationState> {
  const [phase1Count, bonus] = await Promise.all([
    prisma.imdbLtaNomination.count({
      where: { userId, source: ImdbLtaNominationSource.PHASE1 },
    }),
    prisma.imdbLtaNomination.findFirst({
      where: { userId, source: ImdbLtaNominationSource.BONUS },
      select: { movie: { select: movieCardSelect } },
    }),
  ]);

  return {
    eligible: phase1Count > 0,
    bonusMovie: bonus?.movie ?? null,
  };
}

/** Admin panel numbers: how many phase-1 nominators exist and how many already used the bonus. */
export async function getBonusNominationStats(): Promise<{
  eligibleCount: number;
  usedCount: number;
}> {
  const [eligible, used] = await Promise.all([
    prisma.imdbLtaNomination.groupBy({
      by: ['userId'],
      where: { source: ImdbLtaNominationSource.PHASE1 },
    }),
    prisma.imdbLtaNomination.count({
      where: { source: ImdbLtaNominationSource.BONUS },
    }),
  ]);
  return { eligibleCount: eligible.length, usedCount: used };
}

export type BonusNominationPick = {
  id: number;
  movie: MovieCardData;
  nominatorName: string;
  createdAt: Date;
};

/** Admin only: every extra pick with who made it, newest first. */
export async function listBonusNominations(): Promise<BonusNominationPick[]> {
  const rows = await prisma.imdbLtaNomination.findMany({
    where: { source: ImdbLtaNominationSource.BONUS },
    select: {
      id: true,
      createdAt: true,
      user: { select: { name: true } },
      movie: { select: movieCardSelect },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

  return rows.map((row) => ({
    id: row.id,
    movie: row.movie,
    nominatorName: row.user.name,
    createdAt: row.createdAt,
  }));
}

/** Whether the open/close posts went out, so the admin panel can offer a retry. */
export async function getBonusAnnounceState(window: BonusWindow): Promise<{
  openAnnounced: boolean;
  closeAnnounced: boolean;
}> {
  const keys = [
    window.openedAt ? bonusOpenNotificationKey(window.openedAt) : null,
    window.closedAt ? bonusCloseNotificationKey(window.closedAt) : null,
  ].filter((key): key is string => key !== null);

  const rows =
    keys.length > 0
      ? await prisma.imdbLtaNotification.findMany({
          where: { key: { in: keys } },
          select: { key: true },
        })
      : [];
  const sent = new Set(rows.map((row) => row.key));

  return {
    openAnnounced: window.openedAt
      ? sent.has(bonusOpenNotificationKey(window.openedAt))
      : false,
    closeAnnounced: window.closedAt
      ? sent.has(bonusCloseNotificationKey(window.closedAt))
      : false,
  };
}

export type BonusWindowChange = {
  window: BonusWindow;
  /** False when the DB already had this change and only the Telegram announce is retried. */
  changed: boolean;
};

/**
 * Opens the one-shot window until `IMDB_LTA_BONUS_ENDS_AT`; a first open after
 * that date is refused. A second open is refused, except that pressing
 * Abrir again while the window is still open returns it unchanged so the caller
 * can retry a failed Telegram announce.
 */
export async function openBonusNominationWindow(
  now: Date = new Date()
): Promise<BonusWindowChange> {
  const config = await getImdbLtaConfig();

  if (config.phase !== ImdbLtaPhase.RATING_OPEN) {
    throw new AppError(
      'La nominación extra solo se puede abrir con la fase de puntajes abierta'
    );
  }

  const endsAt = IMDB_LTA_BONUS_ENDS_AT;

  if (!config.bonusNominationOpenedAt && now.getTime() > endsAt.getTime()) {
    throw new AppError('La fecha límite de la nominación extra ya pasó');
  }

  // Atomic one-shot: only the request that sees openedAt still null wins.
  const { count } = await prisma.imdbLtaConfig.updateMany({
    where: { id: CONFIG_ID, bonusNominationOpenedAt: null },
    data: {
      bonusNominationOpenedAt: now,
      bonusNominationEndsAt: endsAt,
      bonusNominationClosedAt: null,
    },
  });

  if (count === 1) {
    return {
      window: {
        status: 'open',
        openedAt: now,
        endsAt,
        closedAt: null,
      },
      changed: true,
    };
  }

  const current = await getImdbLtaConfig();
  const window = toWindow(current, now);
  if (window.status === 'open') {
    return { window, changed: false };
  }

  throw new AppError('La nominación extra ya se usó esta temporada');
}

/**
 * Closes the window (from open or expired). Pressing Cerrar again on a closed
 * window returns it unchanged so the caller can retry a failed announce.
 */
export async function closeBonusNominationWindow(
  now: Date = new Date()
): Promise<BonusWindowChange> {
  const { count } = await prisma.imdbLtaConfig.updateMany({
    where: {
      id: CONFIG_ID,
      bonusNominationOpenedAt: { not: null },
      bonusNominationClosedAt: null,
    },
    data: { bonusNominationClosedAt: now },
  });

  const current = await getImdbLtaConfig();
  const window = toWindow(current, now);

  if (count === 1) {
    return { window, changed: true };
  }

  if (window.status === 'inactive') {
    throw new AppError('La nominación extra todavía no se abrió');
  }

  return { window, changed: false };
}

/**
 * The single extra pick for a phase-1 nominator. Final once saved: there is no
 * remove or swap. Skips the phase-1 maximum, so a list of 50 can reach 51.
 */
export async function addBonusNomination(
  userId: string,
  movieId: number,
  now: Date = new Date()
): Promise<{ movie: MovieCardData }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT pg_advisory_xact_lock(${BONUS_ADD_LOCK_KEY})`
    );

    const config = await tx.imdbLtaConfig.findUnique({
      where: { id: CONFIG_ID },
    });

    if (!config || config.phase !== ImdbLtaPhase.RATING_OPEN) {
      throw new AppError('La nominación extra no está abierta');
    }

    const status = deriveBonusWindowStatus(config, now);
    if (status === 'expired') {
      throw new AppError('El plazo de la nominación extra terminó');
    }
    if (status !== 'open') {
      throw new AppError('La nominación extra no está abierta');
    }

    const list = await tx.imdbLtaNominationList.findUnique({
      where: { userId },
      select: { id: true },
    });

    const phase1Count = list
      ? await tx.imdbLtaNomination.count({
          where: { userId, source: ImdbLtaNominationSource.PHASE1 },
        })
      : 0;

    if (!list || phase1Count === 0) {
      throw new AppError(
        'Solo pueden sumar una película quienes nominaron en la primera fase'
      );
    }

    const existingBonus = await tx.imdbLtaNomination.count({
      where: { userId, source: ImdbLtaNominationSource.BONUS },
    });
    if (existingBonus > 0) {
      throw new AppError('Ya elegiste tu película extra');
    }

    const movie = await tx.movie.findUnique({
      where: { id: movieId },
      select: movieCardSelect,
    });
    if (!movie) {
      throw new AppError('Película no encontrada');
    }

    const alreadyNominated = await tx.imdbLtaNomination.count({
      where: { movieId },
    });
    if (alreadyNominated > 0) {
      throw new AppError(
        'Esa película ya está nominada. Elegí una que no esté en el pool.'
      );
    }

    await tx.imdbLtaNomination.create({
      data: {
        listId: list.id,
        userId,
        movieId,
        source: ImdbLtaNominationSource.BONUS,
      },
    });

    return { movie };
  });
}

async function flagNominated(
  movies: MovieCardData[]
): Promise<BonusCandidate[]> {
  if (movies.length === 0) return [];
  const rows = await prisma.imdbLtaNomination.findMany({
    where: { movieId: { in: movies.map((m) => m.id) } },
    select: { movieId: true },
    distinct: ['movieId'],
  });
  const nominated = new Set(rows.map((r) => r.movieId));
  return movies.map((m) => ({ ...m, alreadyNominated: nominated.has(m.id) }));
}

/**
 * DB-only typeahead for the bonus pick. Movies already in the pool come back
 * flagged so the UI can show why they are not pickable.
 */
export async function searchBonusCandidates(
  query: string
): Promise<BonusCandidate[]> {
  const trimmed = query.trim();
  if (IMDB_ID_REGEX.test(trimmed)) {
    const movie = await findMovieByImdbId(trimmed);
    return flagNominated(movie ? [movie] : []);
  }
  return flagNominated(await searchInternalMoviesByName(trimmed, 8));
}

/** Enter-key lookup: may import an IMDb ID from TMDB, like the phase-1 lookup. */
export async function lookupBonusCandidate(
  query: string
): Promise<BonusCandidateLookup> {
  const result = await lookupMovie(query);
  if (result.status === 'found') {
    const [movie] = await flagNominated([result.movie]);
    return { status: 'found', movie: movie! };
  }
  if (result.status === 'multiple') {
    return { status: 'multiple', movies: await flagNominated(result.movies) };
  }
  return result;
}
