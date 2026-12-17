# ¿Qué veo hoy? in the nav, and a mobile bottom tab bar

## Goal

`/que-veo` ("¿Qué veo hoy?") is the most useful page day to day, but you can only reach it from the home card. On phones (the app is also an installed PWA / Android TWA), navigation is a hamburger that opens a plain list, with no Inicio and no ¿Qué veo?. Add ¿Qué veo hoy? to the main navigation, and give screens narrower than `lg` an app-style bottom tab bar.

## Decisions

- User approved: "¿Qué veo? + mobile nav".
- Desktop (`lg` and up): add `{ title: '¿Qué veo?', url: '/que-veo' }` to `navItems` in `src/lib/nav-items.ts`, as the **first** item (before Listas). The page heading stays "¿Qué veo hoy?". Check at 1024px wide that the bar does not wrap or overflow (search button, avatar and "Sobre la app" still fit); if it does, tighten `px-4` to `px-3` at `lg` and back to `px-4` at `xl`.
- Below `lg`: a fixed bottom tab bar (`lg:hidden`) with five items, icon above a short label (lucide icons):
  - Inicio `/home` (Home)
  - ¿Qué veo? `/que-veo` (Popcorn or Clapperboard)
  - MAM `/mam` (Trophy or Film)
  - IMDB LTA `/imdb-lta` (Star)
  - Más (Menu): opens the existing left `Sheet` with every nav item plus "Sobre la app" (what the hamburger shows today).
- The header hamburger goes away (the Sheet's trigger moves to Más). The Sheet stays a controlled component; lift its state so both the bar and the header can share it if needed, or render the Sheet from the bottom bar.
- Active state: same `isActive` rule as the top nav (`pathname === url || startsWith(url + '/')`), `aria-current="page"`, primary colour on the active icon and label. "Más" is active when the current path belongs to an item not in the bar (Listas, Calendario, Top del Año, Oscalos, Sobre la app).
- Layout: `nav aria-label="Secciones"` fixed to the bottom, `bg-[#0a181b]`, top border, height 56px + `env(safe-area-inset-bottom)` padding. The authed layout's content wrapper gets enough bottom padding below `lg` so nothing hides behind the bar (`pb-[calc(56px+env(safe-area-inset-bottom,0px))] lg:pb-[env(safe-area-inset-bottom,0px)]`). Check that fixed/sticky elements at the bottom of pages (e.g. MAM's "Probá tu suerte", toasts from Sonner, the IMDB LTA lote deck buttons, sheets/drawers) are not covered; move Sonner's offset on mobile if needed (`mobileOffset`).
- Tap targets ≥ 44px, labels `text-[11px]`, no animation beyond a colour transition (React Compiler on: no manual memo).
- Keyboard and screen readers: real `Link`s; Más is a `button` with `aria-haspopup="dialog"` and `aria-expanded`.

## Rules touched

- CLAUDE.md first paragraph lists the sidebar: "Listas, Calendario, MAM, IMDB LTA, Top del Año, Oscalos, and Sobre la app". Update it to include ¿Qué veo? first, and mention the mobile bottom bar.
- React Compiler: no `useMemo`/`useCallback`/`React.memo`.

## Changes

1. `src/lib/nav-items.ts`: add the item; export a `mobileTabItems` list (Inicio, ¿Qué veo?, MAM, IMDB LTA) so the bar and tests share it.
2. `src/components/shared/mobile-tab-bar.tsx` (new, client): the bar + the Sheet (moved from `top-nav.tsx`).
3. `src/components/shared/top-nav.tsx`: remove the hamburger + Sheet; keep everything else.
4. `src/app/(authed)/layout.tsx`: render `<MobileTabBar />` and the bottom padding.
5. Adjust bottom-fixed UI found in step 4 of Decisions, only where it is actually covered.
6. `src/components/shared/top-nav.test.tsx`: update for the removed hamburger; add `mobile-tab-bar.test.tsx`.

## Tests

- `mobile-tab-bar.test.tsx`: "marks the current tab with aria-current", "Más opens the sheet with Listas, Calendario, Top del Año, Oscalos and Sobre la app", "Más is active on /calendar".
- `top-nav.test.tsx`: "desktop nav starts with ¿Qué veo?".

## Docs

- CLAUDE.md first paragraph (see Rules touched).
- docs/ARCHITECTURE.md "Mobile app (PWA and Android TWA)": one bullet on the bottom tab bar below `lg`.

## Out of scope

- Changing the ¿Qué veo hoy? page itself, the home card, or adding Mi perfil/search to the bar (search stays in the header).
