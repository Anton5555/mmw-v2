import { prisma } from '@/lib/db';
import { ListActionError } from '@/lib/lists/action-result';
import type { MovieCardData } from '@/lib/api/movies';
import {
  Prisma,
  type YearTopPickType,
  type YearTopSeasonStatus,
} from '@generated/prisma/client';

const PICK_LIMITS: Record<YearTopPickType, number> = {
  TOP_10: 10,
  BEST_SEEN: 1,
  WORST_3: 3,
};

const PICK_LABELS: Record<YearTopPickType, string> = {
  TOP_10: 'Top 10',
  BEST_SEEN: 'Mejor vista',
  WORST_3: 'Peores',
};

/** Status changes an admin can make with `setSeasonStatus`. Publishing has its own function. */
const ALLOWED_SEASON_TRANSITIONS: Partial<
  Record<YearTopSeasonStatus, YearTopSeasonStatus[]>
> = {
  OPEN: ['CLOSED'],
  CLOSED: ['OPEN'],
};

const movieSelect = {
  id: true,
  title: true,
  originalTitle: true,
  originalLanguage: true,
  releaseDate: true,
  posterUrl: true,
  imdbId: true,
  tmdbId: true,
} as const;

const notOpen = (year: number) =>
  new ListActionError(`El Top del Año ${year} no está abierto`);

/** Positions 1..n in the given order; rank 1 of Top 10 and Peores is the 2-point pick. */
async function renumber(
  tx: Prisma.TransactionClient,
  pickType: YearTopPickType,
  orderedIds: number[]
) {
  for (const [index, id] of orderedIds.entries()) {
    await tx.yearTopPick.update({
      where: { id },
      data: {
        position: index + 1,
        isTopPosition: pickType !== 'BEST_SEEN' && index === 0,
      },
    });
  }
}

function slugify(name: string) {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'socio'
  );
}

/** The member's YearTopParticipant, created on first save (slug from the MAM one when free). */
async function ensureParticipant(
  tx: Prisma.TransactionClient,
  userId: string,
  userName: string
) {
  const existing = await tx.yearTopParticipant.findUnique({ where: { userId } });
  if (existing) return existing;

  const mam = await tx.mamParticipant.findUnique({ where: { userId } });
  const candidates = mam ? [mam.slug] : [];
  const base = slugify(userName);
  candidates.push(base);

  let slug: string | null = null;
  for (const candidate of candidates) {
    if (!(await tx.yearTopParticipant.findUnique({ where: { slug: candidate } }))) {
      slug = candidate;
      break;
    }
  }
  for (let n = 2; !slug; n++) {
    const candidate = `${base}-${n}`;
    if (!(await tx.yearTopParticipant.findUnique({ where: { slug: candidate } }))) {
      slug = candidate;
    }
  }

  return tx.yearTopParticipant.create({
    data: { userId, displayName: userName, slug },
  });
}

