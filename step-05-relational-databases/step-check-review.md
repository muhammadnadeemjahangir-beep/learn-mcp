# Check of step-05-relational-databases before the tag

Checked on 2026-12-29 (14:53 PKT) with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**What is fresh and what is reused:** the file, notes, git, secret, rule and live checks, the typecheck and the 73 tests were all run again. The notes on tenant isolation, tests and tools are from the review of 00:32 PKT the same day, because no code changed after it.

## 1. What the code found

8 exceptions:

- [ ] **No `Practice:` answers.** The line is there but empty. The questions are not graded.
- [ ] **Local secrets, four exceptions.** Three are in `.dev.vars` (lines 1 and 3) and `.env.step-05` (line 2), which Git ignores. The fourth was this file's earlier version, which quoted a made-up test value. That quote is removed.
- [ ] **A made-up test value** in `vitest.config.ts`, line 31. It protects nothing.
- [ ] **The live server answered 403 to the checker, not 401** (two exceptions). Likely because Cloudflare refuses the checker's Python client, as it did in Step 01. A `curl` call without signing in got 401 in the same run. This is separate evidence and doesn't replace the code's result.

## 2. Claude's review: leads to check yourself

The Submission checklist:

- [ ] **Fork synced.** Evidence found: `upstream/main` has no commits that this `main` lacks.
- [ ] **Code committed and pushed, no secrets.** Evidence found: the code is in commit `ab62b64`. The example files hold placeholders only.
- [ ] **Migrations on a fresh Neon branch.** Can't tell from the files alone. The tests run all four on an empty Postgres (`test/postgres.ts`).
- [ ] **Walkthrough and ER diagram.** Evidence found in `NOTES.md`. The walkthrough says that Claude wrote it.
- [ ] **Works in Claude and ChatGPT, with screenshots.** Evidence found: `claude.png`, `claude-2.png`, `chatgpt.png` and `chatgpt-2.png` show the schema and a business question, with the same figures in both.
- [ ] **Reflection and notes in your own words.** Evidence found: every line is filled in. "What was hard" doesn't say how you got past it, which the item asks for.
- [ ] **Tagged `step-05-done` and pushed.** Not yet.
- [ ] **Submitted through the form.** Can't tell from the files.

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

- The two other business questions, and why one customer had two cities: no screenshot shows them, and the checklist doesn't ask for one.
- Neon and D1 themselves, and the secrets set on the online server.

## 4. Your decisions

- [ ] Whether to add a few words to "What was hard" about how you got past it.
- [ ] Whether to keep the seven extra ChatGPT pictures. The checklist doesn't need them.
- [ ] Whether to answer the practice questions. They aren't graded.
