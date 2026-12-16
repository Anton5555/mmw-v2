'use server';

import { auth } from '@/lib/auth';
import {
  activateOscarEditionSchema,
  oscarEditionDraftSchema,
  updateOscarCeremonyDateSchema,
  type OscarEditionDraft,
} from '@/lib/validations/oscars';
import { revalidatePath, updateTag } from 'next/cache';
import { headers } from 'next/headers';
import { prisma } from '@/lib/db';
import { findOrCreateMovieByImdbId } from '@/lib/api/movies';
import {
  argentinaLocalToUtc,
  parseEditionJson,
  type ParsedCategory,
} from '@/lib/oscars/edition-import';

type Failure = { ok: false; error: string };

type OscarEditionPreviewNominee = {
  name: string;
  filmTitle: string | null;
  movieImdbId: string | null;
  movie: { id: number; title: string; posterUrl: string } | null;
};

export type OscarEditionPreview = {
  year: number;
  /** `replace` means an edition for that year already exists without ballots. */
  mode: 'create' | 'replace';
  ceremonyDate: string | null;
  unmatchedCount: number;
  categories: {
    name: string;
    slug: string;
    order: number;
    nominees: OscarEditionPreviewNominee[];
  }[];
};

const NOT_AUTHORIZED = 'No autorizado';
const NOT_ADMIN = 'No tienes permisos para realizar esta acción';
const MOVIE_LOOKUP_CONCURRENCY = 5;

async function requireAdmin(): Promise<Failure | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: NOT_AUTHORIZED };
  if (session.user.role !== 'admin') return { ok: false, error: NOT_ADMIN };
  return null;
}

function refreshOscars() {
  revalidatePath('/oscars');
  revalidatePath('/oscars/admin');
  revalidatePath('/oscars/results');
  updateTag('oscars');
}

/** Resolves every film through TMDB (creating Movie rows when needed), a few at a time. */
async function resolveMovies(imdbIds: string[]) {
  const unique = [...new Set(imdbIds)];
  const movies = new Map<string, { id: number; title: string; posterUrl: string }>();

  for (let i = 0; i < unique.length; i += MOVIE_LOOKUP_CONCURRENCY) {
    const batch = unique.slice(i, i + MOVIE_LOOKUP_CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (imdbId) => {
        try {
          const movie = await findOrCreateMovieByImdbId(imdbId);
          return [imdbId, { id: movie.id, title: movie.title, posterUrl: movie.posterUrl }] as const;
        } catch (error) {
          console.error(`Oscars setup: no movie for ${imdbId}:`, error);
          return null;
        }
      })
    );
    for (const entry of results) {
      if (entry) movies.set(entry[0], entry[1]);
    }
  }
  return movies;
}

type PreparedEdition = {
  year: number;
  ceremonyDate: Date | null;
  categories: ParsedCategory[];
  movies: Map<string, { id: number; title: string; posterUrl: string }>;
};

/** Validates the draft and resolves its movies (TMDB), before any transaction. */
async function prepareEdition(
  input: OscarEditionDraft
): Promise<{ ok: true; prepared: PreparedEdition; mode: 'create' | 'replace' } | Failure> {
  const parsedInput = oscarEditionDraftSchema.safeParse(input);
  if (!parsedInput.success) {
    return { ok: false, error: 'Datos inválidos' };
  }
  const { year, ceremonyLocal, json } = parsedInput.data;

  let ceremonyDate: Date | null = null;
  if (ceremonyLocal.trim()) {
    ceremonyDate = argentinaLocalToUtc(ceremonyLocal);
    if (!ceremonyDate) return { ok: false, error: 'La fecha de la ceremonia no es válida' };
  }

  const parsed = parseEditionJson(json, year);
  if (!parsed.ok) return parsed;

  const existing = await prisma.oscarEdition.findUnique({
    where: { year },
    select: { ceremonyDate: true, _count: { select: { ballots: true } } },
  });
  // Replacing a year with an empty date field keeps the date it already has.
  if (existing && !ceremonyLocal.trim()) ceremonyDate = existing.ceremonyDate;
  if (existing && existing._count.ballots > 0) {
    return {
      ok: false,
      error: `La edición ${year} ya tiene apuestas: las nominaciones no se pueden reemplazar`,
    };
  }

  const movies = await resolveMovies(
    parsed.categories.flatMap((c) =>
      c.nominees.flatMap((n) => (n.movieImdbId ? [n.movieImdbId] : []))
    )
  );

  return {
    ok: true,
    mode: existing ? 'replace' : 'create',
    prepared: { year, ceremonyDate, categories: parsed.categories, movies },
  };
}

export async function previewOscarEditionAction(
  input: OscarEditionDraft
): Promise<{ ok: true; preview: OscarEditionPreview } | Failure> {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const result = await prepareEdition(input);
    if (!result.ok) return result;
    const { prepared, mode } = result;

    let unmatchedCount = 0;
    const categories = prepared.categories.map((category) => ({
      name: category.name,
      slug: category.slug,
      order: category.order,
      nominees: category.nominees.map((nominee) => {
        const movie = nominee.movieImdbId ? (prepared.movies.get(nominee.movieImdbId) ?? null) : null;
        if (nominee.movieImdbId && !movie) unmatchedCount += 1;
        return {
          name: nominee.name,
          filmTitle: nominee.filmTitle,
          movieImdbId: nominee.movieImdbId,
          movie,
        };
      }),
    }));

    return {
      ok: true,
      preview: {
        year: prepared.year,
        mode,
        ceremonyDate: prepared.ceremonyDate?.toISOString() ?? null,
        unmatchedCount,
        categories,
      },
    };
  } catch (error) {
    console.error('Error previewing Oscar edition:', error);
    return { ok: false, error: 'Error al generar la vista previa' };
  }
}

