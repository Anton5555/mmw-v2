/**
 * Dummy environment values satisfying `src/env.ts`.
 * Shared by vitest (vitest.setup.ts) and CI (`next build`, `prisma generate`).
 * Nothing here is a real secret.
 * Sentry vars (NEXT_PUBLIC_SENTRY_DSN, SENTRY_*) are deliberately absent so
 * tests and CI send nothing and skip the source map upload.
 * The optional CLOUDFLARE_* vars are absent too: tests run as with no key.
 */
export const testEnv = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  DIRECT_URL: 'postgresql://test:test@localhost:5432/test',
  TMDB_API_KEY: 'test-tmdb-key',
  RESEND_API_KEY: 'test-resend-key',
  APP_URL: 'http://localhost:3000',
  VIP_CODE: 'test-vip-code',
  STORAGE_ENDPOINT: 'http://localhost:9000',
  REGION: 'us-east-1',
  STORAGE_ACCESS_KEY: 'test-access-key',
  STORAGE_SECRET_KEY: 'test-secret-key',
  STORAGE_PUBLIC_URL: 'http://localhost:9000/public',
  TELEGRAM_BOT_TOKEN: 'test-bot-token',
  TELEGRAM_CHAT_ID: 'test-chat-id',
  DISCORD_BOT_TOKEN: 'test-discord-token',
  DISCORD_GUILD_ID: 'test-guild-id',
  DISCORD_VOICE_CHANNEL_ID: 'test-voice-channel-id',
  CRON_SECRET: 'test-cron-secret',
  BETTER_AUTH_SECRET: 'test-better-auth-secret-0123456789abcdef',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
} as const;
