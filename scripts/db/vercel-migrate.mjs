// Runs before `pnpm build` on Vercel (see vercel.json). Decision rules live in db-projects.mjs.
import { spawnSync } from 'node:child_process';
import { decideMigration } from './db-projects.mjs';

const decision = decideMigration({
  vercelEnv: process.env.VERCEL_ENV,
  databaseUrl: process.env.DATABASE_URL,
  directUrl: process.env.DIRECT_URL,
  storageEndpoint: process.env.STORAGE_ENDPOINT,
  storagePublicUrl: process.env.STORAGE_PUBLIC_URL,
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
});

if (decision.action === 'refuse') {
  console.error(`[vercel-migrate] ${decision.reason}`);
  process.exit(1);
}

if (decision.action === 'skip') {
  console.log(`[vercel-migrate] Skipping migrations: ${decision.reason}.`);
  process.exit(0);
}

console.log(`[vercel-migrate] Migrating (${decision.reason}).`);
const result = spawnSync('pnpm', ['db:migrate:deploy'], {
  stdio: 'inherit',
  shell: true,
});
process.exit(result.status ?? 1);
