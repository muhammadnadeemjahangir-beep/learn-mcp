# Checker report: step check of step-05-relational-databases

Made by the work-checker skill (scripts/check.py). No AI: the same files always give the same report. Saved unedited; to change it, run the check again.

**Read:** `step-05-relational-databases\README.md` (its Submission checklist); the files in `step-05-relational-databases`; git (tracked files, tags, changes); `npm run typecheck`, `npm test` and the architecture check; the live /mcp URL, called without signing in

## Exceptions to look into (9)

- [ ] NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)
- [ ] NOTES.md: the reflection line on what you learned is missing or empty
- [ ] NOTES.md: the reflection line on what you will learn next on your own is missing or empty
- [ ] Git: no package-lock.json committed: pin versions
- [ ] Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it
- [ ] Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it
- [ ] The live server (--live): it couldn't be reached (URLError: <urlopen error _ssl.c:1015: The handshake operation timed out>): is it deployed, and is the URL in NOTES.md right? (If the computer running the check has no network access, this line says nothing about the server.)

## What the code checked

**Files the step asks for**

| Check | Result |
| --- | --- |
| `package.json` | yes |
| `cloudflare.config.ts` | yes |
| `tsconfig.json` | yes |
| `NOTES.md` | yes |
| `claude.png` | yes |
| `chatgpt.png` | yes |
| `.dev.vars.example` | yes |

**NOTES.md**

| Check | Result |
| --- | --- |
| NOTES.md starts with the live /mcp URL | yes |
| The URL is this step's Worker | yes |
| A Route line (one route kept) | yes |
| An Hours line with your hours | yes |
| Practice answers line (`Practice: 1 B, 2 D, …`) | **no**: no `Practice:` line: step 22's scorer reads it (not graded) |
| Reflection: what you learned | **no**: the reflection line on what you learned is missing or empty |
| Reflection: what was hard and how you got past it | yes |
| Reflection: what you will learn next on your own | **no**: the reflection line on what you will learn next on your own is missing or empty |

**Git**

| Check | Result |
| --- | --- |
| `.dev.vars` (local secrets) is not committed | yes |
| `.env` is not committed | yes |
| `node_modules/` is not committed | yes |
| `.wrangler/` is not committed | yes |
| `.cloudflare/` is not committed | yes |
| `dist/` (build output) is not committed | yes |
| A lockfile is committed | **no**: no package-lock.json committed: pin versions |
| Tag step-05-done | not checked: not tagged yet: tag the commit in GitHub Desktop once the step is finished |
| Everything is committed | not checked: 26 changed or new file(s) not committed yet (review them in GitHub Desktop) |

**Secrets**

| Check | Result |
| --- | --- |
| `step-05-relational-databases/.dev.vars` line 3 | **no**: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it |
| `step-05-relational-databases/.dev.vars` line 1 | **no**: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it |
| `step-05-relational-databases/.env.step-05` line 2 | **no**: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it |
| `step-05-relational-databases/vitest.config.ts` line 31 | **no**: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it |

**The bootcamp's stack and tenancy rules (AGENTS.md)**

| Check | Result |
| --- | --- |
| No wrangler config: the step is configured in cloudflare.config.ts | yes |
| No wrangler dependency | yes |
| compatibilityDate is set in cloudflare.config.ts | yes |
| No nodejs_compat flag (on by default from 2026-08-04) | yes |
| The Worker is named learn-mcp-step-05 | yes |
| No earlier step's name left in the config | yes |
| MCP SDK v2 (@modelcontextprotocol/server), not v1 | yes |
| No deprecated McpAgent class | yes |
| The server uses createMcpHandler | yes |
| Zod 4 is a dependency | yes |
| Input schemas are wrapped in z.object(...) | yes |
| package.json has a `dev` script | yes |
| package.json has a `deploy` script | yes |
| package.json has a `typecheck` script | yes |
| The deploy script uses cf, not wrangler | yes |
| No data kept in the Worker's memory between requests | yes |
| No tool input takes a company or user ID | yes |

**Typecheck, tests and architecture (--run)**

| Check | Result |
| --- | --- |
| `npm run typecheck` passes | yes |
| `npm test` passes | yes |
| `test` summary | yes: Test Files  2 passed (2) / Tests  73 passed (73) / Duration  34.68s (tests 62%, transform 32%, import 6%) |

**The live server (--live)**

| Check | Result |
| --- | --- |
| The live server answers at `https://learn-mcp-step-05.muhammadnadeemjahangir.workers.dev/mcp` | **no**: it couldn't be reached (URLError: <urlopen error _ssl.c:1015: The handshake operation timed out>): is it deployed, and is the URL in NOTES.md right? (If the computer running the check has no network access, this line says nothing about the server.) |


Seal (lets `stepcheck` confirm this report is unedited): ca70e8b664de3e8b
