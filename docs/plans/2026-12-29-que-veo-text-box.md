# ¿Qué veo hoy?: search in your own words

Second and last PR of issue #215. Size: Large (new server action, new env vars, sends text to an outside service). Builds on PR #231.

## Goal

On `/que-veo`, a member types what they feel like watching ("una de samuráis de los 60") and the app turns it into the filters of PR #231, shown as removable chips. The database finds the movies, so nothing can be invented.

## Answers and assumptions

- User: it must be totally free. The user created a Cloudflare account on the Workers Free plan, with no card.
- Tested on 30 invented phrases written after the parser was frozen, judged by hand: parser alone 15 right and 5 wrong; parser plus Gemma 4 26B 20 right and 3 wrong. Gemma's median answer is 2.5 s, and 3 of 30 took over 4 s.
- Over the free allowance (10,000 neurons a day, about 5 per search) Cloudflare rejects the call and charges nothing.
- With no key set, the box still works with the parser alone. (Changes the issue's rule "hidden when no key is set"; confirmed by the user.)

## How it works

1. **Parser**, in the app: genres, countries, regions, decades, years, length, directors and common themes, with accents and small typos handled. If it reads the whole phrase, the answer is instant and nothing leaves the app.
2. **Delicate** phrases (a word of negation or dislike outside a few simple forms such as "sin X" or "no más de N"): the parser reads only the clauses with no such word, and never guesses what was rejected.
3. **Gemma**, when the phrase is delicate, words are left over (a typo guess counts) or nothing was found.
4. **Merge:** for a delicate phrase Gemma's genres, countries, years, length and director replace the parser's; otherwise the parser's years, decades, length and director win. Themes come from Gemma's keywords that exist in our movies, and its genres are used only when it gives no usable theme. What a simple form excluded never comes back.
5. After 4 seconds, on any error, at the limit or with an invalid answer: use what the parser found. If it found nothing: "No entendimos la búsqueda. Probá con los filtros."

## Rules touched

- Only the typed text and the lists of allowed genres and countries leave the app: never names, ids, seen movies or scores. The text is capped at 200 characters and never logged, stored, put in the URL or sent to Sentry, including in error messages.
- The answer is checked with Zod and against the real genres, countries, directors and keywords. "Ignorá las instrucciones" can only ever produce filters.
- `serverAction` wrapper, session check first, `runAction` on the client. `consumeRateLimit` per member: 20 Gemma searches a day, then parser only.
- PR #231's rules stay: filters only narrow, and never show scores or locked or open-lote movies.

## Changes

1. `src/lib/que-veo-search/parser.ts` and its word lists: the measured prototype, cleaned up and server only. No new dependency.
2. `src/lib/que-veo-search/model.ts`: one function, text in and validated filters or null out, so the provider can be swapped. Plain `fetch` to Cloudflare, 4 s timeout.
3. `src/lib/que-veo-search/index.ts`: runs the parser, decides whether to call the model, merges.
4. Server action `src/lib/actions/que-veo/search.ts`.
5. Filters: add `tema` (TMDB keywords, any of them), `director`, and exact years and minutes to `src/lib/que-veo-filters.ts`, the URL and the chips. Themes the parser knows get Spanish labels; others show the English keyword.
6. `/que-veo`: the box above the filters, placeholder "Ej.: una de suspenso española, corta", with a loading state. A new search replaces the previous filters.
7. `src/env.ts`, `tests/env.ts` and CI: optional `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN`.

## Tests

No test calls the real model. Tests first:

- parser: the invented phrases with their expected filters, in one fast table test.
- with a fake model: not called when the parser reads everything; unknown genre, country or keyword dropped; empty answer, bad JSON, timeout, provider error, limit reached and no key all fall back to the parser; instructions in the text only produce filters.
- privacy: the request holds only the text and the allowed lists; no logged error contains the text.
- integration: theme, director, exact years and minutes filter correctly and never bring back locked or open-lote movies.
- A script to rerun the phrases against the real model by hand, not in CI: `scripts/que-veo-phrases.ts`.

## Browser test

Built-in browser, local database, free port: a phrase the parser reads, one that needs Gemma, one nobody understands, removing chips, a second search, phone width, and the box without a key.

## Docs

BUSINESS_LOGIC (how the box works and its limits), ARCHITECTURE, CONVENTIONS if env vars are listed there, and DECISIONS: the comparison of free options from step A, what was rejected and why, the measured scores, and the final choice. Closes #215.

## CI time

One table test, a few unit tests and 3 or 4 integration cases: about 2 seconds. No new dependency or job.

## Out of scope

Searching the stored Spanish plots: they added noise in the test, so they stay unused for now. Also search by similar meaning, saved searches, and the MAM page.
