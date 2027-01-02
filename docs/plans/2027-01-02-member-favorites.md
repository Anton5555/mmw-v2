# Mi podio: all-time favourites on the member profile

## Goal

Members pick their three favourite movies of all time, in order ("Podio"), plus up to five runners-up ("Casi entran"). Each podium movie can carry a short note. It shows at the top of `/miembro/[slug]` and is edited at `/mi-podio`. The ranked three, the notes and the runners-up are what set it apart from Letterboxd's four favourites.

## Answers and assumptions

Answered by the user:

- 3 + 5, ranked podium.
- Moving a movie into a full podium pushes the last one out to the top of "Casi entran". Nothing is lost.
- Built in its own worktree, from `master`. Browser test in the built-in browser.

Assumed:

- Any signed-in member sees any member's favourites, at any time. No seasons, no publish step. A podium with one or two movies shows as it is.
- The runners-up are ordered too. A movie is in one of the two lists, never both.
- Notes are optional, plain text, 140 characters at most, podium only. A movie that leaves the podium for "Casi entran" keeps its note in the database, and only its owner's editor gets it back when the movie returns. It is never sent to another member while hidden. Removing the movie deletes it.
- A full "Casi entran" refuses a movie coming down from the podium, as full lists do in Top del Año.
- Favourites do not mark a movie "La vi" and give no MAM or Top del Año points.
- A movie in the viewer's own favourites leaves their "De sus elegidas, te faltan": the docs already drop movies picked anywhere. "Coinciden en" does not change.
- Empty: your own profile shows a short invitation with a link; others see nothing.

## Rules touched

- BUSINESS_LOGIC "Perfil de miembro": section order, and the "Te faltan" rule. MAM, Top del Año and IMDB LTA points are never reused.
- CLAUDE.md: `requireSession()` before any read in the page; `serverAction` + `AppError` + `runAction`; no `useMemo`/`useCallback`/`memo`; Spanish copy (voseo).
- CONVENTIONS: a new table enables RLS in its migration, with no grants and no `FORCE`.
- A member changes only their own rows: `userId` comes from the session, never from input.

## Changes

1. **Schema** (`prisma/schema.prisma`, migration `add_member_favorites`)
   - Enum `MemberFavoriteList { PODIUM RUNNER_UP }`.
   - `MemberFavorite`: `id`, `userId`, `movieId`, `list`, `position` (1-based), `note String?`, `createdAt`; cascade from `User` and `Movie`; `@@unique([userId, movieId])`, `@@index([movieId])`. Relations on `User` and `Movie`.
   - Create with `pnpm db:migrate:create`, add `ALTER TABLE "MemberFavorite" ENABLE ROW LEVEL SECURITY;`, review the SQL, then deploy to the local database only.
2. **Validation** (`src/lib/validations/favorites.ts`): `placeFavorite` (`movieId`, `list`, `position` 1-5), `removeFavorite` (`movieId`), `setFavoriteNote` (`movieId`, `note` trimmed, max 140, empty becomes null).
3. **Data** (`src/lib/api/member-favorites.ts`)
   - `placeFavorite`, `removeFavorite`, `setFavoriteNote`. Each runs in a transaction that first locks the member's `user` row (`FOR NO KEY UPDATE`, as `lockMember` in `year-top-submission.ts`), then renumbers positions 1..n.
   - `placeFavorite` covers add, reorder and move between lists; `position` is clamped to the list's limit. A full podium bumps its last movie to position 1 of "Casi entran". If that would make six runners-up (a new movie with both lists full), it refuses with an `AppError`.
   - `setFavoriteNote` only works on the member's own podium movies.
   - `getMemberFavorites(userId)`: cached (`favorites:<userId>` tag, `cacheLife('hours')`), public shape: no `note` on runners-up.
   - `getMyFavorites(userId)`: uncached, for the editor.
