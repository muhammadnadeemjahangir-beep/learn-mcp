# Check of step-05-relational-databases before commit

Checked on 2026-12-29 (00:32 PKT) with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** a Claude Code session on your computer. The checker's selftest passed 38 of 38.

**What is reused and what is fresh:** no step file changed after `step-check.md` was saved (2026-12-29 00:18 PKT; the newest file before it is `NOTES.md`, 00:17), and its seal is intact. So the typecheck and test results (73 passed) are reused from that report, not run again. The file, git, secret, rule and live checks were run again at 00:32 PKT, without saving over the report.

## 1. What the code found

9 exceptions in the saved report:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but empty: `Practice:` (`NOTES.md`, line 93).
- [ ] **"NOTES.md: the reflection line on what you learned is missing or empty"**. The line is empty: `- What I learned:` (`NOTES.md`, line 97).
- [ ] **"NOTES.md: the reflection line on what you will learn next on your own is missing or empty"**. The line is empty: `- What I will learn next on my own:` (`NOTES.md`, line 99).
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing of this step is committed yet. The file exists and is in the list of new files.
- [ ] **"Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it"** (twice: `.dev.vars`, line 3, and `.env.step-05`, line 2). Likely your real local values. Git ignores both files (`.gitignore`, lines 12 and 16), and a dry run of `git add` leaves them out.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (twice). One is `.dev.vars`, line 1, which is ignored. The other looks like a false alarm, a made-up test value: `BETTER_AUTH_SECRET: "a-test-only-secret-that-protects-nothing"` (`vitest.config.ts`, line 31).
- [ ] **"The live server (--live): it couldn't be reached (URLError: <urlopen error _ssl.c:1015: The handshake operation timed out>)"**. Likely a short network failure. See below.

**The fresh live check got a different result.** It reached the server and gave two exceptions in place of the timeout, so 10 in all: "it answered HTTP 403, not 401: clients only start sign-in on a 401" and "no `resource_metadata="…"` in the WWW-Authenticate header, so Claude and ChatGPT can't find where to sign in". Likely because Cloudflare refuses the checker's Python client, as it did in Step 01.

**Separate evidence, from `curl` without signing in (it doesn't replace the code's result):**

| Request | Answer |
| --- | --- |
| `tools/list`, no token | 401, with `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-05.muhammadnadeemjahangir.workers.dev/.well-known/oauth-protected-resource/mcp"` |
| That metadata address | 200, naming the authorization server `https://learn-mcp-step-05.muhammadnadeemjahangir.workers.dev/api/auth` |
| `tools/list`, a made-up token | 401, `error="invalid_token"` |

## 2. Claude's review: leads to check yourself

The Submission checklist, in the README's order:

- [ ] **Fork synced with the bootcamp repo.** Evidence missing: as last fetched (2026-12-29 00:11 PKT), `upstream/main` has 9 commits that your `main` doesn't. They change this step's README (a new section, "Talk it through with your teacher", before the practice questions), `AGENTS.md` and `SUBMITTING.md`. This step's checklist is the same in both.
- [ ] **All code in the step folder and pushed.** Evidence missing: only `README.md` is committed. Everything else is new.
- [ ] **No secrets committed.** Evidence found: the two example files hold placeholders, `postgresql://user:password@host/neondb?sslmode=require` (`.dev.vars.example`, line 5; `.env.example`, line 3).
- [ ] **Deployed, and the `/mcp` URL works.** Evidence found: the `curl` answers above, and the screenshots.
- [ ] **The migrations run cleanly on a fresh Neon branch.** Can't tell from the files. The tests run all four on an empty Postgres (`await migrate(client);`, `test/postgres.ts`, line 53), and `claude.png` shows the online database with the same row counts as the migrations (123 orders, 292 order items, 279 spreadsheet rows). I didn't connect to Neon.
- [ ] **NOTES.md has the 1NF, 2NF and 3NF walkthrough and the ER diagram.** Evidence found: "The walkthrough: from a spreadsheet to 3NF" (`NOTES.md`, line 27) and `erDiagram` (line 50).
- [ ] **Works in Claude.** Evidence found: `claude.png` and `claude-2.png` show the connector's tools being used.
- [ ] **Works in ChatGPT.** Evidence found: `chatgpt.png` says "I used the Step 05 Connector", and `chatgpt-2.png` answers a question.
- [ ] **Screenshots: explaining the schema and answering a business question, in both.** Evidence found: the schema in `claude.png` and `chatgpt.png`, the top 3 customers of November in `claude-2.png` and `chatgpt-2.png`. Both apps give the same figures (180,220, 157,070 and 60,320). I looked at all 12 pictures and saw no email address, key or other chat.
- [ ] **NOTES.md starts with the live `/mcp` URL.** Evidence found: line 3.
- [ ] **Reflection, three lines in your own words.** Evidence missing for two of the three. The second is there and reads as your own: "I didnt stuck but yes , testing took more time." (line 98). It doesn't yet say how you got past it, which the item asks for.
- [ ] **Tagged `step-05-done` and pushed.** Not yet. The newest step tag is `step-04-done`.
- [ ] **Submitted through the form.** Can't tell from the files.

