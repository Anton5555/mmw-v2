# ¿Qué veo hoy? (streaming in my country and my services)

**Status:** approved 2026-12-15, built. **Size: Large** (schema change with a backfill, changes the watch-providers cron writer, new user setting).

## Goal

A member opens **¿Qué veo hoy?** and gets MAM top movies and published-list movies they can stream tonight: in their country (`User.watchCountry`) and, if they picked them, on their own services. Each member picks their services in the profile dialog. The MAM grid gets the same idea as a filter: **Disponible en mi país** / **En mis servicios**.

## Decisions

- **Placement (user's answer):** its own page `/que-veo` plus a card on `/home` that links to it. The top nav does not change.
- **Offer types (user's answer):** subscription (`flatrate`), free and free-with-ads count. Rent never counts (nearly everything is rentable). Buying is not stored at all (BUSINESS_LOGIC "Dónde verla").
- **"Mis servicios" semantics:**
  - Member picked services → a movie qualifies when one of those providers has a `flatrate` offer in their country, **or** the movie is free / free with ads on any provider (free is free; nobody "subscribes" to it).
  - Member picked none → any `flatrate` / free / ads offer in their country counts, and the page shows a nudge to pick services.
- **Where the provider list comes from (revised 2026-12-15 after review):** TMDB's per-country list, ordered by our own stored data.
  - **Names and logos:** TMDB `GET /watch/providers/movie?watch_region={country}&language=es-AR`, one call per country, cached for days. So a member in Uruguay or Europe sees their country's full service list the day they pick that country, before the watch-providers cron has gone through every movie for it. Their choice starts matching as the cron fills in offers.
  - **Order:** first, providers that carry at least one of our movies on subscription in that country (`MovieWatchOffer`, kind `FLATRATE`), by how many, then name. Then every other TMDB provider, by TMDB's `display_priorities[country]` (falling back to `display_priority`), then name.
  - **Display:** the first 12 as chips, the rest behind **"Ver todos los servicios ({n})"**. TMDB returns 60–100 providers per country, and most of them never carry a club movie.
  - **TMDB failure:** if the call fails, fall back to the stored-data list only (providers with offers in that country) and don't cache the failure. If that list is also empty, show the empty state.
  - **Rejected:**
    - *Stored data only* (the first draft): a newly picked country (e.g. the first member in `UY`) has an empty or partial list until the cron has gone round once, which can take days. That's exactly when a member first opens the settings.
    - *TMDB only, unordered:* long and noisy.
  - Availability itself (which movies count) still comes only from stored offers. TMDB's list only decides which services can be picked.
- **Members who never set a country** are treated as `AR` (BUSINESS_LOGIC "Dónde verla"). The services block says so: **"Usamos {país}. Si vivís en otro país, cambialo arriba."** That way someone in Uruguay or Europe notices before picking Argentine services.
- **Storage for chosen providers:** `User.streamingProviderIds Int[]` (TMDB provider ids, which are global across countries). Changing country keeps the ids; providers absent in the new country simply never match, and the selector shows only the new country's list (stale ids are dropped on the next save).
- **Querying availability:** the cron keeps writing the JSON text (`MovieWatchProviders.providers`, which the detail section reads), and also writes a normalized table `MovieWatchOffer (movieId, country, providerId, kind)` plus a small `WatchProvider` catalogue (`id`, `name`, `logoPath`). The JSON column is `TEXT` (DECISIONS "Dónde verla is stored…": zod-prisma-types breaks on `Json`), so filtering inside it would need raw `::jsonb` casts in every query; a narrow indexed table keeps the MAM filter a plain Prisma `some` and lets the existing cached `getMamMovies` take it as a key.
- **Content of `/que-veo`:**
  - Section **"Del top MAM"**: MAM movies (`mamTotalPicks > 0`), by `mamRank`.
  - Section **"De las listas"**: movies in `PUBLISHED` lists, not already shown above, newest list first, then list order.
  - Seen movies are hidden by default when seen tracking exists (switch **"Mostrar las que ya vi"**). Without that feature built, the switch is not rendered.
  - Button **"Elegí por mí"**: picks one qualifying movie at random (client-side, from the loaded set) and opens its sheet. No stored "pick of the day"; the home spotlight already does that.
  - Each card shows the qualifying providers' logos (max 3, then "+N").
- **Freshness caveat:** availability is as fresh as the external cron (batch of 150 stalest movies per call). The page footer credits JustWatch like the detail section: **"Datos de disponibilidad: JustWatch."**

## Rules touched

- BUSINESS_LOGIC "Dónde verla": stored, not live; country from `User.watchCountry`, null = `AR`; buying not shown or stored; tracked countries only.
- DECISIONS "Dónde verla is stored, refreshed in batches by an external cron": the cron stays the only writer; a failed TMDB call leaves `watchProvidersSyncedAt` alone.
- BUSINESS_LOGIC "User lists": only `PUBLISHED` lists feed pages outside Listas.
- CLAUDE.md: authenticate in every action; `{ ok, error }`; new env vars none.
- DECISIONS "Filter state lives in the URL": the MAM filter is a nuqs param.

## Changes

1. **Schema + migration `watch_offers_and_streaming_providers`.** `prisma/schema.prisma`:
   ```prisma
   enum WatchOfferKind {
     FLATRATE
     FREE
     ADS
     RENT
   }

   /// One provider offer for a movie in a country. Derived from MovieWatchProviders.providers by the sync.
   model MovieWatchOffer {
     id         Int            @id @default(autoincrement())
     movieId    Int
     country    String
     providerId Int
     kind       WatchOfferKind
     movie      Movie          @relation(fields: [movieId], references: [id], onDelete: Cascade)
     provider   WatchProvider  @relation(fields: [providerId], references: [id])

     @@unique([movieId, country, providerId, kind])
     @@index([country, kind, providerId])
   }

   /// TMDB watch provider (global id). Name and logo as last seen by the sync.
   model WatchProvider {
     id       Int               @id
     name     String
     logoPath String?
     offers   MovieWatchOffer[]
   }
   ```
   `User.streamingProviderIds Int[] @default([])` with a doc comment; `Movie.watchOffers MovieWatchOffer[]`.
   - **Backfill inside the migration SQL** (production runs migrations, not scripts): after the `CREATE TABLE`s, insert `WatchProvider` rows from `DISTINCT` elements of `"providers"::jsonb -> 'flatrate' | 'free' | 'ads' | 'rent'` (`jsonb_array_elements`), then `MovieWatchOffer` rows with the kind mapped, `ON CONFLICT DO NOTHING`. Rows whose `providers` is not valid JSON are skipped (guard with a `WHERE "providers" LIKE '{%'` and the sync's own shape; if a cast can still fail, wrap the inserts in a `DO` block that skips bad rows). Review this SQL carefully; it is the riskiest part.
   - `zod-prisma-types` and `Int[]`: confirm `pnpm db:generate` produces valid code (it should; `Json` was the problem case). Stop and report if not.
2. **Cron writer** — `src/lib/api/watch-providers.ts`, `src/app/api/cron/watch-providers/route.ts`:
   - Where the sync upserts a `MovieWatchProviders` row, in the same transaction: upsert the providers into `WatchProvider` (name/logo refresh), `deleteMany` that movie+country's `MovieWatchOffer`, `createMany` the new ones. When a country has no options any more, delete its offers too.
   - After a batch with any change, the route calls `revalidateTag('watch-providers', 'max')` (route handler, so `revalidateTag`, not `updateTag`).
3. **Data access** — `src/lib/api/watch-availability.ts` (new):
   - `src/lib/tmdb.ts`: `getRegionWatchProviders(country): Promise<TMDBRegionProvider[] | null>`. Calls `/watch/providers/movie?watch_region=…&language=es-AR` and returns `{ provider_id, provider_name, logo_path, display_priority, display_priorities }[]`, or `null` on failure (same error style as `getMovieWatchProviders`). Wrap it in a `'use cache'` function with `cacheLife('days')` and `cacheTag(\`tmdb-providers:${country}\`)`. Only a successful response may be cached: throw inside the cached function on failure and catch outside it, so a TMDB outage isn't stored for days. Check the response shape against TMDB's docs before relying on `display_priorities`.
   - `getStreamingProviderOptions(country): Promise<{ id, name, logoPath, movieCount }[]>`: merges two sources, fetched in `Promise.all`.
     - The stored counts: `groupBy providerId where country, kind = FLATRATE`, joined to `WatchProvider`. `'use cache'`, `cacheTag('watch-providers')`, `cacheLife('days')`.
     - The TMDB region list.
     - Merge them by provider id (stored data wins on name and logo, since the sync saw them most recently) and order them as described in Decisions. `movieCount` is 0 for TMDB-only providers.
     - The ordering is a pure function, `orderProviderOptions(stored, tmdb, country)`, unit-tested.
   - `getUserWatchPrefs(userId): Promise<{ country: string; providerIds: number[] }>` — not cached (one row; already read per request by Dónde verla).
   - `availabilityWhere({ country, providerIds, scope })`: builds the `Prisma.MovieWhereInput` (`watchOffers: { some: … }`) for scope `'pais'` (any FLATRATE/FREE/ADS in country) or `'servicios'` (FLATRATE in providerIds, or FREE/ADS in country; when `providerIds` is empty, same as `'pais'`). Pure, unit-tested.
   - `getQueVeoMovies({ country, providerIds, excludeIds, page })`: two queries (MAM section, lists section) in `Promise.all`, each `'use cache'` with `cacheTag('watch-providers', 'mam')` / `cacheTag('watch-providers', 'lists')` and `cacheLife('hours')`. Returns the card fields plus `providers: { id, name, logoPath }[]` (the qualifying ones only).
   - The lists section's cache tag requires list mutations to tag-invalidate: add `updateTag('lists')` to `approve-list.ts` (the only path into `PUBLISHED` besides `create-list` "completa", which gets it too). Check how lists are cached today first; if they are not cached, the lists section uses `cacheLife('minutes')` instead and no action changes.
4. **MAM grid filter** — `src/lib/searchParams.ts`, `src/lib/api/mam.ts` (`getMamMovies`, `mamMovieQuerySchema` in `src/lib/validations/mam.ts`), `src/components/mam-movie-filters.tsx`, `src/app/(authed)/mam/page.tsx`:
   - nuqs param `disponible`: `parseAsStringLiteral(['pais', 'servicios'])`, no default.
   - The page (dynamic part, inside Suspense) reads the member's prefs and passes `{ watch: { country, providerIds, scope } }` into `getMamMovies`; the function stays `'use cache'` and the prefs are part of the key. `getMamMovies` must never read the session itself.
   - Filter control: a segmented control **"Todas · Disponible en {país} · En mis servicios"** with the country flag. "En mis servicios" disabled with tooltip **"Elegí tus servicios en tu perfil"** when the member picked none.
5. **Settings** — `src/components/profile-form.tsx`, `src/lib/validations/users.ts`, `src/lib/api/users.ts`, `src/lib/actions/users/update-user.ts`, plus a read action `src/lib/actions/users/get-streaming-provider-options.ts`:
   - Under the country select, a block **"Mis servicios"** with helper text **"Elegí los servicios que tenés. Los usamos en ¿Qué veo hoy? y en el filtro de MAM."** Logos as toggle chips (multi-select, `aria-pressed`), ordered as returned. Empty state: **"Todavía no tenemos datos de servicios para {país}."**
   - When the country select changes, the chips reload for that country via the read action (auth → Zod `isWatchCountry` → `getStreamingProviderOptions`) and selected ids not in the new list are dropped from the form value. Chips show the first 12; **"Ver todos los servicios ({n})"** expands the rest. The country note from Decisions sits above the chips.
   - `profileFormSchema`: `streamingProviderIds: z.array(z.number().int().positive()).max(40).default([])`.
   - `updateUser`: keep only ids that exist in `getStreamingProviderOptions(country)` for the saved country, and silently drop the others, then save. If TMDB is down at save time, the list shrinks to stored-data providers. To avoid wiping valid choices in that case, keep any already-saved id that is missing from the list only because the TMDB part failed. Convert `updateUserAction` to return `{ ok, error }` (today it throws; production would show React #441), and update the form's call site and toasts: success **"Perfil actualizado."**, error from the action.
6. **Page** — `src/app/(authed)/que-veo/page.tsx` (+ `_components/`):
   - Title **"¿Qué veo hoy?"**, subtitle **"Películas del top MAM y de las listas que podés ver en {país}{, en tus servicios}."**
   - Nudge when no services picked: **"Elegí tus servicios en tu perfil para ver solo lo que tenés."** with a button that opens the profile dialog (reuse how `NavUser` opens it).
   - Empty result: **"No encontramos nada disponible en {país} con tus servicios. Probá con todos los servicios."** + link that sets scope to país.
   - Sections and "Elegí por mí" per Decisions; pagination per section with **"Ver más"** (nuqs `pagina`, 24 per page).
   - Breadcrumb label **"¿Qué veo hoy?"**. `proxy.ts` needs no change (authed route under `(authed)`).
7. **Home card** — `src/app/(authed)/home/page.tsx`: a section **"¿Qué veo hoy?"** with up to 4 posters from the member's set and a link **"Ver todo"**. Loaded in its own Suspense boundary so the home shell does not wait on it.
8. **Docs:** BUSINESS_LOGIC "Dónde verla" gains "Mis servicios", the offer-kind rule and `/que-veo`; DECISIONS gains "Availability is queried from a normalized offers table" (why not jsonb) and "Pickable services come from TMDB's per-country list, ordered by our data" (why not stored-only: new countries start empty); ARCHITECTURE feature map row and the cron paragraph (it now also writes offers and the catalogue).

## Tests

Tests first (product rules):

- `rent never counts as available` (unit, `availabilityWhere`).
- `with services picked, flatrate counts only on those services; free and ads count on any provider` (unit + integration).
- `with no services picked, any subscription, free or ads offer in the member's country counts` (unit).
- `a null watchCountry is treated as AR` (unit, `getUserWatchPrefs`).
- `only PUBLISHED lists feed ¿Qué veo hoy?` (integration: an `OPEN` list's movie is absent).

Other tests:

- `watch-providers.test.ts` (extend): a sync writes offers and catalogue rows matching the JSON; a country that lost all options deletes its offers; a failed TMDB call writes nothing (offers untouched).
- Migration backfill: integration test that seeds `MovieWatchProviders` JSON, runs the backfill SQL (extract it into a function in the test or re-run the statements), and checks the offers.
- `orderProviderOptions` (unit): providers with club movies come first by count; TMDB-only providers follow by `display_priorities[country]`; a provider in both sources appears once.
- `getStreamingProviderOptions` (unit, TMDB mocked): `a country with no stored offers still lists TMDB's services` (the Uruguay case); if TMDB fails, the stored-only list is returned and the failure is not cached.
- `update-user.test.ts` (extend): unknown provider ids are dropped; an already-saved id survives a save made while TMDB is down; unauthenticated → `{ ok: false }`; invalid country → `{ ok: false }`.
- `get-streaming-provider-options` action: auth required; invalid country rejected.
- `mam.ts` query: with `disponible=servicios` and prefs, `getMamMovies` returns only qualifying movies (integration).

## Docs

BUSINESS_LOGIC, DECISIONS, ARCHITECTURE (step 8).

## Out of scope

- Notifications when a movie arrives on a member's service.
- Per-provider deep links (TMDB gives one "where to watch" link per movie and country, already shown in the detail).
- Year-top and IMDB LTA movies on `/que-veo` (user asked for MAM top and lists).
- Changing which countries are tracked (still every distinct `watchCountry` plus `AR`).

## Overlap with other work

- **Seen tracking** (`2026-12-15-seen-tracking.md`): hides seen movies; build it first or ship this without the switch.
- **Member profile** (`2026-12-15-member-profile.md`): touches the same profile dialog only for a "Mi perfil" link in the user menu, not the form; coordinate if both are built at once.
- Another session's performance/DB work may touch `getMamMovies` or the watch-providers cron; rebase carefully.
