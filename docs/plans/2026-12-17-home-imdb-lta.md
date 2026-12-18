# IMDB LTA section on the home page

**Goal:** The club mostly uses `/home` right now. Show an IMDB LTA section there: when a lote is open, link to it with its posters and the member's own progress; otherwise a teaser card that leads to IMDB LTA.

**Decisions (user):**
- Placement: full width, right after the lists carousel.
- Open lote (phase `RATING_OPEN` and an `OPEN` batch): "Lote #N", the lote's posters, "Votaste X de N" (rated or marked no vista, same as the lote deck), "Votar el lote" → `/imdb-lta/lote`; when finished, "Ya votaste este lote" + "Ver Revisar" → `/imdb-lta/rate`.
- Any other state: a static teaser card, "Ir a IMDB LTA" → `/imdb-lta` (which redirects by phase).

**Rules touched:** IMDB LTA scores, averages and rating counts are hidden from members until `RATING_CLOSED` (BUSINESS_LOGIC "What members see during the season", DECISIONS "Hide group scores until the rating phase closes"). The section shows only the member's own done count; nothing about other members or scores.

**Changes:**
1. `src/lib/api/imdb-lta-batches.ts`: `getOpenBatchHomeSummary(userId)` reuses `getOpenBatch()` plus two light `findMany` selects (ratings, skips) on the lote's movies; pure helper `countDoneMovies`.
2. `src/app/(authed)/home/_components/imdb-lta-home.tsx`: `ImdbLtaHome` server component and skeleton.
3. `src/app/(authed)/home/page.tsx`: render it after the carousel.

**Tests:** unit tests for `countDoneMovies` in `imdb-lta-batches.test.ts`.

**Docs:** BUSINESS_LOGIC gets a line describing the home section.

**Out of scope:** phase-aware content when there is no open lote (user chose a static teaser); Quiero ver posters; ranking preview.
