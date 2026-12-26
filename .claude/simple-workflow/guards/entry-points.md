# Guard: server entry points

Check that every server entry point the diff adds or changes can't be called by the wrong person.

## What counts

- Any exported async function in a file that starts with `'use server'`: mostly `src/lib/actions/**`, also files such as `src/app/(auth)/sign-up/actions.ts`.
- Any exported `GET`/`POST`/`PUT`/`PATCH`/`DELETE` in `src/app/api/**/route.ts`.

## How auth is checked here

- **Session:** `requireUser()` from `@/lib/auth-guards`, called inside the action, or `auth.api.getSession({ headers: await headers() })` / `getCurrentSession()` from `@/lib/get-session` with a stop when there is none. The `serverAction` wrapper does not authenticate.
- **Admin role:** `requireAdmin()` from `@/lib/auth-guards`, or `session.user.role === 'admin'` (lowercase, the Better Auth string). `'ADMIN'` or the Prisma `UserRole` enum is a bug here.
- **Validation:** a Zod schema, usually from `src/lib/validations/**`, parsed before use.

## Rules

For each entry point the diff adds or changes:

1. **Authenticates itself.** It gets the session inside the function, as above. `src/proxy.ts` only checks that a cookie exists, so it does not count. A helper not listed above counts only if you read it and it does this.
2. **Checks the right role.** Admin-only work uses the admin check above. Otherwise a member may only read or change their own rows: the query is scoped by `session.user.id`, not by an id taken from the input.
3. **Validates input on the server.** Arguments from the client are parsed with a Zod schema before use. A TypeScript type alone is not validation.
4. **Does not leak hidden data.** IMDB LTA scores, rating counts and rankings are not returned to members before `RATING_CLOSED`, and the Estadísticas data (`src/lib/api/imdb-lta-dashboard.ts`) never contains group scores, counts or rankings. Flag any changed entry point that returns these without checking phase or admin role.

## Exceptions

Fine without a session:

- `src/app/api/auth/**` (Better Auth).
- The sign-up action, which is VIP-gated in `src/lib/vip.ts`. Check it still calls that.
- Cron routes (`src/app/api/cron/**`), which must instead compare `Authorization: Bearer <CRON_SECRET>` and reject otherwise.