4. **Actions** (`src/lib/actions/favorites/`: `place-favorite.ts`, `remove-favorite.ts`, `set-favorite-note.ts`): `requireUser()`, Zod parse, then `updateTag('favorites:<session user id>')`.
5. **Shared drag parts** (`src/components/year-tops/pick-row.tsx`, `drop-zone.tsx`): reuse them for the new editor by making their zone and origin types generic. Top del Año must behave exactly as before. If that takes more than type and prop changes, stop and report.
6. **Editor** (`src/app/(authed)/mi-podio/page.tsx`, `src/components/favorites/favorites-editor.tsx`, `favorites-dnd.ts`)
   - Two sections, "Podio" (n/3) and "Casi entran" (n/5), each with `MovieSearch` while it has room. Movies in either list are excluded from both searches.
   - Rows with grip, arrows, X, and a button to change list ("Al podio" adds at the end, or takes third place when full; "A Casi entran"). Buttons do everything drag does.
   - A note field under each podium row with a character count, saved on blur or Enter.
   - Saved as you edit, with `useOptimistic`, as in `my-top-editor.tsx`.
   - A skeleton fallback, the breadcrumb label "Mi podio", and a "Ver mi perfil" link.
7. **Profile** (`src/app/(authed)/miembro/[slug]/page.tsx`, `_components/member-favorites.tsx`)
   - Section under the header, above "Vos y {name}". From `sm` up, #1 is larger in the middle with #2 left and #3 right; on phones, #1 on top with #2 and #3 below. DOM order stays 1, 2, 3. Notes show under each poster; "Casi entran" is a smaller `PosterRow`.
   - Posters link to `/mam/movie/[id]` when the movie has MAM picks, else `/year-tops/movie/[id]`.
   - Own profile: "Editar" link, or the invitation when empty. The general "Todavía no hay nada tuyo por acá" text does not show when there are favourites.
8. **Te faltan** (`src/lib/api/member-common.ts`): add the viewer's favourites to `getOwnPickedMovieIds`.
9. **Palette** (`src/lib/palette-commands.ts`): "Mi podio" shortcut next to "Mi Top del Año".

## Tests

Tests first, one per rule:

- Integration (`src/lib/api/member-favorites.integration.test.ts`): podium holds 3; a move into a full podium sends the last one to the top of "Casi entran"; "Casi entran" refuses a sixth; both lists full refuses a new movie; a movie is never in both lists; positions stay 1..n after move and remove; two saves at once keep limits and positions; a member cannot change another's rows; the public read has no runner-up note; a note is refused outside the podium.
- Add to `member-common` integration tests: the viewer's favourite leaves "Te faltan".

Then:

- `favorites-dnd.test.ts`: drop planning and the optimistic bump match the server.
- Action tests: no session is refused, invalid input is refused.
- `member-favorites.test.tsx`: order, notes, empty own profile against empty other profile.
- Existing `pick-dnd` tests pass unchanged.

## Browser test

Built-in browser, local database only, with `userN@mmw.test` accounts:

- Fill the podium and runners-up by search (movies already in the database, no import), reorder by button and by drag, move one into the full podium, write and clear a note, remove one, reload.
- Refusals: "Casi entran" full.
- Profile as owner and as another member, empty and filled, also at phone width.
- Nearby: Top del Año editor drag and buttons (if no season is open locally, report it as not tested), a profile's "Vos y {name}", Ctrl+K shortcut.
- Remove the favourites created.

## Docs

- `docs/BUSINESS_LOGIC.md`: "Mi podio" rules in "Perfil de miembro", the new section order, the "Te faltan" line, the palette shortcuts.
- `docs/DECISIONS.md`: why 3 + 5 and why a separate table; rejected: 4 or 5 favourites, reusing MAM top picks or a `List`.
- `docs/ARCHITECTURE.md`: route and table in the feature map.

## CI time

One integration file and three small unit files, no dependency or job. Keep the integration file to one shared setup. Expected cost is a few seconds in jobs that already run; compare with a recent `master` run after opening the PR.

## Out of scope

- The `/miembros` directory, "Coinciden en", a club-wide podium page, suggestions from MAM picks, home page or Telegram posts.
