# Miembros directory

## Goal

Member profiles (`/miembro/[slug]`) exist and are linked from MAM, lists and Oscalos, but there is no place to browse the club's members: `/miembro` has no page. Add `/miembros`, a simple directory of members linking to their profiles, reachable from the account menu. While in that menu, fix two items that read alike ("Mi perfil" and "Cuenta y perfil", same icon).

## Decisions

- User approved "Miembros page".
- Route: `/miembros` (plural; `/miembro/[slug]` stays as it is). Signed-in members only (the `(authed)` group).
- Who is listed: every user with an account who is not banned (`banned` false or null), the same population that has a profile (BUSINESS_LOGIC "Perfil de miembro": banned users have none). Sorted by name, case- and accent-insensitive (`localeCompare(…, 'es', { sensitivity: 'base' })`).
- What each entry shows: avatar (or initials fallback, same as `NavUser`) and name, linking to `memberHref({ slug, id })`. Nothing else: no stats, counts, scores, emails or roles (profile rules; CLAUDE.md "Easy to get wrong" on IMDB LTA). A client-side name filter input ("Buscar miembro…") at the top; with no matches show "No hay miembros con ese nombre.".
- Heading "Miembros" with subtitle "La gente del club." Layout: responsive grid of cards (2 columns on phones, up to 5–6 on desktop), same card style as the rest of the app (`rounded-2xl border border-border bg-card`).
- Data: new `getMembersDirectory()` in `src/lib/api/members.ts` (or extend `member-profile.ts`) selecting only `id, name, slug, image`. Cache with `'use cache'` + `cacheTag('members')` + `cacheLife('hours')`; also invalidate it where users change: in the profile update path (`updateUserAction`) call `updateTag('members')` (or `revalidateTag`), and in `user.create.after` after the slug is assigned (only if that is straightforward; otherwise rely on `cacheLife`). Check how other cached reads and tags are done (`src/lib/api/mam.ts`, `member-profile.ts`).
- Account menu (`src/components/shared/nav-user.tsx`): items become "Mi perfil" (UserIcon, link to own profile), "Miembros" (Users icon, link to `/miembros`), "Ajustes" (Settings icon, opens the existing ProfileForm dialog, formerly "Cuenta y perfil").
- Breadcrumbs: `/miembro/[slug]` currently shows none because `/miembro` has no page. Now that `/miembros` exists, the profile page's breadcrumb leads back "Miembros / <name>" (link to `/miembros`). Add `miembros: 'Miembros'` to the label map in `src/components/shared/breadcrumbs-nav.tsx` and make the `miembro` segment render as a link to `/miembros` labelled "Miembros". Keep the other breadcrumb behaviour unchanged; update its tests if they exist.

## Rules touched

- BUSINESS_LOGIC "Perfil de miembro" (banned users have no profile; profile shows no IMDB LTA scores).
- Authenticate in every page: the page is under `(authed)`; reading the session is the layout's job, but the data function exposes only names/avatars, so no role check is needed.
- React Compiler: no manual memo for the filter.

## Changes

1. `src/lib/api/members.ts` (new): `getMembersDirectory()`.
2. `src/app/(authed)/miembros/page.tsx` (new) + a small client component for the filter grid.
3. `src/components/shared/nav-user.tsx`: menu items.
4. `src/components/shared/breadcrumbs-nav.tsx`: Miembros crumb.
5. Cache invalidation in the profile update path.

## Tests

- `src/lib/api/members.test.ts` (unit, mock prisma as other api tests do) or an integration test: "excludes banned users", "returns only id, name, slug and image", "sorted by name ignoring accents".
- Component test for the filter: "filters by name ignoring case and accents", "shows the empty message".
- If `nav-user` or breadcrumbs have tests, update them.

## Docs

- docs/BUSINESS_LOGIC.md "Perfil de miembro": one paragraph on `/miembros` (who is listed, what is shown, where it is linked).
- docs/ARCHITECTURE.md feature map row "Perfil de miembro": add `/miembros` and `src/lib/api/members.ts`, tag `members`.

## Out of scope

- Search across members in the Ctrl+K palette, member stats in the directory, inviting members.
