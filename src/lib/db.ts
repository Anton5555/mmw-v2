import { PrismaClient } from '@generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { env } from '@/env';
import { assertPreviewDatabase } from '../../scripts/db/db-projects.mjs';

assertPreviewDatabase(process.env.VERCEL_ENV, env.DATABASE_URL);

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const pool = new Pool({ connectionString: env.DATABASE_URL });

// An idle client erroring (e.g. the pooler dropping it) must not crash the process
pool.on('error', (error) => {
  console.error('[db] Unexpected error on idle pg client:', error);
});

const adapter = new PrismaPg(pool);

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
