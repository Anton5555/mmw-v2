# Dónde verla on IMDB LTA Revisar cards

**Goal:** on `/imdb-lta/rate` (Revisar), cards in **Quiero ver** and **No vistas** show compact "Dónde verla" logos, so a member sees where to watch a movie they haven't seen yet. The detail sheet and page already show the full section and stay as they are.

**Decisions (user):**
- Tabs: Quiero ver and No vistas only. Por votar and Ya puntuadas are unchanged.
- Kinds: subscription, free and free-with-ads (same rule as ¿Qué veo hoy?). Rent is not shown on the card. A movie with only rent shows "Ver dónde alquilarla", linking to its detail. A movie with no stored row for the member's country shows nothing.

- Highlight (stacked on #144): the member's own services (`User.streamingProviderIds`) come first with a yellow ring and the title "En tus servicios: {nombre}", then a thin divider, then the other providers dimmed. The 5-logo cap and "+N" apply to the whole row, but the member's services are never cut. With no services, or none matching, the row looks as before. Only providers in `streamingProviderIds` are highlighted, not every one that counts as available in ¿Qué veo hoy?. The loader reads the member's services with `getUserWatchPrefs` (one `user` read, with the country) and adds `isMine` per provider.

- Detail section: `WatchProvidersSection` (movie page and sheet, every source) does the same per group (Suscripción, Gratis, Gratis con anuncios, Alquiler, rent included): the member's services first with the ring, then a thin divider and the others dimmed, the divider and dimming only when the group has both parts. `getWatchProvidersForCurrentUser` reads the services in its existing `user` read and returns `myProviderIds`. The ring, dimming and divider live in one shared `WatchLogoItems` (`src/components/movie/watch-logo-items.tsx`) used by both the card row and the section; the 5-cap and "+N" stay in the card.

**Rules touched:** IMDB LTA score visibility, which is not affected: no scores, counts or rankings are read. The member's country is `User.watchCountry`, null = AR. Authenticate in the page.

**Changes:**
- `src/lib/api/watch-providers.ts`: a batch loader `getWatchBadgesForCurrentUser(movieIds)`, one query.
- `rate/page.tsx`: loads badges only for those two filters.
- `rating-page-client.tsx`: `WatchBadgeRow`.

**Tests:** loader unit tests; component tests per tab, plus "+N" and rent-only.

**Out of scope:** Por votar and Ya puntuadas.
