# ¿Qué veo hoy?: strict services, IMDB LTA section, hide seen

**Status:** approved 2026-12-16. **Size: Large** (reads IMDB LTA batches and ratings, changes the availability rule shared with the MAM filter). No schema change.

## Goal

Follow-up to `2026-12-15-que-veo-hoy.md` (PR #144). On **¿Qué veo hoy?**:

1. A member who picked services only sees movies on **those** services.
2. A new section lists IMDB LTA movies from lotes that are already closed.
3. Movies the member has already seen are hidden by default.

## Decisions (user's answers, 2026-12-16)

- **Strict services.** With services picked, a movie qualifies only through one of the member's own providers, whatever the offer kind (`FLATRATE`, `FREE` or `ADS`). A free or ads offer on a provider they did not pick no longer counts. With no services picked, nothing changes: any `FLATRATE` / `FREE` / `ADS` offer in their country counts, and the nudge shows. Rent never counts. This replaces the "free is free" rule of the first plan.
  - `availabilityWhere` is shared, so the MAM filter **"En mis servicios"** gets the same strict rule. The two must not drift apart.
- **IMDB LTA section "De IMDB LTA".**
  - It shows movies whose batch state is `released`, with the same definition as `loadMovieBatchStates`: the movie appeared in at least one `CLOSED` batch and is not in the `OPEN` batch.
  - Movies only in the open lote and locked candidates are excluded.
  - Order: most recently closed batch first (by `ImdbLtaBatch.number` desc), then `position`.
  - The section shows no scores, rating counts or rankings. This keeps the score-visibility rule: scores stay hidden until `RATING_CLOSED`.
  - Movies already shown in "Del top MAM" or "De las listas" are not repeated.
- **"Seen" means** the movie is marked **La vi** (`MovieSeen`) **or** the member has an `ImdbLtaRating` for it. A movie marked "No vista" (`ImdbLtaSkip`) still shows.
- **Hiding seen movies applies to every section on `/que-veo`, by default.**
  - The switch is labelled **"Mostrar las que ya vi"**. Its nuqs param is `mostrarVistas`, boolean, default false.
  - The home card follows the default and hides seen movies.
  - The MAM grid keeps its own `ocultarVistas` behaviour. Only the definition used on `/que-veo` adds LTA ratings.

## Rules touched

- BUSINESS_LOGIC "Dónde verla" / "Mis servicios": the offer rule with services picked changes, both on `/que-veo` and in the MAM filter.
- BUSINESS_LOGIC IMDB LTA "Batches" (released / open / locked) and score visibility. The section lists movies only.
- Seen tracking (#141): seen marks are private. The member's seen ids come from the session user and are passed as an argument into cached functions. Never read the session inside `'use cache'`.
- CLAUDE.md: authenticate in every action, and actions return `{ ok, error }`.

## Changes

1. **`src/lib/api/watch-availability.ts`**
   - `offerWhere`: with scope `servicios` and `providerIds` non-empty, use `{ country, providerId: { in: providerIds }, kind: { in: AVAILABLE_KINDS } }`.
   - Update the unit tests: free on another provider no longer qualifies; free on a picked provider does.
   - The card's qualifying-provider logos must follow the same rule. Check where they are computed.
2. **LTA section.** Add `getQueVeoLtaSection(country, providerIds, scope, page, excludeIds)`, `'use cache'`, `cacheLife('minutes')`, or tag-based if batch rotation already tags something. It returns released LTA movies with the availability filter applied. `getQueVeoMovies` returns a third section, `lta`. The MAM and lists sections take precedence for duplicates. Paging: nuqs `paginaLta`, clamped like the others.
3. **Seen hiding.**
   - Add `getSeenOrRatedMovieIds(userId)`. It is the union of `getSeenMovieIds` and the member's own `ImdbLtaRating` movie ids, and it is only ever called with the session user's id.
   - The page passes the ids as `excludeMovieIds` into every section's query unless `mostrarVistas` is set.
   - Excluded ids are part of the cache key. If that makes keys too large, filter after the query, but then totals and paging must still be right. Prefer passing them into the `where`.
   - The `/home` card does the same.
4. **UI** (`src/app/(authed)/que-veo/page.tsx` + `_components/`):
   - The section title is **"De IMDB LTA"**, placed after "De las listas".
   - Add the switch **"Mostrar las que ya vi"**, reusing the `seen-filter-switch` component pattern.
   - "Elegí por mí" picks from all three sections.
   - The subtitle becomes "Películas del top MAM, de las listas y de IMDB LTA que podés ver en {país}{, en tus servicios}."
5. **Docs.** In BUSINESS_LOGIC "Dónde verla", "Mis servicios" and the `/que-veo` text: the strict rule, the LTA section, and the seen definition. In DECISIONS, amend "free is free" to say it was reversed on 2026-12-16 because members expect only their own services.

## Tests

Tests first (product rules):
- `with services picked, only those providers count, including free and ads` (unit `availabilityWhere`, plus integration).
- `with no services picked, any subscription, free or ads offer in the country counts` (stays green).
- `only released IMDB LTA movies appear: open-lote and locked candidates do not` (integration).
- `the IMDB LTA section returns no scores or rating counts` (unit, checking the returned shape).
- `movies marked La vi or rated in IMDB LTA are hidden by default; skipped (No vista) movies still show` (integration).
- `mostrarVistas shows seen movies again` (integration).
- `getSeenOrRatedMovieIds returns only the given user's ids` (integration, with two users).

## Out of scope

- Changing the MAM grid's `ocultarVistas` to count LTA ratings.
- Showing LTA averages or ranks anywhere new.
