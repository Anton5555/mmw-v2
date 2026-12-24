# List the nominación extra picks in the admin panel

**Goal:** admins can see, on `/imdb-lta/admin`, which movies were added through the nominación extra, who picked each one and when. Today the panel only shows a count.

**Decisions**
- The list goes inside the existing "Admin · Nominación extra" panel, under the usage count, titled "Películas sumadas", newest first.
- Each row: poster, title, year, who picked it, when (Argentina time). Tapping a row opens the usual movie sheet (`useOpenMovieSheet`).
- Shown while the window is open, expired or closed; not while inactive. Empty state: "Nadie sumó una película todavía."

**Rules touched**
- Admin only: the page already redirects anyone whose role is not `admin`. The data must not reach member pages.
- No scores, rating counts or rankings in the list.
- React Compiler is on: no `useMemo`, `useCallback` or `React.memo`.

**Changes**
1. `src/lib/api/imdb-lta-bonus.ts`: `listBonusNominations()` returns the `BONUS` rows with movie card fields, the nominator's name and `createdAt`, ordered by `createdAt` desc, then `id` desc.
2. `src/app/(authed)/imdb-lta/admin/page.tsx`: load it in the existing `Promise.all` and pass serializable rows to the panel.
3. `src/app/(authed)/imdb-lta/_components/imdb-lta-admin-bonus-panel.tsx`: render the list, with row styling like `imdb-lta-admin-nominations-overview.tsx`. Rows are real buttons.

**Tests:** in `src/lib/api/imdb-lta-bonus.integration.test.ts`: only `BONUS` rows come back (no `PHASE1`), with nominator and movie, newest first; empty when there are none.

**Docs:** one line in BUSINESS_LOGIC, "Nominación extra (bonus window)". No DECISIONS change.

**Out of scope:** removing or swapping a pick, marking extra picks in "Nominaciones del grupo", showing the list to members.
