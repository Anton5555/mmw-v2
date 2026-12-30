import { execFileSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';
import { startThrowawayPostgres } from './postgres';
import { assertSafeTestDatabaseUrl } from './safety';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const DATABASE_NAME = 'mmw_test';

/** Applies the real migrations, exactly like a production deploy. */
function migrate(databaseUrl: string) {
  try {
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      env: { ...process.env, DIRECT_URL: databaseUrl, DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    });
  } catch (error) {
    const output = (error as { stdout?: Buffer; stderr?: Buffer });
    throw new Error(
      `prisma migrate deploy failed:\n${output.stdout?.toString() ?? ''}\n${output.stderr?.toString() ?? ''}`
    );
  }
}

/**
 * Starts a throwaway PostgreSQL (npm `embedded-postgres`, real Postgres binaries, no Docker)
 * and applies the migrations. Set TEST_DATABASE_URL to use your own local database instead.
 */
export default async function setup(project: TestProject) {
  const externalUrl = process.env.TEST_DATABASE_URL;

  if (externalUrl) {
    assertSafeTestDatabaseUrl(externalUrl);
    migrate(externalUrl);
    project.provide('databaseUrl', externalUrl);
    return;
  }

  const postgres = await startThrowawayPostgres('mmw-test-pg-');

  try {
    await postgres.createDatabase(DATABASE_NAME);

    const databaseUrl = postgres.url(DATABASE_NAME);
    assertSafeTestDatabaseUrl(databaseUrl);
    migrate(databaseUrl);
    project.provide('databaseUrl', databaseUrl);
  } catch (error) {
    await postgres.stop();
    throw error;
  }

  return postgres.stop;
}
