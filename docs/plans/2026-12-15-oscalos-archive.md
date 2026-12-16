# Oscalos archive (past editions)

**Status:** approved 2026-12-15, built. **Size: Large** (no schema change, but it touches Oscalos ballots and results visibility, which the `/feature` skill lists as always Large).

## Goal

Members can look back at every past Oscalos edition: the winner of each category, how many people got it right, the final leaderboard, and each member's ballot with hits and misses. Today `/oscars/*` only knows the active edition.

## Decisions

- **Per-member ballots (user's answer):** yes. On a past edition, clicking a leaderboard row shows that member's picks with each hit marked.
- **What counts as "past" (the visibility rule):** an edition is in the archive when its ceremony is over: `ceremonyDate` is set and in the past, **or** the edition is inactive with no `ceremonyDate`; and it has at least one ballot. *Tightened after review: Oscalos setup creates draft editions as inactive with a future date, which must stay open and out of the archive.* Ballots of an edition whose ceremony has not happened are never shown per member, anywhere. That keeps DECISIONS "Oscar ballots are one-shot" meaningful (late voters cannot copy others).
- **Editions with no winners yet:** listed with **"Sin resultados cargados"**; their page shows ballots-submitted count and no leaderboard. An edition with some winners shows partial results (`OscarBallot.score` is already recomputed on each winner set).
- **Routes:** `/oscars/archivo` (index) and `/oscars/archivo/[year]` (edition). Year in the URL because `OscarEdition.year` is unique and readable. The active edition, once its ceremony has passed, appears in both the archive and `/oscars/results`; that is fine.
- **Ballot detail UI:** an inline expanding row on desktop and a bottom sheet on mobile, driven by a nuqs param `miembro=<userId>` so a link to someone's ballot is shareable. Assumption: userId in the param, not a slug, so this plan does not wait on the profile plan's `User.slug`; switch to the slug if the profile ships first.
- **Leaderboard:** reuse `getOscarLeaderboard` (ties share a rank). Score shown as **"{score}/{categoriesWithWinner}"**.
- **Category stats:** per category, the winner (nominee name + film) and **"Acertaron {n} de {ballots}"**; tap to see who (names). After the ceremony that is not sensitive.

## Rules touched

- BUSINESS_LOGIC "Oscalos": one ballot per user per edition; score written by `set-winners.ts`; ties share a rank; ballots not editable.
- DECISIONS "Oscar ballots are one-shot": per-member picks only after the ceremony.
- CLAUDE.md: authenticate in every page/action; admin checks use `'admin'` (not needed here: the archive is member-facing and read-only).

## Changes

No schema change. No migration.

1. **Data access** — `src/lib/api/oscars.ts` (extend) or `src/lib/api/oscars-archive.ts` (new; prefer new to keep the active-edition file focused):
   - `isEditionClosed(edition, now)`: pure rule from Decisions. Unit-tested; the only place the rule lives.
   - `getArchivedEditions(): Promise<{ year, ceremonyDate, ballots, categories, categoriesWithWinner, winner: { name, score } | null }[]>` — every edition that `isEditionClosed`, newest first. `'use cache'`, `cacheTag('oscars')`, `cacheLife('hours')`. The time check runs on the cached data with `now` passed by the page (keep `new Date()` out of the cached function, or the "closed" flag freezes in cache). Simplest: the cached function returns all editions with `ceremonyDate`/`isActive`; the page filters with `isEditionClosed(edition, new Date())`.
   - `getEditionArchive(year): Promise<{ edition, categories: { id, name, winner, nominees, hits, hitUserIds }[], leaderboard, ballots: { userId, userName, userImage, picks: { categoryId, nomineeId }[] }[] } | null>` — `'use cache'`, `cacheTag('oscars', \`oscars:${year}\`)`. One query for categories+nominees, one for ballots+picks (club size: ~20 ballots × ~24 categories), joined in memory. The page refuses to render ballots when `!isEditionClosed(edition, now)` (notFound for the per-member part; the index never links it).
2. **Cache invalidation** — `src/lib/actions/oscars/set-winners.ts`, `src/lib/actions/oscars/submit-ballot.ts`: add `updateTag('oscars')` next to the existing `revalidatePath` calls. Check whether feature 2 (Oscalos 2027 admin setup, other session) adds edition create/activate actions; those must call `updateTag('oscars')` too. Leave a note in its PR or the shared notes if it lands first.
3. **Pages** — `src/app/(authed)/oscars/archivo/page.tsx`, `src/app/(authed)/oscars/archivo/[year]/page.tsx` (+ `_components/`):
   - Both: session read inside Suspense (`getCurrentSession`, redirect to `/api/auth/clear-session` when missing), like `results/page.tsx`.
   - Index: title **"Ediciones anteriores"**, one card per edition: **"Oscalos {year}"**, **"Ganó {name} con {score}/{total}"** (or **"Empate: {names}"**), **"{n} boletas"**. Empty: **"Todavía no hay ediciones terminadas."**
   - Edition page: title **"Oscalos {year}"**, `TabNav` with **"Tabla"** and **"Categorías"** (nuqs `vista`).
     - Tabla: leaderboard; your own row highlighted; click/tap opens the ballot (**"Boleta de {name}"**), each category with the pick, ✓ / ✗, and the winner when missed (**"Ganó: {winner}"**).
     - Categorías: winner per category + **"Acertaron {n} de {ballots}"**; expand for names. Category with no winner: **"Sin ganador cargado"**.
   - `[year]` not a number, or no such edition, or edition not closed → `notFound()`.
4. **Entry points** — `/oscars/results/page.tsx` and `/oscars/page.tsx`: a link **"Ediciones anteriores"** (to `/oscars/archivo`) when `getArchivedEditions` has entries other than the active one. Also show it when there is no active edition: today that state says "No hay edición activa" and is a dead end; add the link there.
5. **Docs:** BUSINESS_LOGIC "Oscalos" gains the archive and the "closed edition" rule; ARCHITECTURE feature map row for Oscalos lists the new routes.

## Tests

Tests first (product rules):

- `an edition is closed once its ceremony has passed or it is no longer active` (unit, `isEditionClosed`: future date + active = open; past date = closed; inactive without date = closed; active without date = open).
- `per-member ballots are not shown for an edition that is still open` (page/loader test: an active edition with a future ceremony returns no `ballots` to the client and `/oscars/archivo/[year]` is notFound).
- `archive leaderboard ties share a rank` (reuse the existing leaderboard test pattern with a tie).

Other tests:

- `oscars-archive.integration.test.ts`: hits per category match the ballots; an edition with no winners has `categoriesWithWinner = 0` and no winner; ballots join to picks correctly.
- `set-winners.test.ts` / `submit-ballot.test.ts` (extend): `updateTag('oscars')` called on success, not on failure.

## Docs

BUSINESS_LOGIC, ARCHITECTURE (step 5).

## Out of scope

- Editing past editions, winners or ballots (admin tools stay on `/oscars/admin`, active edition only).
- Cross-edition stats ("most wins overall"); the member profile plan shows each member's score per edition.
- Live updates (Realtime) on archive pages: past editions do not change.

## Overlap with other work

- **Feature 2, Oscalos 2027 admin setup** (other session): creating 2027 and deactivating 2026 is exactly what moves 2026 into the archive. Nothing here depends on how it is built, as long as edition writes call `updateTag('oscars')`.
- **Member profile** (`2026-12-15-member-profile.md`): its Oscalos section links to `/oscars/archivo/[year]?miembro=<userId>`.