/** Serializes one member's pick writes: concurrent saves wait here, so positions and limits hold. */
async function lockMember(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR NO KEY UPDATE`;
}

async function assertOpen(tx: Prisma.TransactionClient, year: number) {
  const season = await tx.yearTopSeason.findUnique({ where: { year } });
  if (season?.status !== 'OPEN') throw notOpen(year);
}

// ---------------------------------------------------------------------------
// Admin: season lifecycle
// ---------------------------------------------------------------------------

/** The most recent season (what members see on the year-tops page). */
export async function getLatestSeason() {
  return prisma.yearTopSeason.findFirst({ orderBy: { year: 'desc' } });
}

export async function openSeason({
  year,
  closesAt,
}: {
  year: number;
  closesAt: Date | null;
}) {
  const [latest, importedPicks] = await Promise.all([
    prisma.yearTopSeason.findFirst({ orderBy: { year: 'desc' } }),
    prisma.yearTopPick.count({ where: { year } }),
  ]);
  if (importedPicks > 0 && !(await prisma.yearTopSeason.findUnique({ where: { year } }))) {
    throw new ListActionError(`El ${year} ya tiene listas importadas: no se puede abrir`);
  }
  if (latest && year === latest.year) {
    throw new ListActionError(
      latest.status === 'OPEN'
        ? `El Top del Año ${year} ya está abierto`
        : `Ya hay una temporada para el ${year}`
    );
  }
  if (latest && year < latest.year) {
    throw new ListActionError(
      `Solo se puede abrir un año posterior al último (${latest.year})`
    );
  }

  try {
    return await prisma.yearTopSeason.create({ data: { year, closesAt } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ListActionError(`El Top del Año ${year} ya está abierto`);
    }
    throw error;
  }
}

/** Sets or clears the soft deadline. Only while the season is open. */
export async function updateSeasonDeadline({
  year,
  closesAt,
}: {
  year: number;
  closesAt: Date | null;
}): Promise<boolean> {
  const { count } = await prisma.yearTopSeason.updateMany({
    where: { year, status: 'OPEN' },
    data: { closesAt },
  });
  return count === 1;
}

/**
 * Closes or reopens a season. The update is conditional on the current status,
 * so a stale or illegal transition changes nothing and returns false.
 */
export async function setSeasonStatus({
  year,
  from,
  to,
}: {
  year: number;
  from: YearTopSeasonStatus;
  to: YearTopSeasonStatus;
}): Promise<boolean> {
  if (!ALLOWED_SEASON_TRANSITIONS[from]?.includes(to)) return false;

  const { count } = await prisma.yearTopSeason.updateMany({
    where: { year, status: from },
    data: { status: to, closedAt: to === 'CLOSED' ? new Date() : null },
  });
  return count === 1;
}

/**
 * Publishes a CLOSED season and computes `YearTopMovieStats` for the year in
 * one transaction: rank 1 of Top 10 and Peores counts 2 points, every other
 * pick 1 (Mejor vista always 1). Returns false when the season is not CLOSED.
 */
export async function publishSeason(year: number): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.yearTopSeason.updateMany({
      where: { year, status: 'CLOSED' },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    if (count !== 1) return false;

    const picks = await tx.yearTopPick.findMany({
      where: { year },
      select: { movieId: true, pickType: true, isTopPosition: true, position: true },
    });

    const totals = new Map<string, { movieId: number; pickType: YearTopPickType; totalPoints: number }>();
    for (const pick of picks) {
      const key = `${pick.movieId}-${pick.pickType}`;
      // Rank decides for submitted picks; imported ones (no position) keep their stored flag.
      const isTop =
        pick.position !== null
          ? pick.position === 1 && pick.pickType !== 'BEST_SEEN'
          : pick.isTopPosition;
      const points = isTop ? 2 : 1;
      const entry = totals.get(key);
      if (entry) entry.totalPoints += points;
      else totals.set(key, { movieId: pick.movieId, pickType: pick.pickType, totalPoints: points });
    }

    await tx.yearTopMovieStats.deleteMany({ where: { year } });
    await tx.yearTopMovieStats.createMany({
      data: [...totals.values()].map((entry) => ({ year, ...entry })),
    });
    return true;
  });
}

export type SubmissionStatus = 'complete' | 'incomplete' | 'none';

/** Who has a complete list. Names and a status only: never the picks themselves. */
export async function listSubmissionStatus(year: number) {
  const [users, picks] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ banned: null }, { banned: false }] },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.yearTopPick.findMany({
      where: { year, participant: { userId: { not: null } } },
      select: { pickType: true, participant: { select: { userId: true } } },
    }),
  ]);

  const counts = new Map<string, { top10: number; any: number }>();
  for (const pick of picks) {
    const userId = pick.participant.userId;
    if (!userId) continue;
    const entry = counts.get(userId) ?? { top10: 0, any: 0 };
    entry.any += 1;
    if (pick.pickType === 'TOP_10') entry.top10 += 1;
    counts.set(userId, entry);
  }

  return users.map((user) => {
    const entry = counts.get(user.id);
    const status: SubmissionStatus = !entry
      ? 'none'
      : entry.top10 >= PICK_LIMITS.TOP_10
        ? 'complete'
        : 'incomplete';
    return { userId: user.id, name: user.name, status };
  });
}

// ---------------------------------------------------------------------------
// Member: picks
// ---------------------------------------------------------------------------

type PickTarget = { userId: string; year: number; movieId: number; pickType: YearTopPickType };

type OwnPick = { id: number; movieId: number; pickType: YearTopPickType };

async function loadAllOwnPicks(
  tx: Prisma.TransactionClient,
  participantId: number,
  year: number
): Promise<OwnPick[]> {
  return tx.yearTopPick.findMany({
    where: { participantId, year },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, movieId: true, pickType: true },
  });
}

function fullListError(pickType: YearTopPickType) {
  return new ListActionError(
    pickType === 'TOP_10'
      ? 'Ya tenés 10 películas en el Top 10'
      : 'Ya tenés 3 películas en Peores'
  );
}

/** Rules for a movie that is not yet in `pickType`. Returns the current picks of that list. */
function checkCanAdd(own: OwnPick[], pickType: YearTopPickType, movieId: number) {
  const sameType = own.filter((p) => p.pickType === pickType);

  if (sameType.some((p) => p.movieId === movieId)) {
    throw new ListActionError(`Esa película ya está en tu lista de ${PICK_LABELS[pickType]}`);
  }
  if (pickType === 'TOP_10' && own.some((p) => p.pickType === 'WORST_3' && p.movieId === movieId)) {
    throw new ListActionError('Esa película ya está en tus Peores: no puede estar también en el Top 10');
  }
  if (pickType === 'WORST_3' && own.some((p) => p.pickType === 'TOP_10' && p.movieId === movieId)) {
    throw new ListActionError('Esa película ya está en tu Top 10: no puede estar también en Peores');
  }
  if (pickType !== 'BEST_SEEN' && sameType.length >= PICK_LIMITS[pickType]) {
    throw fullListError(pickType);
  }
  return sameType;
}

export async function addPick({
  userId,
  userName,
  year,
  movieId,
  pickType,
}: PickTarget & { userName: string }): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockMember(tx, userId);
    await assertOpen(tx, year);
    const participant = await ensureParticipant(tx, userId, userName);

    const own = await loadAllOwnPicks(tx, participant.id, year);
    const sameType = checkCanAdd(own, pickType, movieId);

    if (pickType === 'BEST_SEEN') {
      // One movie only: a new choice replaces the old one.
      await tx.yearTopPick.deleteMany({
        where: { participantId: participant.id, year, pickType },
      });
    }

    const position = pickType === 'BEST_SEEN' ? null : sameType.length + 1;
    await tx.yearTopPick.create({
      data: {
        participantId: participant.id,
        movieId,
        year,
        pickType,
        position,
        isTopPosition: position === 1,
      },
    });
  });
}

const RANKED_TYPES: YearTopPickType[] = ['TOP_10', 'WORST_3'];

/**
 * Puts a movie at a drop spot (1-based, clamped to the list).
 * - already in the target list: reorder;
 * - Mejor vista: copy, replacing the current one;
 * - `from` is the other ranked list: move (leaves `from`, joins the target);
 * - otherwise (Borrador, or a copy from Mejor vista): same rules as `addPick`, inserted at `position`.
 */
export async function placePick({
  userId,
  userName,
  year,
  movieId,
  pickType,
  position,
  from,
}: PickTarget & { userName: string; position: number; from?: YearTopPickType }): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockMember(tx, userId);
    await assertOpen(tx, year);
    const participant = await ensureParticipant(tx, userId, userName);

    const own = await loadAllOwnPicks(tx, participant.id, year);
    const sameType = own.filter((p) => p.pickType === pickType);
    const existing = sameType.find((p) => p.movieId === movieId);

    const insertAt = (ids: number[], id: number) => {
      const next = [...ids];
      next.splice(Math.min(Math.max(position, 1), next.length + 1) - 1, 0, id);
      return next;
    };

    if (existing) {
      if (pickType === 'BEST_SEEN') return;
      const others = sameType.filter((p) => p.id !== existing.id).map((p) => p.id);
      await renumber(tx, pickType, insertAt(others, existing.id));
      return;
    }

    const create = (pos: number | null) =>
      tx.yearTopPick.create({
        data: {
          participantId: participant.id,
          movieId,
          year,
          pickType,
          position: pos,
          isTopPosition: pos === 1,
        },
      });

    if (pickType === 'BEST_SEEN') {
      checkCanAdd(own, pickType, movieId);
      await tx.yearTopPick.deleteMany({
        where: { participantId: participant.id, year, pickType },
      });
      await create(null);
      return;
    }

    const isMove =
      from !== undefined && from !== pickType && RANKED_TYPES.includes(from);
    if (isMove) {
      const source = own.filter((p) => p.pickType === from);
      const moving = source.find((p) => p.movieId === movieId);
      if (!moving) throw new ListActionError('Esa película no está en tu lista');
      if (sameType.length >= PICK_LIMITS[pickType]) throw fullListError(pickType);

      await tx.yearTopPick.delete({ where: { id: moving.id } });
      await renumber(
        tx,
        from,
        source.filter((p) => p.id !== moving.id).map((p) => p.id)
      );
      const created = await create(sameType.length + 1);
      await renumber(
        tx,
        pickType,
        insertAt(
          sameType.map((p) => p.id),
          created.id
        )
      );
      return;
    }

    checkCanAdd(own, pickType, movieId);
    const created = await create(sameType.length + 1);
    await renumber(
      tx,
      pickType,
      insertAt(
        sameType.map((p) => p.id),
        created.id
      )
    );
  });
}

async function loadOwnPicks(
  tx: Prisma.TransactionClient,
  { userId, year, pickType }: Omit<PickTarget, 'movieId'>
) {
  const participant = await tx.yearTopParticipant.findUnique({ where: { userId } });
  if (!participant) return [];
  return tx.yearTopPick.findMany({
    where: { participantId: participant.id, year, pickType },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, movieId: true },
  });
}

/** Takes a movie out of one of the member's pick lists and renumbers the rest. */
async function removeOwnPick(tx: Prisma.TransactionClient, target: PickTarget) {
  const picks = await loadOwnPicks(tx, target);
  const found = picks.find((p) => p.movieId === target.movieId);
  if (!found) throw new ListActionError('Esa película no está en tu lista');

  await tx.yearTopPick.delete({ where: { id: found.id } });
  await renumber(
    tx,
    target.pickType,
    picks.filter((p) => p.id !== found.id).map((p) => p.id)
  );
}

export async function removePick(target: PickTarget): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockMember(tx, target.userId);
    await assertOpen(tx, target.year);
    await removeOwnPick(tx, target);
  });
}

/** Removes a pick and keeps the movie in Borrador (created if missing), in one save. */
export async function movePickToDraft({
  userName,
  ...target
}: PickTarget & { userName: string }): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockMember(tx, target.userId);
    await assertOpen(tx, target.year);
    await ensureParticipant(tx, target.userId, userName);
    await removeOwnPick(tx, target);
    await tx.yearTopDraft.upsert({
      where: {
        userId_year_movieId: {
          userId: target.userId,
          year: target.year,
          movieId: target.movieId,
        },
      },
      create: { userId: target.userId, year: target.year, movieId: target.movieId },
      update: {},
    });
  });
}

export async function movePick(
  target: PickTarget & { direction: 'up' | 'down' }
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockMember(tx, target.userId);
    await assertOpen(tx, target.year);
    const picks = await loadOwnPicks(tx, target);
    const index = picks.findIndex((p) => p.movieId === target.movieId);
    if (index === -1) throw new ListActionError('Esa película no está en tu lista');

    const swapWith = target.direction === 'up' ? index - 1 : index + 1;
    if (swapWith < 0 || swapWith >= picks.length) return;

    const ids = picks.map((p) => p.id);
    [ids[index], ids[swapWith]] = [ids[swapWith], ids[index]];
    await renumber(tx, target.pickType, ids);
  });
}

// ---------------------------------------------------------------------------
// Member: drafts (private notes, editable until the season is published)
// ---------------------------------------------------------------------------

async function assertDraftsEditable(year: number) {
  const season = await prisma.yearTopSeason.findUnique({ where: { year } });
  if (!season) throw notOpen(year);
  if (season.status === 'PUBLISHED') {
    throw new ListActionError(`El Top del Año ${year} ya se publicó`);
  }
}

export async function addDraft({
  userId,
  year,
  movieId,
}: Omit<PickTarget, 'pickType'>): Promise<void> {
  await assertDraftsEditable(year);
  await prisma.yearTopDraft.upsert({
    where: { userId_year_movieId: { userId, year, movieId } },
    create: { userId, year, movieId },
    update: {},
  });
}

export async function removeDraft({
  userId,
  year,
  movieId,
}: Omit<PickTarget, 'pickType'>): Promise<void> {
  await assertDraftsEditable(year);
  await prisma.yearTopDraft.deleteMany({ where: { userId, year, movieId } });
}

export type MyYearTop = {
  top10: MovieCardData[];
  bestSeen: MovieCardData | null;
  worst3: MovieCardData[];
  drafts: MovieCardData[];
};

/** The signed-in member's own lists and drafts for a year. Never reads anyone else's. */
export async function getMyYearTop(userId: string, year: number): Promise<MyYearTop> {
  const [picks, drafts] = await Promise.all([
    prisma.yearTopPick.findMany({
      where: { year, participant: { userId } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { pickType: true, movie: { select: movieSelect } },
    }),
    prisma.yearTopDraft.findMany({
      where: { userId, year },
      orderBy: { createdAt: 'desc' },
      select: { movie: { select: movieSelect } },
    }),
  ]);

  const ofType = (type: YearTopPickType) =>
    picks.filter((p) => p.pickType === type).map((p) => p.movie);

  return {
    top10: ofType('TOP_10'),
    bestSeen: ofType('BEST_SEEN')[0] ?? null,
    worst3: ofType('WORST_3'),
    drafts: drafts.map((d) => d.movie),
  };
}
