# Batch 3: Top del Año 2026, Oscalos setup, IMDB LTA recap

Three features, built one after another, **one PR each**, in this order: Top del Año (needed first, members submit in late December), Oscalos setup (nominations come out in January), LTA recap (after the season closes). File-level steps are filled in from the code map before each build; the decisions below are what the user approved.

---

## A. Top del Año 2026 in the app

### Goal
Members submit their year list in the app instead of a CSV/JSON import: **Top 10** (ranked), **Mejor vista** (one movie seen this year, any release year, optional), **Peores** (1–3, ranked). Same shape as the 2025 import (33 members).

### Decisions
- **User:** members see only their own list while submissions are open. After an admin publishes, the year's pages fill in like past years.
- **User:** no release-year check on the Top 10.
- **Schema:** new `YearTopSeason` (`year` unique, `status` `OPEN` | `CLOSED` | `PUBLISHED`, `closesAt` optional soft deadline, `openedAt`, `closedAt`, `publishedAt`). Migration `year_top_season`. Years with no season row (2022–2025) count as published.
- Picks are saved straight into `YearTopPick` as the member edits. Community pages and available years only include a year with no season row or a `PUBLISHED` one, so unpublished picks never leak. `YearTopMovieStats` for the year is computed only on publish.
- Points are the existing rule (BUSINESS_LOGIC "Year tops"): rank 1 of Top 10 and of Peores = 2 points (`isTopPosition`), every other pick = 1.
- A member without a `YearTopParticipant` gets one on first save, linked by `userId` (slug from their name; if their `MamParticipant` slug is free, reuse it).
- **Member page** `/year-tops/mi-top` (linked from `/year-tops` while a season is OPEN or CLOSED): three sections, movie search reusing the existing picker (TMDB/IMDb id → `findOrCreateMovieByImdbId`), reorder with up/down buttons, autosave per change. Shows "Completo" once the Top 10 has 10 movies. The same movie cannot be in Top 10 and Peores. It can be both in Top 10 and Mejor vista.
- Edits allowed while `OPEN`, and after `closesAt` until an admin closes (soft deadline, like nominación extra). `CLOSED` and `PUBLISHED` are read-only for members.
- **Admin** (section on `/year-tops`, admins only): open a season for a year (default: the current year), set or clear the deadline, close, reopen (from `CLOSED` only), publish (from `CLOSED` only; computes stats in one transaction). While open, the admin sees who has a complete list, an incomplete one or none. Names and counts only, never picks.
- No Telegram messages in this PR (assumed; easy to add later).

- **User (added at approval): drafts.** Open 2026 right away so members can save movies as they watch them and don't have to keep a note somewhere else. Each member has a private **Borrador** for the year: any number of movies, unranked, never counted and never shown to anyone else (admins included). From the Borrador a movie can be moved to Top 10, Mejor vista or Peores in one tap. Removing it from a pick list leaves it in the Borrador. New model `YearTopDraft` (`userId`, `year`, `movieId`, `createdAt`, unique on `userId + year + movieId`), in the same `year_top_season` migration. Drafts can be edited while the season is `OPEN` or `CLOSED`, because they are only notes. After `PUBLISHED`, the year's drafts stay visible to their owner, read-only.
- Picker: reuse `src/components/movie-search.tsx` (`MovieSearch`: internal search plus IMDb-id import through `lookupMovieAction`), as the collaborative lists do.
- Remove the leftover debug `fetch('http://127.0.0.1:7242/...')` in the catch of `getYearTopMovies` (`src/lib/api/year-top.ts`, around line 185).
- Year-top cached reads get `cacheTag('year-tops')`. Publish calls `updateTag('year-tops')`.

### Rules touched
BUSINESS_LOGIC "Year tops" (points, `best-and-worst` is derived). CLAUDE.md admin string `admin`; actions authenticate and return `{ ok, error }`. Status changes are conditional on the current status (as in collaborative lists), so a stale click does nothing.

### Tests (first, one per rule)
Unpublished year hidden from community reads and available years. Publish computes stats with the 2/1 points. Only the owner can edit their picks, and only while OPEN. Top 10 max 10, Peores max 3, Mejor vista max 1. Same movie not in Top 10 and Peores. Admin-only status changes with the allowed transitions. Admin status list carries no picks.

