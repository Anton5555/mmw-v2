# Member profile: movies in common and picks you haven't seen

Closes #210. Size: Large (more than 5 files, and private seen marks are involved).

## Goal

On another member's profile, a section at the top shows the movies you both picked ("Coinciden en") and up to 6 of their picks you haven't seen ("De sus elegidas, te faltan"). It gives members a reason to open profiles and suggestions that come from a person.

## Answers and assumptions

Answered by the user:

- Compare members with posters only: no number, percentage or ranking.
- "Con quién coincidís más" is rejected for now. Record why in DECISIONS.
- A viewer with no public picks still sees "te faltan".
- The section goes at the top, under the name, full width.

Assumptions:

- **Picks** means MAM picks that are not special mentions, plus `TOP_10` and `BEST_SEEN` of published years. Peores never count.
- A match counts across sources and years (your MAM pick, their Top 2023). In the local data this adds at most one movie to a pair.
- Label of a match: the sources you share; when you share none, theirs. `MAM` or `Top del Año {year}`, one per line.
- "Te faltan" also leaves out anything the viewer picked anywhere, including Peores, special mentions and their own list for a year still open: they have seen it. These are the viewer's own rows, shown to nobody else.
- "Te faltan" order: MAM top picks (5 points); yearly number ones, newest year first; other MAM picks by `mamRank`; other yearly picks by newest year, `position`, title. A movie takes its best place. Ties end on the movie id.
- "Coinciden en" order: MAM first, then newest year, then title. No limit (19 is the most today); the row scrolls.
- No count of matches in the header.

## Rules touched

- "Seen marks are private; only counts are public" (DECISIONS). Only the session user's ids are read.
- Unpublished years stay hidden (BUSINESS_LOGIC "Year tops").
- IMDB LTA: the viewer's own ratings only remove movies. No scores, counts, rankings or nominations.
- Vistas stays counts only, with no comparisons. This is a separate section.
- `requireSession()` before any data read. No `useMemo` or `useCallback`. `AppImage` with `posterSrc`.
- Do not edit `src/components/ui/app-image.tsx`, the shared movie cards, `package.json`, the test setup or the CI workflows (other sessions own them).

## Changes

1. **`src/lib/api/member-profile.ts`**: move the hidden-years query out of `loadYearTops` into an exported `getHiddenYearTopYears()`, and use it there. No behaviour change.
2. **`src/lib/api/member-common.ts` (new)**:
   - `getPublicPicks(userId)`: `'use cache'`, tags `mam` and `year-tops`, `cacheLife('hours')`. One member's public picks, with their sources. The key is one member and the content is public, so no viewer's result can reach another.
   - `getOwnPickedMovieIds(userId)`: not cached, every movie the session user picked in any source.
   - `getMemberCommon(viewerId, memberId)`: not cached. Reads both `getPublicPicks`, the viewer's own picked ids and `getSeenOrRatedMovieIds(viewerId)`, and returns `{ shared, missing }` with card fields and labels only. Returns empty lists when both ids are the same. It never reads the other member's seen marks or ratings.
3. **`src/app/(authed)/miembro/[slug]/_components/member-common.tsx` (new)**: async server component plus its skeleton. It calls `requireSession()` itself and takes only the profile member's id and name as props. Card title "Vos y {name}", eyebrow "Elegidas", `h3` for each row. A row is hidden when empty; the section is absent when both are. Posters link to `/mam/movie/[id]` when the member picked it in MAM, else `/year-tops/movie/[id]`.
4. **`member-sections.tsx`**: only export `SectionCard`, `Poster` and `PosterRow` for reuse.
5. **`page.tsx`**: use `requireSession()`; render the section under `MemberHeader` in its own `<Suspense>`, only when it is not your own profile and the member has public picks, so no skeleton shows and then vanishes.

Refresh: marking "La vi" and rating call `updateTag('seen:<id>')`; opening and publishing a year call `updateTag('year-tops')`. MAM picks only change through scripts, which cannot call `updateTag`, so they follow the cache life, as the rest of the profile does.

## Tests

Tests first, in `src/lib/api/member-common.integration.test.ts`:

- no shared movies: `shared` is empty and `missing` still has their picks
- shared movies from MAM and from a published year, with labels; a match across sources
- an unpublished year (`OPEN` and `CLOSED`) and drafts never show, for either member
- special mentions and Peores never show
- a viewer with no picks and no linked participant still gets `missing`
- a member with no linked participant gives both lists empty
- the other member's seen marks and IMDB LTA ratings never change the result
- the viewer's seen marks and ratings remove movies from `missing`, never from `shared`
- `missing` leaves out what the viewer picked as Peores or in their own open year
- at most 6, strongest first
- your own id gives nothing

`member-common.test.tsx`: rows hidden when empty, nothing rendered when both are, no numbers about the match in the text.

## Browser test

Local database, a free port other than 3000, phone and desktop widths. Flows: a profile with matches; one with none; your own profile; a member with no picks; mark one "te faltan" movie as "La vi" from its page, check it leaves the row, then unmark it. Nearby: the rest of the profile, the MAM and Top del Año sections, the console.

## Docs

- `BUSINESS_LOGIC.md`, "Perfil de miembro": the new section, and that Vistas is unchanged.
- `DECISIONS.md`: why it exists, why there is no number, and the rejected "Con quién coincidís más" (#210).

## CI time

One integration file (about 11 short tests) and one small unit file. Expected under 3 s on the integration job; measured on the PR.

## Out of scope

"Con quién coincidís más", shared Peores, a schema change, and the duplicate `year-tops` tag in `getMemberProfile`.
