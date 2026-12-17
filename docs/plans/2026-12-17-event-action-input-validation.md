# Zod-parse the Calendario event actions

**Goal:** `createEventAction`, `updateEventAction` and `deleteEventAction` trust their arguments today. CONVENTIONS says "Keep server actions authenticated and Zod-parsed". Parse every argument, ids included, so a forged call gets `{ ok: false, error: 'Los datos enviados no son válidos' }` and never reaches Prisma.

**Decisions:**
- The board actions are out of scope: the user decided to delete the board entirely (separate session/PR).
- Parse inside the `serverAction` closure, right after `requireUser()`, so unauthenticated callers still get `No autorizado` first.
- Ids: `z.string().min(1)` (event ids are `randomUUID()` today, but older rows may not be UUIDs; do not tighten to `.uuid()`).
- Use the parsed values (not the raw input) for every Prisma call.

**Rules touched:** CONVENTIONS "Keep server actions authenticated and Zod-parsed"; `ZodError` → `Los datos enviados no son válidos` (`src/lib/errors.ts`); only the creator can update/delete an event (unchanged).

**Changes:**
1. `src/lib/validations/events.ts`: add `eventIdSchema = z.string().min(1)`.
2. `create-event.ts`: `const data = createEventSchema.parse(input)` after `requireUser()`; build the Prisma data from `data`.
3. `update-event.ts`: parse `eventId` with `eventIdSchema` and `input` with `updateEventSchema` after `requireUser()`; use both.
4. `delete-event.ts`: parse `eventId` with `eventIdSchema` after `requireUser()`.

**Tests:** in `create-event.test.ts` and `event-mutations.test.ts`, one test per action that an invalid input (empty title / month 13 / empty or non-string id) returns `{ ok: false, error: 'Los datos enviados no son válidos' }` and does not call Prisma. Existing tests keep passing.

**Docs:** none (the rule is already in CONVENTIONS).

**Out of scope:** board actions (being deleted), other action folders.
