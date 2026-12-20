# Preview environment with its own database

## Goal

Vercel preview deployments become usable for testing: each one runs against a separate free Supabase project (`mmw-v2-dev`) holding a scrubbed copy of production, members can sign in on any preview URL, and nothing a preview does reaches production data, the production storage bucket or the real Telegram group. Local development keeps its local Postgres (`mmw_dev`); it does not move to Supabase.

## Decisions

From the user:

- **Preview data:** a scrubbed production copy, made the same way as the local refresh (`pg_dump` of `public` → restore → `scripts/db/scrub-dev-db.sql`).
- **Migrations:** "find the best way that doesn't break prod and keeps previews working". Chosen below: preview builds migrate the dev database, behind an allowlist guard.
- **Google on previews:** hidden. Previews sign in with email and password only.
- **Telegram on previews:** a private test group, set through Preview-scoped env vars.

Assumptions (stated, not asked):

- Local dev stays on local Postgres. The Supabase dev project is for previews only.
- Free tier fits: the org has one active project, a second costs $0. A free project pauses after about 7 days idle; a paused dev database makes preview pages fail until it is restored from the dashboard. Accepted.
- Preview hosts are `mmw-v2-<hash>-anton-martinezs-projects.vercel.app` and `mmw-v2-git-<branch>-anton-martinezs-projects.vercel.app` (Vercel team `anton-martinezs-projects`).
- Production and local keep a static Better Auth `baseURL`. Only previews use the dynamic form, so production auth behaviour does not change.
- Previews keep `images.unoptimized` (DECISIONS "TMDB images bypass Vercel image optimization; previews do not optimize images"): the Hobby transformation allowance is shared with production. The DECISIONS entry's "revisit when previews get their own database" is answered: still off.
- Preview gets its own `BETTER_AUTH_SECRET` and `CRON_SECRET`, so a production session cookie or VIP cookie is not valid on a preview and the other way round. `VIP_CODE` may stay the same.
- Emails on previews still go through Resend. Scrubbed accounts have `@mmw.test` addresses and are already verified, so nothing is sent to them unless someone asks for a reset; a fresh sign-up on a preview gets a real verification email at the address typed.

### Migration strategy

`vercel.json` today migrates only when `VERCEL_ENV=production`. It becomes a script, `scripts/db/vercel-migrate.mjs`, run before `pnpm build`:

- `production`: `prisma migrate deploy`, as today. A failure fails the deploy.
- `preview`: migrate only if `DIRECT_URL` **and** `DATABASE_URL` point at the dev project (allowlist: their host or user contains the dev project ref `vjkzulimoxwldqdeyhlk`). If either points at the production ref `klqkextpvzmukkmlceai`, or at anything not on the allowlist, the build **fails** with a message saying the Preview env vars are wrong. A failed preview migration fails the preview build.
- anything else (local `pnpm build`, CI): do nothing.

A second guard runs at runtime: `src/lib/db.ts` throws on startup when `VERCEL_ENV=preview` and `DATABASE_URL` contains the production ref. Today Preview env vars on Vercel are probably the production ones, so this stops a preview from ever writing to production if the Preview vars are missing or wrong.

Known catch: open branches share one dev database. A branch's migration stays applied after the branch is abandoned or rewritten, and an older preview can then run against a newer schema. The fix is to refresh the dev database from production (it brings production's `_prisma_migrations` with it), then redeploy the preview. This is documented, not automated.

## Rules touched

- CLAUDE.md: never run `db:migrate:deploy` against production by hand; production migrates itself on the Vercel production build. Unchanged for production.
- DECISIONS "Production migrations belong on the Vercel production build": previews now migrate too, but only the dev database. Update the entry.
- DECISIONS "Prisma: `DATABASE_URL` vs `DIRECT_URL`" and CONVENTIONS local database section: the refresh script gains a second target.
- CLAUDE.md: do not reset or scrub a database unless the user asks. The dev refresh resets only `mmw-v2-dev`, and only when run by hand with an explicit flag.
- DECISIONS Google sign-in VIP gate: unchanged in production; Google is not offered on previews at all.
- New env vars go in `src/env.ts`, `tests/env.ts` and CI together. This plan adds none to the schema (it uses `VERCEL_ENV` / `VERCEL_BRANCH_URL`, which Vercel sets); if the implementer finds one is needed, all three places.

## Changes

