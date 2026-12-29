# Nav bar in the static shell

## Goal

On a full load, members see the top bar and the mobile tab bar at once, instead of a full-screen spinner on an empty page. Only the avatar and the page itself wait for the session. Step 2, the last one, of issue #206.

## Answers and assumptions

- The page stays behind the session check. Each page also checks the session itself (`requireSession()`), and the two checks share one cached lookup. The layout's check does not replace the page's own.
- So the layout cannot show each page's own skeleton while it checks the session. That wait is one session lookup. The content area stays empty at first, and a small spinner fades in only if the check takes longer than 300 ms. Then the page's skeleton or content takes over.
- The nav shows the same links to everyone. It never depended on the role, so showing it early reveals nothing.
- Someone with an expired session sees the nav for a moment before the redirect to sign-in. Today they see the spinner for that moment.
- `nav-user.tsx` and the film slate files are not touched: issues #205 and #208 are changing them.

## Rules touched

- A missing session still redirects to `/api/auth/clear-session`, from the server, before any page content is rendered or sent.
- `src/proxy.ts` only checks that a cookie exists. Not changed, and not relied on.
- DECISIONS "Session reads that block prerender go through Suspense": still how it works, with a smaller boundary.
- React Compiler is on: no manual memoization.

## Changes

1. New `src/app/(authed)/_components/session-gate.tsx` (server): awaits `requireSession()`, then renders `SentryUser` and its children.
2. New `src/app/(authed)/_components/nav-account.tsx` (server): awaits the same cached session and renders `NavUser` with the same props as today. With no user it renders nothing, because the gate redirects.
3. `src/app/(authed)/layout.tsx`: `MovieSearchProvider`, `TopNav`, the content wrapper and `MobileTabBar` render in the static shell. `<Suspense>` around `NavAccount` in the top bar, with a square the size of the avatar. `<Suspense>` around `SessionGate` in the content area. Breadcrumbs, film slate, `{children}` and `MovieSheetHost` stay inside the gate.
4. `src/components/shared/top-nav.tsx`: takes the account menu as a slot instead of `user`. `usePathname` suspends while prerendering routes such as `/miembro/[slug]`, so only the links read it, inside `<Suspense>`, with the same links and none marked active as the fallback.
5. `src/components/shared/mobile-tab-bar.tsx`: the same split. The bar shows at once, and the active tab is marked when the path is known.
6. `src/components/movie/movie-search-palette.tsx`: only the palette dialog goes inside `<Suspense fallback={null}>`, if it reads the URL's query. The provider and its shortcut stay outside.
7. `src/components/shared/loading-spinner.tsx`: fills the content area instead of the screen, and appears after 300 ms with a CSS delay. Screen readers get "Cargando…" from the start. Under reduced motion it still appears.

## Tests

Tests first, seen failing before the code:

- `src/app/(authed)/layout.test.tsx`, with the server renderer and mocked session:
  - "the nav shows before the session resolves": with the session pending, the first HTML has both navs and none of the page's content;
  - "an expired session redirects and the layout does not render its children";
  - "a signed-in member gets the page and the account menu".
- `mobile-tab-bar.test.tsx` (existing) keeps passing. A new `top-nav.test.tsx` checks that the current link has `aria-current`.

## Browser test

Built-in browser and plain HTTP requests against a local production build on a free port, local Postgres left as it is:

- Signed-in routes with and without a session.
- The first bytes of a full load contain the nav.
- Full load at 375 px and desktop: layout shift about 0, active link right on static and dynamic routes, no hydration errors in the console.
- Search button and Ctrl+K, account menu, "Más" sheet, breadcrumbs, opening a film sheet, film slate from a list.
- Navigation between pages keeps the nav in place.

## Docs

- `docs/ARCHITECTURE.md`: request path (what is in the static shell, what waits for the gate).
- `docs/DECISIONS.md`, "Session reads that block prerender go through Suspense": why pages stay behind the gate, and what was rejected.

## CI time

Two small test files: about a second.

## Out of scope

Page skeletons during the session check, `src/app/layout.tsx`, the account menu's own code, the film slate.
