# Nominación extra open until the end of the year

**Goal:** the admin opens the nominación extra today (Dec 24) and members have until Dec 31 2026, 23:59 Argentina time, to pick. The previous rule ended the window 3 days after opening, over Christmas.

**Decisions**
- The deadline is a fixed date in code (`IMDB_LTA_BONUS_ENDS_AT`), the same whichever day it is opened, and is updated each season with its label.
- A first open after that date is refused, so a stale date cannot burn the one-shot window.
- A first open exactly at the deadline is allowed, since `now === endsAt` still counts as open.

**Rules touched:** one round per season, soft deadline closed by hand, open only during `RATING_OPEN`, eligibility and one final pick. All unchanged except the length.

**Changes**
1. `src/lib/validations/imdb-lta.ts`: deadline constant and label replace `IMDB_LTA_BONUS_WINDOW_DAYS`.
2. `src/lib/api/imdb-lta-bonus.ts`: store the fixed `endsAt`; refuse a late first open.
3. `imdb-lta-admin-bonus-panel.tsx`: copy says "hasta el 31 de diciembre".
4. `bonus-nomination.ts`: comment only.

**Tests:** integration tests for the fixed deadline, two opening days, and the refused late open.

**Docs:** BUSINESS_LOGIC and DECISIONS, nominación extra sections.

**Out of scope:** a date picker, extending an opened window, and the stale comment in `prisma/schema.prisma`.