1. **Better Auth base URL on previews** (`src/lib/auth.ts`). When `process.env.VERCEL_ENV === 'preview'`, `baseURL` is `{ allowedHosts: ['mmw-v2-*-anton-martinezs-projects.vercel.app'], fallback: env.NEXT_PUBLIC_APP_URL, protocol: 'https' }`; otherwise `env.NEXT_PUBLIC_APP_URL` as today. Keep the host pattern and the preview check in a small exported helper so it can be unit-tested. `auth-client.ts` stays without a `baseURL` (it uses the page's origin).
2. **No Google on previews** (`src/lib/auth.ts`, `src/app/(auth)/sign-in/page.tsx`, `src/app/(auth)/sign-up/sign-up-form.tsx`). On previews, `socialProviders.google` is left out, so the endpoint refuses too. The sign-in page and sign-up form hide `GoogleButton` and `AuthDivider` when `NEXT_PUBLIC_VERCEL_ENV === 'preview'` (already exposed in `next.config.ts`). Update `sign-up-form.test.tsx` if it asserts the button.
3. **App URL on previews** (`next.config.ts`). On previews, `NEXT_PUBLIC_APP_URL` is inlined as `https://${VERCEL_BRANCH_URL}` (fall back to `VERCEL_URL`), so Telegram buttons (`list-notifications.ts`, `imdb-lta-batches.ts`) and the Better Auth fallback point at the preview. Production and local keep the env value.
4. **Runtime guard** (`src/lib/db.ts`). Throw at module load when `VERCEL_ENV === 'preview'` and `DATABASE_URL` contains `klqkextpvzmukkmlceai`. The prod ref lives in one exported constant shared with step 5.
5. **Build-time migration script** (`scripts/db/vercel-migrate.mjs`, `vercel.json`). As in "Migration strategy". `buildCommand` becomes `node scripts/db/vercel-migrate.mjs && pnpm build`. The dev project ref `vjkzulimoxwldqdeyhlk` is a constant shared with step 4 and step 6. Until the user sets the Preview env vars, Preview `DATABASE_URL` is probably production's, so this PR's own preview build will fail on the guard: that is intended and is called out in the PR body. Make sure `knip` accepts the script.
6. **Refresh the dev database** (`scripts/db/refresh-dev-db.ps1`). Add an opt-in `-Target preview` mode: source is the prod `DIRECT_URL` (same as today), target is `DIRECT_URL` read from `.env.preview` (gitignored, written by hand). It refuses unless that target's host or user contains the dev project ref, and refuses the production ref. Then restore and run `scrub-dev-db.sql` exactly as the local mode does. The default (local) mode is unchanged. Check `.gitignore` covers `.env.preview`.
7. **Docs and setup checklist** (see Docs). Include the one-time setup the user does by hand, in order:
   1. Supabase project `mmw-v2-dev` (free, `sa-east-1`, ref `vjkzulimoxwldqdeyhlk`) already exists, created 2026-12-20.
   2. Create a public storage bucket with the same name as production's and an S3 access key for it.
   3. Recreate the Realtime publication for the tables production publishes (the implementer lists them: the Realtime setup is not in `prisma/migrations`).
   4. Run `refresh-dev-db.ps1 -Target preview`.
   5. Create a private Telegram test group with the bot; note its chat id.
   6. In Vercel, Preview scope only: `DATABASE_URL`, `DIRECT_URL` (dev project poolers), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_URL`, `TELEGRAM_CHAT_ID`, `TELEGRAM_LTA_CHAT_ID`, `BETTER_AUTH_SECRET`, `CRON_SECRET`. Remove any Preview values that are copies of production's.
   7. Redeploy a preview and sign in as a scrubbed user.

## Tests

Tests first (one per rule, written and seen failing before the code):

- `preview uses dynamic base URL limited to this project's preview hosts`, and `production and local keep the static base URL` (auth helper).
- `preview has no Google provider` / `production keeps Google`.
- `db guard refuses the production database on a preview` / `allows it in production`.
- `vercel-migrate`: runs `migrate deploy` in production; on preview refuses a production URL, refuses an unknown host, migrates the dev ref, does nothing elsewhere. Test the decision function, not Prisma itself.
- Sign-in / sign-up: Google button hidden when `NEXT_PUBLIC_VERCEL_ENV` is `preview`.

No integration tests: no Prisma queries change.

## Docs

- **DECISIONS:** new entry "Previews run on their own Supabase project" (why, the guards, Google hidden, Telegram test group, rejected: Supabase branching (needs a paid plan, about $0.013/hour per branch, and starts from Supabase migrations, not a prod copy), sharing the production database, `oAuthProxy` for Google). Update "Production migrations belong on the Vercel production build" (previews migrate the dev database only) and "TMDB images… previews do not optimize images" (still off; the revisit is answered).
- **CONVENTIONS:** env section (Preview-scoped vars, `.env.preview`), local database section (the `-Target preview` refresh), migrations section (preview builds migrate the dev database; the drift fix).
- **ARCHITECTURE:** auth line (dynamic base URL on previews, no Google there); the images-on-previews line.
- **CLAUDE.md "Easy to get wrong":** one line: previews use `mmw-v2-dev`, never production; Preview env vars must point there or the build/runtime guards fail.

## Out of scope

- Moving local development to Supabase.
- Supabase branching or one database per preview.
- Google sign-in on any preview URL.
- Turning image optimization on for previews.
- Creating the bucket, Telegram group or Vercel env vars: the user does those (the checklist in step 7), since they involve secrets.
