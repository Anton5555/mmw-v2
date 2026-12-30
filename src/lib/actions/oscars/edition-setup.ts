'use server';

import {
  activateOscarEditionSchema,
  oscarEditionDraftSchema,
  updateOscarCeremonyDateSchema,
  type OscarEditionDraft,
} from '@/lib/validations/oscars';
import { revalidatePath, updateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { AppError, serverAction } from '@/lib/errors';
import { requireAdmin } from '@/lib/auth-guards';
import { findOrCreateMovieByImdbId } from '@/lib/api/movies';
import { argentinaLocalToUtc } from '@/lib/utils/argentina-time';
import {
  parseEditionJson,
  type ParsedCategory,
} from '@/lib/oscars/edition-import';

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

const MOVIE_LOOKUP_CONCURRENCY = 5;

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
): Promise<{ prepared: PreparedEdition; mode: 'create' | 'replace' }> {
  const { year, ceremonyLocal, json } = oscarEditionDraftSchema.parse(input);

  let ceremonyDate: Date | null = null;
  if (ceremonyLocal.trim()) {
    ceremonyDate = argentinaLocalToUtc(ceremonyLocal);
    if (!ceremonyDate) throw new AppError('La fecha de la ceremonia no es válida');
  }

  const parsed = parseEditionJson(json, year);
  if (!parsed.ok) throw new AppError(parsed.error);

  const existing = await prisma.oscarEdition.findUnique({
    where: { year },
    select: { ceremonyDate: true, _count: { select: { ballots: true } } },
  });
  // Replacing a year with an empty date field keeps the date it already has.
  if (existing && !ceremonyLocal.trim()) ceremonyDate = existing.ceremonyDate;
  if (existing && existing._count.ballots > 0) {
    throw new AppError(
      `La edición ${year} ya tiene apuestas: las nominaciones no se pueden reemplazar`
    );
  }

  const movies = await resolveMovies(
    parsed.categories.flatMap((c) =>
      c.nominees.flatMap((n) => (n.movieImdbId ? [n.movieImdbId] : []))
    )
  );

  return {
    mode: existing ? 'replace' : 'create',
    prepared: { year, ceremonyDate, categories: parsed.categories, movies },
  };
}

export async function previewOscarEditionAction(input: OscarEditionDraft) {
  return serverAction(
    {
      name: 'previewOscarEditionAction',
      fallback: 'Error al generar la vista previa',
    },
    async () => {
      await requireAdmin();

      const { prepared, mode } = await prepareEdition(input);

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

      const preview: OscarEditionPreview = {
        year: prepared.year,
        mode,
        ceremonyDate: prepared.ceremonyDate?.toISOString() ?? null,
        unmatchedCount,
        categories,
      };
      return { preview };
    }
  );
}

class BallotsExistError extends Error {}

export async function saveOscarEditionAction(input: OscarEditionDraft) {
  return serverAction(
    { name: 'saveOscarEditionAction', fallback: 'Error al guardar la edición' },
    async () => {
      await requireAdmin();

      const { prepared } = await prepareEdition(input);
      const { year, ceremonyDate, categories, movies } = prepared;

      let editionId: number;
      try {
        editionId = await prisma.$transaction(async (tx) => {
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
      } catch (error) {
        if (error instanceof BallotsExistError) {
          throw new AppError(
            'La edición ya tiene apuestas: las nominaciones no se pueden reemplazar'
          );
        }
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
          throw new AppError('La edición ya existe, volvé a generar la vista previa');
        }
        throw error;
      }

      refreshOscars();
      return { editionId };
    }
  );
}

export async function activateOscarEditionAction(input: { editionId: number }) {
  return serverAction(
    {
      name: 'activateOscarEditionAction',
      fallback: 'Error al activar la edición',
    },
    async () => {
      await requireAdmin();

      const { editionId } = activateOscarEditionSchema.parse(input);

      const edition = await prisma.oscarEdition.findUnique({
        where: { id: editionId },
        select: { _count: { select: { categories: true } } },
      });
      if (!edition) throw new AppError('Edición no encontrada');
      if (edition._count.categories === 0) {
        throw new AppError('La edición todavía no tiene nominaciones');
      }

      await prisma.$transaction([
        prisma.oscarEdition.updateMany({
          where: { id: { not: editionId } },
          data: { isActive: false },
        }),
        prisma.oscarEdition.update({ where: { id: editionId }, data: { isActive: true } }),
      ]);
      refreshOscars();
      return {};
    }
  );
}

export async function updateOscarCeremonyDateAction(input: {
  editionId: number;
  ceremonyLocal: string;
}) {
  return serverAction(
    {
      name: 'updateOscarCeremonyDateAction',
      fallback: 'Error al guardar la fecha',
    },
    async () => {
      await requireAdmin();

      const { editionId, ceremonyLocal } = updateOscarCeremonyDateSchema.parse(input);

      let ceremonyDate: Date | null = null;
      if (ceremonyLocal.trim()) {
        ceremonyDate = argentinaLocalToUtc(ceremonyLocal);
        if (!ceremonyDate) throw new AppError('La fecha de la ceremonia no es válida');
      }

      if (!ceremonyDate) {
        const edition = await prisma.oscarEdition.findUnique({
          where: { id: editionId },
          select: { isActive: true, _count: { select: { ballots: true } } },
        });
        if (edition?.isActive && edition._count.ballots > 0) {
          throw new AppError(
            'No se puede borrar la fecha de una edición activa con apuestas: sin fecha no hay cierre de apuestas'
          );
        }
      }
      await prisma.oscarEdition.update({ where: { id: editionId }, data: { ceremonyDate } });
      refreshOscars();
      return {};
    }
  );
}
