# Year-tops admin on its own page

## Goal

For an admin, `/year-tops` opens with the season admin panel and a status row for every member (about 40) before any actual Top del Año content. Move that panel to its own admin page, as IMDB LTA does (`/imdb-lta/admin`), and leave a small link on the landing page.

## Decisions

- User approved "Year-tops admin tab".
- New route `/year-tops/admin`, admin only (`session.user.role === 'admin'`, the Better Auth string — CLAUDE.md "Easy to get wrong"). A non-admin gets `notFound()` (same as other admin pages? check `/imdb-lta/admin/page.tsx` and `/oscars/admin/page.tsx` and copy whatever they do: redirect or 404).
- The page renders the existing `YearTopAdminPanel` with the same data the landing page computes today (`getLatestSeason`, `listSubmissionStatus` when the season is not PUBLISHED, `defaultYear`). Heading "Administrar Top del Año" (reuse the panel's own heading if it has one; do not show it twice).
- `/year-tops` landing for admins: remove the panel; add a compact link row/chip, styled like the IMDB LTA admin tab (ShieldCheck icon + "Administrar"), right-aligned above the hero, linking to `/year-tops/admin`. When a season is open, the chip can show the progress summary already computed ("0 completos, 1 incompletos, 39 sin cargar") only if it is cheap; otherwise just the link. Non-admins see no change.
- Server actions used by the panel (`open/close/publish/reopen-season`, `set-season-deadline`) keep their `requireAdmin`. Check that their `revalidatePath` calls cover the new route (`/year-tops/admin`) as well as `/year-tops`; add it where they revalidate `/year-tops` only.
- `src/proxy.ts`/breadcrumbs: `/year-tops/admin` should get the breadcrumb "Top del Año / Administrar" (add `admin: 'Administrar'` to the breadcrumb label map if not there). Note `breadcrumbs-nav.tsx` treats `/^\/year-tops\/[^/]+$/` as "has own tabs" and hides breadcrumbs; make sure `/year-tops/admin` is excluded from that so it gets a way back, or add an explicit back link on the page.

## Rules touched

- CLAUDE.md: admin checks in pages use the string `admin`; authenticate inside every server action (unchanged).
- BUSINESS_LOGIC "Top del Año": no rule changes; only where the admin UI lives.

## Changes

1. `src/app/(authed)/year-tops/admin/page.tsx` (new).
2. `src/app/(authed)/year-tops/page.tsx`: remove panel + submissions query; add admin link.
3. Season actions: add `revalidatePath('/year-tops/admin')` where needed.
4. `src/components/shared/breadcrumbs-nav.tsx`: label + tabs exception.

## Tests (tests first for the access rule)

- A test that `/year-tops/admin` denies non-admins (follow how existing page or helper tests do it; if pages are not unit-tested in this repo, extract the admin check into a small tested helper or test the data loader).
- Existing season action tests still pass with the extra revalidate.

## Docs

- docs/ARCHITECTURE.md feature map row "Year tops": add `/year-tops/admin`; the "Admin UI is a tab or a page inside the feature" sentence lists it.
- docs/BUSINESS_LOGIC.md: where the Top del Año admin panel is described, say it lives on `/year-tops/admin`.

## Out of scope

- Changing what the panel does, season rules, or the mi-top page.
