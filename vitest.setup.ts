import { afterEach, vi } from 'vitest';
import { testEnv } from './tests/env';

// Must run before any module importing `@/env` or `@/lib/db` is loaded.
// Overwrite, don't default: a developer's shell may export real values
// (CRON_SECRET, TMDB_API_KEY, ...) and tests assert on the ones in testEnv.
// Integration tests set DATABASE_URL/DIRECT_URL afterwards in their own setup.
for (const [key, value] of Object.entries(testEnv)) {
  process.env[key] = value;
}
// Optional in src/env.ts, so not in testEnv: drop a real one from the shell.
delete process.env.TELEGRAM_LTA_CHAT_ID;
// Without these the ¿Qué veo? search never calls Cloudflare.
delete process.env.CLOUDFLARE_ACCOUNT_ID;
delete process.env.CLOUDFLARE_AI_TOKEN;

vi.mock('server-only', () => ({}));

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));

// Loading the React testing tools is slow and this file runs once per test
// file, so only the files that ask for a DOM (`@vitest-environment jsdom`) pay.
if (typeof document !== 'undefined') {
  await import('@testing-library/jest-dom/vitest');
  const { cleanup } = await import('@testing-library/react');
  afterEach(() => {
    cleanup();
  });
}
