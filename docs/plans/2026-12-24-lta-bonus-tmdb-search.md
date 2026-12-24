# Search TMDB by name in the nominación extra picker

**Goal:** a member choosing their extra movie can find it by name even when we do not have it yet, as in Crear lista. The window is open now, until Dec 31 2026.

**Decisions**
- This reverses "nominación extra stays DB-only" (asked for on Dec 24). The phase-1 nomination builder stays DB-only.
- Same behaviour as `MovieSearch`: our database first; TMDB on its own when there is no match; otherwise a last row "¿No está? Buscar en TMDB". At least 3 characters, never for an IMDb id, and rows already shown from our database (same `tmdbId`) are hidden.
- The picker keeps its own list, because it must show "Ya está en el pool" and open the confirm dialog. `MovieSearch` is not reused as is.
- A TMDB pick is imported with `importTmdbMovieAction`, then checked with `lookupBonusCandidateAction(movie.imdbId)`. If it is already nominated, the list shows it disabled with "Ya está en el pool"; if not, the confirm dialog opens. Nothing is nominated without the dialog.

**Rules touched:** one final pick, only movies nobody nominated, window and eligibility checks. All still enforced by `addBonusNomination`; no server change.

**Changes**
1. `src/app/(authed)/imdb-lta/_components/bonus-nomination-panel.tsx`
2. `bonus-nomination-panel.test.tsx` next to it
3. `docs/BUSINESS_LOGIC.md` and `docs/DECISIONS.md`: picker rules.

**Tests:** no DB match searches TMDB; DB matches show the row and search only on click; picking a TMDB result imports it and opens the dialog without nominating; an already nominated import is not pickable; a TMDB failure shows a retry; a stale response is ignored.

**Out of scope:** the phase-1 builder, a shared hook with `MovieSearch`.
