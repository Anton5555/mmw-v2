# Dónde verla on IMDB LTA Revisar cards

**Goal:** on `/imdb-lta/rate` (Revisar), cards in **Quiero ver** and **No vistas** show compact "Dónde verla" logos, so a member sees where to watch a movie they haven't seen yet. The detail sheet and page already show the full section and stay as they are.

**Decisions (user):**
- Tabs: Quiero ver and No vistas only. Por votar and Ya puntuadas are unchanged.
- Kinds: subscription, free and free-with-ads (same rule as ¿Qué veo hoy?). Rent is not shown on the card. A movie with only rent shows "Ver dónde alquilarla", linking to its detail. A movie with no stored row for the member's country shows nothing.

**Rules touched:** IMDB LTA score visibility, which is not affected: no scores, counts or rankings are read. The member's country is `User.watchCountry`, null = AR. Authenticate in the page.

**Changes:**
- `src/lib/api/watch-providers.ts`: a batch loader `getWatchBadgesForCurrentUser(movieIds)`, one query.
- `rate/page.tsx`: loads badges only for those two filters.
- `rating-page-client.tsx`: `WatchBadgeRow`.

**Tests:** loader unit tests; component tests per tab, plus "+N" and rent-only.

**Out of scope:** Mis servicios highlighting (needs #144); Por votar and Ya puntuadas.
