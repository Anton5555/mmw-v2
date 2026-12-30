import { PrismaClient } from '@generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { env } from '@/env';
import { assertPreviewDatabase } from '../../scripts/db/db-projects.mjs';

assertPreviewDatabase(process.env.VERCEL_ENV, env.DATABASE_URL);

const pool = new Pool({ connectionString: env.DATABASE_URL });

// An idle client erroring (e.g. the pooler dropping it) must not crash the process
pool.on('error', (error) => {
  console.error('[db] Unexpected error on idle pg client:', error);
});

const adapter = new PrismaPg(pool);

// Long text that only a search reads: kept out of every movie row, so it never
// reaches client components or 'use cache' entries. A query that needs one asks
// with `select`, or `omit: { keywords: false }`.
const createClient = () =>
  new PrismaClient({ adapter, omit: { movie: { keywords: true, overviewEs: true } } });

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createClient> | undefined;
};

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
