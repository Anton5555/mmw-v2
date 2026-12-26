# Documentation index

Start at [CLAUDE.md](../CLAUDE.md). These files describe the working tree. A chat can be newer than this checkout; when that happens, [HISTORY.md](HISTORY.md) says so.

Labels used throughout:

| Label | Meaning |
| --- | --- |
| **Verified** | Matches this working tree (code, schema, or config). |
| **Historical** | True when it was decided or written. Not current behavior. |
| **Unverified** | From a chat or an older doc, and not confirmed in this tree. |

## Current reference

| Doc | What it is for |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, request path, data access, feature map, where code lives. |
| [BUSINESS_LOGIC.md](BUSINESS_LOGIC.md) | Scoring, phases, eligibility, and other product rules. |
| [DECISIONS.md](DECISIONS.md) | Choices and rejected approaches, with the reason. |
| [CONVENTIONS.md](CONVENTIONS.md) | Migrations, auth, tests, env, local database practice. |

## Older write-ups

Keep these. Do not treat them as the only source of truth.

| Doc | Status |
| --- | --- |
| [IMDB_LTA.md](IMDB_LTA.md) | Original nominate → score → rank plan. The banner at the top lists rules that later changed. |
| [MAM_IMPORT.md](MAM_IMPORT.md) | Runbook for generating and importing MAM picks, reviews and special mentions from the JSON/CSV sources. |
| [SUPABASE_REALTIME.md](SUPABASE_REALTIME.md) | How to enable Realtime for `OscarCategory` and `OscarBallot` after a database reset. |
| [superpowers/specs/2026-11-09-imdb-lta-admin-votes-design.md](superpowers/specs/2026-11-09-imdb-lta-admin-votes-design.md) | Design for the read-only admin votes page. The page exists; filters and lote tabs were added afterwards. |

## Decided, not built yet

Open GitHub issues labelled `decision` (`gh issue list --label decision`). `/simple:decide` writes them, with no branch or PR. They are direction, not current behavior: the PR that builds one closes it and moves its rule into BUSINESS_LOGIC and its reason into DECISIONS. Issues also labelled `decision:docs-only` have nothing to build and get recorded in DECISIONS by the next PR that edits it.

## Backlog

Bugs and ideas not decided yet are open GitHub issues: `bug` for something broken, `idea` for a possible change, plus one `area:*` label for the section of the app. The issue forms (`.github/ISSUE_TEMPLATE/`) are in Spanish so members can file them; the repo is public, so issues never carry member names, emails or scores. The [MMW v2 board](https://github.com/users/Anton5555/projects/1) shows them by status. `/simple:feature #N` builds one and its PR closes it. Once an idea is agreed but not built, record it with `/simple:decide`.

## Plans

`docs/plans/YYYY-MM-DD-<slug>.md` are the approved plans the `/simple:feature` workflow writes for Large changes, committed with the change. Like the specs above, each is true for the day it was approved; what was built afterwards is in the current reference docs.

## History

| Doc | What it is for |
| --- | --- |
| [HISTORY.md](HISTORY.md) | Superseded rules, data incidents, and ideas that were discussed and not built in this tree. |

`README.md` is the public project overview (features, engineering highlights, agentic workflow) plus the test/CI section and database setup. The MAM import runbook is [MAM_IMPORT.md](MAM_IMPORT.md); its commands match `package.json`. The sentence there that a special mention can coexist with a regular pick for the same participant and movie does not match the schema: `MamPick` is unique on `(participantId, movieId)`.
