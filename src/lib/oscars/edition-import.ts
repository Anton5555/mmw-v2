import { z } from 'zod';

/** Same slug rule as `scripts/seed-oscars.ts`. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

const titleId = z
  .string()
  .regex(/^tt\d+$/, 'debe ser un ID de IMDb de película (tt…)')
  .optional();
const personId = z
  .string()
  .regex(/^nm\d+$/, 'debe ser un ID de IMDb de persona (nm…)')
  .optional();

const nomineeJsonSchema = z.object({
  nominee: z.string().trim().min(1, 'falta el nombre'),
  imdb_id: titleId,
  imdb_person_id: personId,
  imdb_title_id: titleId,
  film: z.string().trim().min(1).optional(),
  film_imdb_id: titleId,
});

const editionJsonSchema = z.object({
  oscars_year: z.number().int().optional(),
  categories: z
    .array(
      z.object({
        category: z.string().trim().min(1, 'falta el nombre'),
        nominees: z.array(nomineeJsonSchema).min(1, 'no tiene nominados'),
      })
    )
    .min(1, 'no hay categorías'),
});

type ParsedNominee = {
  name: string;
  filmTitle: string | null;
  imdbId: string | null;
  filmImdbId: string | null;
  /** IMDb id of the film to link in the Movie table (the nominee itself for film categories). */
  movieImdbId: string | null;
};

export type ParsedCategory = {
  name: string;
  slug: string;
  order: number;
  nominees: ParsedNominee[];
};

export type ParseEditionResult =
  | { ok: true; categories: ParsedCategory[] }
  | { ok: false; error: string };

function describeIssue(issue: z.core.$ZodIssue, raw: unknown): string {
  const [first, index, second, nomineeIndex] = issue.path;
  if (first === 'categories' && typeof index === 'number') {
    const categories = (raw as { categories?: { category?: unknown }[] })?.categories;
    const name = categories?.[index]?.category;
    const label = typeof name === 'string' && name ? ` ("${name}")` : '';
    if (second === 'nominees' && typeof nomineeIndex === 'number') {
      return `Categoría ${index + 1}${label}, nominado ${nomineeIndex + 1}: ${issue.message}`;
    }
    return `Categoría ${index + 1}${label}: ${issue.message}`;
  }
  return issue.message;
}

/** Parses and validates the pasted JSON (same format as `data/oscars_2026.json`). Never throws. */
export function parseEditionJson(text: string, year: number): ParseEditionResult {
  if (!text.trim()) {
    return { ok: false, error: 'Pegá el JSON de la edición' };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'El JSON no es válido' };
  }

  const parsed = editionJsonSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `JSON inválido. ${describeIssue(issue, raw)}` };
  }

  if (parsed.data.oscars_year != null && parsed.data.oscars_year !== year) {
    return {
      ok: false,
      error: `El año del JSON (${parsed.data.oscars_year}) no coincide con el año elegido (${year})`,
    };
  }

  const seen = new Set<string>();
  const categories: ParsedCategory[] = [];
  for (const [i, category] of parsed.data.categories.entries()) {
    const slug = slugify(category.category);
    if (!slug) {
      return { ok: false, error: `Categoría ${i + 1}: el nombre no genera un identificador` };
    }
    if (seen.has(slug)) {
      return { ok: false, error: `La categoría "${category.category}" está repetida` };
    }
    seen.add(slug);

    categories.push({
      name: category.category,
      slug,
      order: i + 1,
      nominees: category.nominees.map((n) => {
        const filmImdbId = n.film_imdb_id || n.imdb_title_id || null;
        return {
          name: n.nominee,
          filmTitle: n.film ?? null,
          imdbId: n.imdb_id || n.imdb_person_id || n.imdb_title_id || null,
          filmImdbId,
          movieImdbId: n.imdb_id || filmImdbId,
        };
      }),
    });
  }

  return { ok: true, categories };
}

const ARGENTINA_OFFSET_MS = 3 * 60 * 60 * 1000; // America/Argentina/Buenos_Aires: UTC-3, no DST
const LOCAL_FORMAT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Converts a `datetime-local` value entered in Argentina time to a UTC Date. */
export function argentinaLocalToUtc(local: string): Date | null {
  const match = LOCAL_FORMAT.exec(local.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, d, h, mi) + ARGENTINA_OFFSET_MS);
  // Reject overflowing values such as month 13 or hour 99.
  const roundTrip = utcToArgentinaLocal(utc);
  return roundTrip === local.trim() ? utc : null;
}

/** Formats a UTC Date as a `datetime-local` value in Argentina time. */
export function utcToArgentinaLocal(date: Date): string {
  return new Date(date.getTime() - ARGENTINA_OFFSET_MS).toISOString().slice(0, 16);
}