class BallotsExistError extends Error {}

export async function saveOscarEditionAction(
  input: OscarEditionDraft
): Promise<{ ok: true; editionId: number } | Failure> {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const result = await prepareEdition(input);
    if (!result.ok) return result;
    const { year, ceremonyDate, categories, movies } = result.prepared;

    const editionId = await prisma.$transaction(async (tx) => {
      const existing = await tx.oscarEdition.findUnique({ where: { year }, select: { id: true } });
      let id: number;

      if (existing) {
        // Lock the edition row: a ballot insert needs a key-share lock on it, so none can slip in
        // between the count and the delete.
        await tx.$queryRaw`SELECT id FROM "OscarEdition" WHERE id = ${existing.id} FOR UPDATE`;
        const ballots = await tx.oscarBallot.count({ where: { editionId: existing.id } });
        if (ballots > 0) throw new BallotsExistError();

        await tx.oscarCategory.deleteMany({ where: { editionId: existing.id } });
        await tx.oscarEdition.update({ where: { id: existing.id }, data: { ceremonyDate } });
        id = existing.id;
      } else {
        const created = await tx.oscarEdition.create({
          data: { year, ceremonyDate, isActive: false, resultsReleased: false },
          select: { id: true },
        });
        id = created.id;
      }

      const categoryIds: number[] = [];
      for (const category of categories) {
        const created = await tx.oscarCategory.create({
          data: { editionId: id, name: category.name, slug: category.slug, order: category.order },
          select: { id: true },
        });
        categoryIds.push(created.id);
      }
      await tx.oscarNominee.createMany({
        data: categories.flatMap((category, index) =>
          category.nominees.map((nominee) => ({
            categoryId: categoryIds[index],
            name: nominee.name,
            filmTitle: nominee.filmTitle,
            imdbId: nominee.imdbId,
            filmImdbId: nominee.filmImdbId,
            movieId: nominee.movieImdbId ? (movies.get(nominee.movieImdbId)?.id ?? null) : null,
          }))
        ),
      });
      return id;
    }, { timeout: 30_000, maxWait: 10_000 });

    refreshOscars();
    return { ok: true, editionId };
  } catch (error) {
    if (error instanceof BallotsExistError) {
      return {
        ok: false,
        error: 'La edición ya tiene apuestas: las nominaciones no se pueden reemplazar',
      };
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return { ok: false, error: 'La edición ya existe, volvé a generar la vista previa' };
    }
    console.error('Error saving Oscar edition:', error);
    return { ok: false, error: 'Error al guardar la edición' };
  }
}

export async function activateOscarEditionAction(input: {
  editionId: number;
}): Promise<{ ok: true } | Failure> {
  const denied = await requireAdmin();
  if (denied) return denied;

  const parsed = activateOscarEditionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Datos inválidos' };
  const { editionId } = parsed.data;

  const edition = await prisma.oscarEdition.findUnique({
    where: { id: editionId },
    select: { _count: { select: { categories: true } } },
  });
  if (!edition) return { ok: false, error: 'Edición no encontrada' };
  if (edition._count.categories === 0) {
    return { ok: false, error: 'La edición todavía no tiene nominaciones' };
  }

  try {
    await prisma.$transaction([
      prisma.oscarEdition.updateMany({
        where: { id: { not: editionId } },
        data: { isActive: false },
      }),
      prisma.oscarEdition.update({ where: { id: editionId }, data: { isActive: true } }),
    ]);
    refreshOscars();
    return { ok: true };
  } catch (error) {
    console.error('Error activating Oscar edition:', error);
    return { ok: false, error: 'Error al activar la edición' };
  }
}

export async function updateOscarCeremonyDateAction(input: {
  editionId: number;
  ceremonyLocal: string;
}): Promise<{ ok: true } | Failure> {
  const denied = await requireAdmin();
  if (denied) return denied;

  const parsed = updateOscarCeremonyDateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Datos inválidos' };
  const { editionId, ceremonyLocal } = parsed.data;

  let ceremonyDate: Date | null = null;
  if (ceremonyLocal.trim()) {
    ceremonyDate = argentinaLocalToUtc(ceremonyLocal);
    if (!ceremonyDate) return { ok: false, error: 'La fecha de la ceremonia no es válida' };
  }

  try {
    if (!ceremonyDate) {
      const edition = await prisma.oscarEdition.findUnique({
        where: { id: editionId },
        select: { isActive: true, _count: { select: { ballots: true } } },
      });
      if (edition?.isActive && edition._count.ballots > 0) {
        return {
          ok: false,
          error:
            'No se puede borrar la fecha de una edición activa con apuestas: sin fecha no hay cierre de apuestas',
        };
      }
    }
    await prisma.oscarEdition.update({ where: { id: editionId }, data: { ceremonyDate } });
    refreshOscars();
    return { ok: true };
  } catch (error) {
    console.error('Error updating ceremony date:', error);
    return { ok: false, error: 'Error al guardar la fecha' };
  }
}
