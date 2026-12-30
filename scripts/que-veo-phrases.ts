/**
 * Reruns the invented phrases of the ¿Qué veo? text box, by hand (not in CI).
 *
 * Usage:
 *   pnpm tsx scripts/que-veo-phrases.ts                 # parser only
 *   pnpm tsx scripts/que-veo-phrases.ts --model         # parser and Cloudflare
 *   pnpm tsx scripts/que-veo-phrases.ts --model final   # one set of phrases
 *
 * Reads directors, countries and keywords from the local database, read only.
 * `--model` needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN and uses the
 * free daily allowance (about 5 neurons a phrase). Never prints either value.
 */

import 'dotenv/config';
import { Client } from 'pg';
import { hasMovieFilters } from '../src/lib/movie-filters';
import { queVeoParams } from '../src/lib/que-veo-filters';
import { searchMovieText, type SearchOptions } from '../src/lib/movie-text-search';
import { PHRASES, type Phrase } from '../src/lib/movie-text-search/phrases.fixture';

async function loadKnown() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname)) {
    throw new Error('DATABASE_URL must point at localhost');
  }
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query('SET default_transaction_read_only = on');
    const column = async (sql: string) =>
      (await db.query<{ value: string }>(sql)).rows.map((row) => row.value);
    return {
      directors: await column(
        `SELECT d."name" AS value FROM "Director" d
         LEFT JOIN "MovieDirector" m ON m."directorId" = d."id"
         GROUP BY d."id" ORDER BY count(m."id") DESC, d."name"`
      ),
      countries: await column(
        `SELECT DISTINCT c."code" AS value FROM "Country" c
         JOIN "MovieCountry" m ON m."countryId" = c."id"`
      ),
      keywords: await column(`SELECT DISTINCT unnest("keywords") AS value FROM "Movie"`),
    };
  } finally {
    await db.end();
  }
}

/** Only the filters that were set. */
const compact = (filters: object) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(filters).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== null))
    )
  );

async function main() {
  const args = process.argv.slice(2);
  const withModel = args.includes('--model');
  const set = args.find((arg) => !arg.startsWith('--'));
  if (set && !Object.hasOwn(PHRASES, set)) {
    throw new Error(`Unknown set. Use one of: ${Object.keys(PHRASES).join(', ')}`);
  }

  // Imported only when asked: it validates the app's env.
  const model = withModel ? await import('../src/lib/movie-text-search/model') : null;
  if (model && !model.isModelConfigured()) {
    throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN');
  }

  const known = await loadKnown();
  const year = new Date().getUTCFullYear();

  for (const [name, phrases] of Object.entries(PHRASES) as [string, Phrase[]][]) {
    if (set && name !== set) continue;
    const rows = [];
    for (const { t, miss } of phrases) {
      let source = 'parser';
      const ask: SearchOptions['model'] = model
        ? async (text) => {
            const answer = await model.askModel(text, { countries: known.countries, year });
            source = answer ? 'model' : 'model failed';
            return answer;
          }
        : null;
      const start = performance.now();
      const filters = await searchMovieText(t, { ...known, model: ask, year });
      rows.push({
        phrase: t,
        filters: hasMovieFilters(filters) ? compact(queVeoParams(filters)) : '-',
        source,
        ms: Math.round(performance.now() - start),
        'parser misses': miss ?? '',
      });
    }
    console.log(`\n${name} (${rows.length})`);
    console.table(rows);
  }
}

// The name and message of our own errors only: others can carry the connection string.
main().catch((error: unknown) => {
  const ours = error instanceof Error && error.constructor === Error && !('code' in error);
  console.error(ours ? error.message : `Failed: ${error instanceof Error ? error.name : 'unknown'}`);
  process.exit(1);
});