---

## B. Oscalos 2027 admin setup

### Goal
An admin creates next year's edition from the app instead of `pnpm seed:oscars`.

### Decisions
- **User:** paste JSON in the same format as `data/oscars_2026.json` (film nominees with `imdb_id`, person nominees with `imdb_person_id` + `imdb_title_id`).
- New section on `/oscars/admin`: **Nueva edición**: year, ceremony date and time (entered in Argentina time, stored as UTC; the existing 3-hour submit cutoff and LA-time error message stay), paste box, **Vista previa**. The preview lists categories and nominees with the matched movie and poster per film, and flags anything TMDB could not match. **Guardar** creates the edition, categories (order = JSON order, slug and Spanish name from the same mapping the seed scripts use) and nominees in one transaction. Movies are created through `findOrCreateMovieByImdbId` before the transaction.
- A new edition is created **inactive**. **Activar** makes it the active one and deactivates the others, so the 2026 results stay visible until the admin switches.
- Re-importing (replace categories and nominees) is allowed only while the edition has **zero ballots**. After the first ballot the nominees are frozen (ballots are one-shot, DECISIONS).
- The ceremony date stays editable.
- Found while mapping: an active edition with zero categories lets the ballot form jump to the submit step, and `submitBallotAction` would accept an empty ballot. Guard both: the action refuses an edition with no categories (`{ ok: false, error }`), and `/oscars` shows "Todavía no están las nominaciones" instead of the form.
- Every action that creates, replaces, activates or edits an edition calls `updateTag('oscars')`, so the cached edition and categories (and the planned Oscalos archive) pick up the change.
- Movies are created through `findOrCreateMovieByImdbId`, which sets `tmdbId` (the seed scripts did not).

### Rules touched
BUSINESS_LOGIC "Oscalos" (one ballot per user per edition, every category required, 3-hour cutoff). DECISIONS "Oscar ballots are one-shot". Admin-only actions. `maxDuration = 60` on the admin page, because the TMDB lookups for about 120 nominees can exceed the default.

### Tests (first)
Admin-only. JSON validation errors are returned, not thrown. Creates inactive. Activar leaves exactly one active edition. Replace is refused once a ballot exists. Category order and slugs follow the JSON.

---

## C. IMDB LTA season recap

### Goal
A recap of the season once it is over: club highlights plus each member's personal "Wrapped", with a shareable image.

### Decisions
- **User:** comparisons with the club are allowed **on the recap only**. Estadísticas stays personal-only (DECISIONS "Estadísticas shows only personal stats" keeps applying to `/imdb-lta/stats`).
- Route `/imdb-lta/resumen`, tab **Resumen**, visible only in `RATING_CLOSED`. Other phases redirect to `/imdb-lta/lote`, like Ranking does.
- **Club section:** podium and top 10 from `listOfficialRanking` (same qualifying rule: 5+ ratings, released only), most watched (most ratings), most divisive (highest spread, 5+ ratings), the most-wanted "Quiero ver", and season totals (lotes, movies, ratings).
- **Your section:** how many you scored, your average vs the club average, your top 3, where you were furthest above and below the club (3 each), your nominations and where they finished, and your agreement with the club (mean absolute difference, shown as a phrase like "Bastante alineado").
- **Compartir:** downloads a PNG of your card with `html-to-image` (already a dependency). No server image generation.
- No schema change. Reads are per request (personal) except the club section, cached with a tag that the phase change invalidates.

### Rules touched
CLAUDE.md and DECISIONS: group scores hidden until `RATING_CLOSED`. The recap must check the phase on the server, not only hide the tab. DECISIONS gets a new entry: "The season recap compares with the club, after RATING_CLOSED only".

### Tests (first)
Recap refused (redirect, and the loader returns nothing) in every phase except `RATING_CLOSED`. Club highlights use only released, qualified movies. Personal stats never include another member's individual scores. Agreement math.

---

## Docs (all three)
BUSINESS_LOGIC: Year tops submission and publish, Oscalos setup, recap. DECISIONS: recap exception, year-top visibility until publish. ARCHITECTURE feature map rows.

## Out of scope
Telegram posts for year tops. Editing a published year. Oscar nominee editing after ballots exist. Server-rendered share images.
