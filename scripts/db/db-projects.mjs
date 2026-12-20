// Supabase project refs and the database safety rules shared by the Vercel
// build script (vercel-migrate.mjs) and the runtime guard (src/lib/db.ts).
// Plain .mjs so Node can run it before the build, with no TypeScript step.

export const PROD_PROJECT_REF = 'klqkextpvzmukkmlceai';
export const DEV_PROJECT_REF = 'vjkzulimoxwldqdeyhlk';

/** @param {string | undefined} url */
const hasRef = (url, ref) => typeof url === 'string' && url.includes(ref);

/**
 * Runtime guard: a preview deployment must never talk to the production database.
 * @param {string | undefined} vercelEnv
 * @param {string | undefined} databaseUrl
 */
export function assertPreviewDatabase(vercelEnv, databaseUrl) {
  if (vercelEnv === 'preview' && hasRef(databaseUrl, PROD_PROJECT_REF)) {
    throw new Error(
      'DATABASE_URL apunta a la base de producción en un preview. Configurá DATABASE_URL (scope Preview) con el proyecto mmw-v2-dev.'
    );
  }
}

/**
 * Runtime guard: a preview must not upload to, or delete from, the production bucket.
 * @param {string | undefined} vercelEnv
 * @param {{ storageEndpoint: string | undefined, storagePublicUrl: string | undefined }} urls
 */
export function assertPreviewStorage(vercelEnv, { storageEndpoint, storagePublicUrl }) {
  if (
    vercelEnv === 'preview' &&
    (hasRef(storageEndpoint, PROD_PROJECT_REF) || hasRef(storagePublicUrl, PROD_PROJECT_REF))
  ) {
    throw new Error(
      'STORAGE_ENDPOINT o STORAGE_PUBLIC_URL apuntan al storage de producción en un preview. Configuralos (scope Preview) con el proyecto mmw-v2-dev.'
    );
  }
}

/**
 * What the Vercel build does about migrations.
 * - production: migrate, as always.
 * - preview: migrate only when both URLs point at the dev project; refuse otherwise.
 * - anything else: nothing.
 * @param {{ vercelEnv: string | undefined, databaseUrl: string | undefined, directUrl: string | undefined, storageEndpoint?: string, storagePublicUrl?: string, supabaseUrl?: string }} input
 * @returns {{ action: 'migrate' | 'skip' | 'refuse', reason: string }}
 */
export function decideMigration({
  vercelEnv,
  databaseUrl,
  directUrl,
  storageEndpoint,
  storagePublicUrl,
  supabaseUrl,
}) {
  if (vercelEnv === 'production') {
    return { action: 'migrate', reason: 'production build' };
  }
  if (vercelEnv !== 'preview') {
    return { action: 'skip', reason: 'not a Vercel production or preview build' };
  }
  const urls = [databaseUrl, directUrl];
  if (urls.some((url) => hasRef(url, PROD_PROJECT_REF))) {
    return {
      action: 'refuse',
      reason:
        'DATABASE_URL o DIRECT_URL apuntan a producción en un preview. Configurá las variables del scope Preview con mmw-v2-dev.',
    };
  }
  if ([storageEndpoint, storagePublicUrl, supabaseUrl].some((url) => hasRef(url, PROD_PROJECT_REF))) {
    return {
      action: 'refuse',
      reason:
        'STORAGE_ENDPOINT, STORAGE_PUBLIC_URL o NEXT_PUBLIC_SUPABASE_URL apuntan a producción en un preview. Configurá las variables del scope Preview con mmw-v2-dev.',
    };
  }
  if (!urls.every((url) => hasRef(url, DEV_PROJECT_REF))) {
    return {
      action: 'refuse',
      reason:
        'DATABASE_URL y DIRECT_URL deben apuntar al proyecto mmw-v2-dev en un preview. Revisá las variables del scope Preview.',
    };
  }
  return { action: 'migrate', reason: 'preview build on the dev database' };
}
