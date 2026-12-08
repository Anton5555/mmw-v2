# Collaborative lists (listas abiertas)

## Goal

Today an admin creates a list in one go by pasting IMDb ids. The new flow lets an admin **start** a list with everything but the movies (optionally one example movie) and pick the member who **owns** it (usually whoever had the idea). While the list is open, members find movies with the same search IMDB LTA uses and add them. When the admin closes the list, the owner reviews it, adds or removes movies left out, and approves it. Only new lists get an owner; existing lists are untouched.

## Decisions

From the user (7 Dec 2026):

- **Open phase:** any member can add movies. Each person can remove only the movies they added. Admins can remove any.
- **No per-person limit** on additions.
- **Visibility:** open and closed lists show in Listas with a badge: **Abierta** (members can add) and **En revisión** (closed, waiting for the owner). Approved lists look like today's lists.
- **After close:** the owner adds/removes any movie and presses **Aprobar**. An admin can do the same as a fallback, and can **Reabrir** a closed list.

Assumptions (stated, not asked):

- New column `List.status` enum `ListStatus { OPEN, CLOSED, PUBLISHED }`, default `PUBLISHED`, so every existing list becomes `PUBLISHED` with no backfill.
- New nullable `List.ownerId` → `User.id` (`onDelete: SetNull`). Old lists keep `ownerId = null`. For new lists `createdBy` is filled with the owner's `name`, so `ListCard` ("Pedido por") and other readers keep working.
- New nullable `MovieList.addedById` → `User.id` (`onDelete: SetNull`) and `MovieList.addedAt DateTime @default(now())`. Old rows get `addedById = null`; batch-created rows set it to the admin. The detail page shows "Agregada por {name}" on open/closed lists.
- The admin create form keeps the batch path. It gets a choice: **Lista abierta** (new: movies optional, at most one example movie via the search) or **Lista completa** (today's IMDb-id paste, created as `PUBLISHED`). Both require choosing the owner with a user picker; free-text `createdBy` goes away from the form.
- For an open list the Letterboxd URL is optional (stored as `''`, the column stays non-null); the owner/admin is expected to add it later — **out of scope** to edit, so an admin fills it at creation or leaves it empty. Image stays required.
- Search reuses `searchNominationsAction` (DB typeahead) and `lookupMovieAction` (IMDb id → TMDB, creates the `Movie` row). Extract the typeahead UI from `NominationBuilder` into a shared `MovieSearch` component only if it does not change IMDB LTA behaviour; otherwise build a small list-specific one that calls the same actions.
- The movie search marks movies already in the list ("Ya está en la lista") and adding a duplicate is a no-op error, not a crash (`@@unique([movieId, listId])`).
- **Home spotlight** (`calculate-daily-recommendation.ts`) only picks `PUBLISHED` lists. **Movie detail "en listas"** (`getListsContainingMovie`) only shows `PUBLISHED` lists, so half-built lists don't leak into movie pages.
- Owner picker lists all users that are not banned, by name.
- No Telegram notifications.

## Rules touched

- CLAUDE.md: authenticate inside every server action; admin check uses the string `'admin'`; `User.role` is a string. Run `db:generate`, `db:migrate:create`, review SQL, `db:migrate:deploy` locally only.
- BUSINESS_LOGIC "User lists": creation is admin-only (still true; adding movies to an open list is new and member-level).
- DECISIONS: list cards put title, description and requester under the image (badge must not depend on hover).
- MAM / LTA / lists are separate games: list adds do not touch nominations or scores. Using `lookupMovieAction` only creates `Movie` rows.

## Permission matrix (the rule the tests pin)

| Action | OPEN | CLOSED | PUBLISHED |
| --- | --- | --- | --- |
| Add movie | any member | owner, admin | nobody |
| Remove movie | the member who added it, admin | owner, admin | nobody |
| Close | admin | — | — |
| Reopen | — | admin | — |
| Approve | — | owner, admin | — |

Old lists (`ownerId = null`, `PUBLISHED`) are read-only, as today.

## Changes

1. **Schema** (`prisma/schema.prisma`): add `enum ListStatus`, `List.status ListStatus @default(PUBLISHED)`, `List.ownerId String?` + relation `owner User?`, `MovieList.addedById String?` + relation `addedBy User?`, `MovieList.addedAt DateTime @default(now())`, back-relations on `User`. Index `List(status)`. Migration name: `collaborative_lists`. `pnpm db:generate`, `pnpm db:migrate:create collaborative_lists`, review SQL (must be additive only), `pnpm db:migrate:deploy` locally.
2. **Permission rules** (`src/lib/lists/permissions.ts`, pure functions): `canAddMovie`, `canRemoveMovie`, `canCloseList`, `canReopenList`, `canApproveList`, taking `{ status, ownerId }`, `{ userId, role }` and for remove the row's `addedById`. Admin = `role === 'admin'`.
3. **Data layer** (`src/lib/api/lists.ts`): `createOpenList` (no TMDB batch; optional one movie id), extend `createList` with `ownerId` + `addedById`, `addMovieToList`, `removeMovieFromList`, `setListStatus` (guards the allowed transitions OPEN→CLOSED, CLOSED→OPEN, CLOSED→PUBLISHED inside a conditional `updateMany` on the current status), `getListById` includes owner and status, `getListMovies` returns `addedBy` name/id per movie, `getListsContainingMovie` filters `PUBLISHED`. `getUsersForPicker` in `src/lib/api/users.ts`.
4. **Validation** (`src/lib/validations/lists.ts`): `createListFormSchema` becomes a discriminated union on `mode: 'open' | 'complete'` with `ownerId` required; `open` has optional `exampleMovieId`, optional letterboxdUrl; `complete` keeps the IMDb-id string. Schemas for add/remove (`listId`, `movieId` positive ints) and status change.
5. **Server actions** (`src/lib/actions/lists/`): update `create-list.ts`; new `add-list-movie.ts`, `remove-list-movie.ts`, `close-list.ts`, `reopen-list.ts`, `approve-list.ts`. Each: get session, load list, check the permission function, validate input with zod, call the data layer, `revalidatePath('/lists')` and `/lists/[id]`.
6. **Daily recommendation** (`src/lib/api/calculate-daily-recommendation.ts`): only `status: 'PUBLISHED'` lists.
7. **UI**:
   - `create-list-form.tsx`: mode toggle, owner `Select` (from `getUsersForPicker`, passed by the page), example movie via search in open mode.
   - `list-card.tsx`: badge **Abierta** / **En revisión** visible without hover.
   - `lists/[id]/page.tsx` + a client panel: on OPEN, an "Agregar película" search for members; on CLOSED, the same for owner/admin plus **Aprobar**; admin buttons **Cerrar lista** / **Reabrir**; remove button on movies the viewer may remove; "Agregada por {name}" on movies in OPEN/CLOSED lists. Status banner copy: OPEN "Lista abierta: sumá las películas que creas que van." CLOSED "Lista cerrada. {owner} la está revisando." Confirm dialog before Cerrar and Aprobar.
   - Search component (shared or list-specific, see Decisions).

## Tests

**Tests first** (write, run, see fail, then code):

- `src/lib/lists/permissions.test.ts`, one test per matrix cell group, named after the rule, e.g. "any member can add to an open list", "a member cannot remove a movie someone else added", "admin can remove any movie from an open list", "only owner or admin can add to a closed list", "nobody can add to a published list", "only admin can close", "owner can approve a closed list", "a member who is not the owner cannot approve", "old lists without owner are read-only".
- `src/lib/actions/lists/list-actions.test.ts`: each new action rejects without a session, rejects when the permission function says no, and validates input; `createListAction` still admin-only.

Also:

- `src/lib/api/lists.integration.test.ts`: status transitions (illegal ones change nothing), add duplicate is rejected cleanly, `addedById` recorded, `getListsContainingMovie` excludes non-published lists, migration default gives existing rows `PUBLISHED`.
- `calculate-daily-recommendation` / `daily-recommendation.test.ts`: open lists are not picked.

## Docs

- BUSINESS_LOGIC "User lists": the three statuses, the permission matrix, owner, which surfaces show only published lists.
- DECISIONS: "Collaborative lists" — why open lists, why removal is own-only, why old lists stay ownerless.

## Out of scope

- Editing list metadata (name, description, image, Letterboxd URL) after creation.
- Assigning owners to existing lists.
- Deleting lists, notifications, per-person limits, reordering movies.
