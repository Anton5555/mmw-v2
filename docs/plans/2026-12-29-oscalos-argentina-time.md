# Oscalos dates in Argentina time

**Goal.** Every date and time in Oscalos reads the same, in Argentina time, whatever the zone of the machine that formats it.

**What is wrong today** (confirmed in the code and by running the same formats in UTC and in Argentina)

- `/oscars/results` formats the ceremony with no zone: on Vercel a ceremony at 21:00 on 14 March shows as "15 de marzo, 00:00".
- The ballot date in the summary and in the leaderboard has no zone either: a ballot sent at 22:00 on 31 October is "1 nov" on the server and "31 oct" in the browser, so React reports a hydration error (#418).
- The blocked form and the "formulario bloqueado" message do set a zone, Los Angeles, with the label "(hora de Los Ángeles)". It is right on every machine, but it is not the time the admin typed: `/oscars/admin` takes the ceremony in Argentina time and stores it as UTC.

**Answers and assumptions**

- The user approved: the documented Los Angeles rule changes to Argentina, and the label is "(hora de Argentina)" in the three places that show the ceremony time.
- The user approved `pnpm test:e2e` as the browser test, with no manual session.
- The ballot date is a day with no time, so it gets no label.
- Dates use `es-AR`, as in the rest of the app. The short date in the leaderboard changes from "31 oct 2026" to "31 de oct de 2026".

**Rules touched.** BUSINESS_LOGIC "Oscalos" (the error formats the ceremony in Los Angeles) and DECISIONS "Oscar ballots are one-shot" (Los Angeles clock in the message). The cutoff itself, 3 hours before the ceremony, does not change.

**Changes**

1. Tests first (see below).
2. New `src/lib/oscars/format-dates.ts`: `formatCeremony(date)`, `formatBallotDate(date)` and `formatBallotDateShort(date)`, built with `Intl.DateTimeFormat('es-AR')` and `ARGENTINA_TIME_ZONE`, 24-hour clock. `formatCeremony` includes the label, so the three places cannot drift apart.
3. Use them in `src/app/(authed)/oscars/results/page.tsx`, `src/components/oscars/oscar-ballot-form.tsx`, `src/lib/actions/oscars/submit-ballot.ts` (message text only), `src/components/oscars/oscar-summary.tsx` and `src/components/oscars/oscar-results-view.tsx`.
4. `tests/e2e/seed.ts`: ballots get `submittedAt` at 01:00Z, which is the day before in Argentina.
5. Docs: the two rules above, and one line in `docs/CONVENTIONS.md`.

**Tests**

- `src/lib/oscars/format-dates.test.ts`, first: with the process in UTC and in another zone, the ceremony shows the time the admin typed (through `argentinaLocalToUtc`), and a ballot sent at 01:00Z shows the day before.
- `submit-ballot.test.ts` and `oscar-ballot-form.test.tsx`: the blocked message and banner show the Argentina time.
- `tests/e2e/oscars.spec.ts` (nightly): a member who voted at 01:00Z sees the Argentina day on `/oscars` and `/oscars/results`, with no hydration error. The fixtures already fail on console errors.

**Browser test.** `pnpm test:e2e`, before and after the fix, with the servers in UTC. PR 236 added that setting. No real ballot is sent.

**Docs.** `docs/BUSINESS_LOGIC.md`, `docs/DECISIONS.md`, `docs/CONVENTIONS.md`.

**CI time.** One small unit test file with no DOM. The browser tests run nightly, not on PRs.

**Out of scope.** The cutoff rule, how the ceremony is stored, and dates outside Oscalos.