NOTES.md:

- [ ] **Two more empty answers, which the code half doesn't check.** Quote: "(my words)" under "What I built and how to run it" (line 9) and under "My decisions" (line 25). `SUBMITTING.md`, section 9, asks for "A short explanation, in your own words, of what you built, the choices you made and how to run it".
- [ ] **A date that doesn't match the data.** Quote: "Basmati Rice went from 1,850 to 1,990 in July." (line 45). In `0001_flat_sales.sql` the last sale at 1,850 is on 2026-05-19 and the first at 1,990 is on 2026-08-12, with no sale of it in June or July. The data shows only that the price changed between those days.
- [ ] **"Last year's revenue"** (line 45): every sale in the data is from 2026. Check whether you mean past revenue.
- [ ] **The other numbers match the migration:** 279 rows, 292 after 1NF, 27 rows with Karachi and 24 with Hyderabad, row 16, and Saffron 1g only in SO-1071.
- [ ] **Text that Claude wrote.** The walkthrough says so: "Written by Claude, as instruction 5 of the step asks." (line 29). The run commands (lines 13 to 21) are in the same style, with no such note.

Tenant isolation:

- [ ] **Where the company comes from, traced for `answer_business_question`.** `const orgId = claims[COMPANY_CLAIM];` (`src/index.ts`, line 32), after `requireMcpAuth` has checked the token. Membership is read again on each request: `await findRole(env.AUTH_DB, userId, orgId)` (line 35). Then `answerQuestion(query, caller.orgId, question, { from, to, limit })` (`src/server.ts`, line 120), and `WHERE o.org_id = $1` (`src/sales.ts`, line 20). No tool takes a company or user ID.
- [ ] **Every business table carries `org_id`.** Evidence found: it is the first column of the primary key in all five tables and in `staging.flat_sales`, and it is in every foreign key, such as `FOREIGN KEY (org_id, customer_id) REFERENCES customers (org_id, customer_id)` (`0004_third_normal_form.sql`, line 49).
- [ ] **SQL is fixed, with values as parameters.** One place builds SQL from pieces: `SELECT ${flat} AS label` (`src/sales.ts`, line 189). The pieces come from the constant `COMPARISONS` (line 174), picked by an enum. Check: read that list.
- [ ] **Read-only.** Quote: `await client.query("BEGIN READ ONLY");` (`src/db.ts`, line 20), and all four tools set `readOnlyHint: true`. The code doesn't show which Neon role the server signs in with. If it is the owner, this line is what stops a write until Step 6 adds a smaller role and row-level security.

Tests:

- [ ] **Another company's data.** `test/sales.test.ts` gives Sara's company rows with the same ID numbers as Ali's, then calls every question as both: `expect(JSON.stringify(forSara)).not.toMatch(/Karachi|Lahore|Basmati|Saffron|SO-1/);` (line 280). It also sends Ali's company ID as an input from Sara (line 289).
- [ ] **What that test can't see.** It looks for names, so a leak of only numbers would pass it. Exact totals cover most of that gap: Sara's revenue must be exactly 700 (line 285). One number isn't pinned: `["order_items", expect.any(Number)]` (line 169), so a missing company filter on that count would not fail a test. The SQL today does have the filter (`src/sales.ts`, line 137).
- [ ] **No empty or skipped tests.** I found no `.skip`, `.only` or `expect(true)`. Totals are worked out again from the spreadsheet in TypeScript, without the server's SQL.

Tools:

- [ ] **Names, descriptions and schemas.** They say when to use each tool and point to the other one. Inputs are an enum, real dates and a limit from 1 to 50.
- [ ] **A silent limit.** `compare_designs` stops at 50 rows (`LIMIT 50`, `src/sales.ts`, line 200) and doesn't say when it cuts the list, while `answer_business_question` does (`more`). It can't happen with the sample data (12 customers).

## 3. Not checked

- The typecheck and tests were not run again (see the top).
- The other test prompts of instruction 7 (two more business questions, and why one customer had two cities): no screenshot shows them, and the checklist doesn't ask for one.
- Neon and D1 themselves, and the secrets set on the online server.
- The fork's page on GitHub. The git comparison uses the last fetch.

## 4. Your decisions

- [ ] The four empty answers, in your own words (`NOTES.md`, lines 9, 25, 97 and 99), and whether to add to line 98.
- [ ] Whether to correct "in July" (`NOTES.md`, line 45).
- [ ] Whether to commit the seven extra pictures, `Question_1_chatgpt_b` to `e` and `g` to `i`. The checklist doesn't need them.
- [ ] Whether to sync your fork before or after this commit.
- [ ] Whether to answer the practice questions now. They aren't graded.
