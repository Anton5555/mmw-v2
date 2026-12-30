# Tab crossfade, step 3 of the view transitions

Closes #211 (step 3, optional in the issue; the user asked for it on 2026-12-30). Size: Large (navigation shared by two sections, plus global CSS).

## Goal

Switching tabs in IMDB LTA and in Top del Año fades between the two views instead of cutting. Today the page cuts to a grey skeleton and then cuts to the content.

## Answers and assumptions

- A crossfade, never a slide: tabs are the same place with other content.
- About 150 ms, opacity only. With reduced motion the fade stays, because nothing travels (same rule as the poster sheet).
- Only after a tap on a tab. Voting, filters, pagination, a refresh, the first load and the back button stay as they are.
- Both steps fade: old view to skeleton, and skeleton to content.
- The skeleton keeps showing at once. Holding the old page until the data arrives was rejected: it makes a tap feel ignored on a slow connection.
- The tab row still turns grey while an IMDB LTA page loads. Keeping it needs one shared row in a layout, and those pages have different widths: a separate change.
- The Oscalos archive also uses `TabNav`. The issue does not ask for it, so it stays as it is.

## Changes

1. **`src/components/shared/section-transition.tsx` (new, client).** `SectionTransition` wraps a section:
   - a `className="contents"` div with `onClickCapture`: sets `switching` to whether the click landed on a link inside the `TabNav` row. Any other click turns it off, so later transitions in the section do not fade;
   - inside it, `<ViewTransition update={switching ? 'tab-panel' : 'none'} default="none">` around `children`;
   - the div carries `data-tab-switching` while `switching`, for the CSS.
   `<ViewTransition update>` in a layout should cover both the navigation and the Suspense reveal inside it. Prove it first, in a production build: `cacheComponents` keeps old routes mounted and hidden, and that may count as enter/exit instead. If `update` does not fire, find the smallest arrangement that does without editing the pages; if there is none, stop and report.
2. **`src/components/shared/tab-nav.tsx`.** One data attribute on the `<nav>`, so the wrapper can recognise its links (the admin links in `trailing` included).
3. **`src/app/(authed)/imdb-lta/layout.tsx` and `src/app/(authed)/year-tops/layout.tsx` (new).** Only the wrapper. No data and no session read: every page keeps its own `requireSession()`. Not in `year-tops/[type]`, where a layout remounts when the type changes.
4. **`src/app/globals.css`.** Next to the existing view transition block:
   - `.tab-panel`: 150 ms fade for old and new, no size or position animation on the group, both snapshots at their natural size from the top (the pages have different heights and widths);
   - the top bar and the phone tab bar must stay above the panel and not flicker. A named panel paints over everything that is not named, so give those two a name only while `data-tab-switching` is present. Never permanently: that would change the poster flight.
5. **Docs.** ARCHITECTURE (one line by the poster cards) and DECISIONS (why only after a tap, and what was rejected).

The pages themselves should not need changes. The branch starts after #249, where `/imdb-lta` shows the current phase's page itself, and its speed (about 0.65 s to the content at 600 ms latency) must not get worse.

## Tests

- jsdom, next to the component: a tab click marks the section as switching; a click elsewhere clears it; a click on a link outside the row does not mark it.
- Playwright, in a new `tests/e2e/tabs.spec.ts` (nightly, nothing added to the PR's CI), phone and desktop: a tab tap in IMDB LTA and in Top del Año runs a `tab-panel` animation and ends on the right page; a filter or a page change does not run one.
- `movie-sheet` and `smoke` still pass.

## Browser test

Built-in browser, production build if the development one hides the effect. Both sections, phone and desktop: each tab, fast taps on several tabs, back and forward, a tap while scrolled down, the top and bottom bars during the fade, a filter without a fade, and the poster flight in Top del Año after a tab switch.

## Stop and report if

- the content shows clearly later than today (more than about 150 ms at 600 ms latency);
- taps on a second tab are lost during the fade;
- the poster flight changes.

## Revision: a CSS fade-in instead of a view transition

The first build used `<ViewTransition update>` in the section layouts and worked, but met a stop condition. Elements captured by a view transition cannot be hit-tested, so every tap on the page, the top bar or the tab bar was lost during each 150 ms fade. The issue asks for the opposite. It also needed names on the bars, no name on the root, and a rule so React's empty transitions did not hold the content back. Forwarding lost taps by hand was rejected as fragile.

What is built instead, replacing the `<ViewTransition>` parts of steps 1 and 4:

- `SectionTransition` keeps its document listeners, but only remembers that a tab was tapped. When the pathname then changes, a layout effect puts `data-tab-switching` on the wrapper before the paint. Any other click, a key press or a history step clears both. The mark must not be set at the tap: the old page would replay the fade.
- CSS: the direct children of `[data-tab-switching]` run a 150 ms opacity fade-in. The skeleton runs it as it appears and so does the content that replaces it. No view transition, no names.
- The Top del Año grid replaces its skeleton deep inside the page, so `year-top-movie-grid-wrapper.tsx` carries `data-tab-reveal` and the same rule covers its children.
- The tests look for the `fade-in` animation instead of `tab-panel`, and check that a second tab tapped during a fade navigates.
- The new view fades in; the old one no longer fades out. Everything else in the goal and the assumptions stands, and both stop conditions about taps and time must now pass.
