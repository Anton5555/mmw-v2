import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROD_PROJECT_REF } from '../../scripts/db/db-projects.mjs';

vi.mock('@generated/prisma/client', () => ({ PrismaClient: vi.fn() }));
vi.mock('@prisma/adapter-pg', () => ({ PrismaPg: vi.fn() }));
vi.mock('pg', () => ({ Pool: class { on() {} } }));

const prodUrl = `postgresql://postgres.${PROD_PROJECT_REF}:pw@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;

const load = async (vercelEnv: string | undefined, databaseUrl: string) => {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', databaseUrl);
  if (vercelEnv) vi.stubEnv('VERCEL_ENV', vercelEnv);
  else vi.stubEnv('VERCEL_ENV', '');
  return import('./db');
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('db module guard', () => {
  it('db guard refuses the production database on a preview', async () => {
    await expect(load('preview', prodUrl)).rejects.toThrow();
  });

  it('db guard allows it in production', async () => {
    await expect(load('production', prodUrl)).resolves.toBeDefined();
  });
});
