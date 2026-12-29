# Check of step-06-neon-production before commit

Checked on 29 December 2026 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** on your computer, in your clone, with `--run` and `--live`. The checker's selftest passed first (38 of 38).

## 1. What the code found

9 exceptions. For each one, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but empty: "Practice:" (`NOTES.md`, line 49). Optional.
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet. `package-lock.json` exists and git doesn't ignore it. Check that it is ticked in GitHub Desktop.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (`.dev.vars`, line 1). Likely your real local secret, in the right place. `.gitignore` line 12 ignores the file, and it is in no commit.
- [ ] **"Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it"**, three times (`.env`, `.env.step-06` and `.env.step-06-dev`, line 2 of each). Likely your real local connection strings, in the right place. `.gitignore` lines 15 and 16 ignore them, and they are in no commit.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (`vitest.config.ts`, line 42). Looks like a false alarm: the value is a label for the tests, and it says itself that it "protects-nothing". This file will be committed.
- [ ] **"The live server (--live): it answered HTTP 403, not 401: clients only start sign-in on a 401"**. Looks like a false alarm: Cloudflare refuses the checker's Python client before your Worker sees it. See the curl results below.
- [ ] **"The live server (--live): no `resource_metadata="…"` in the WWW-Authenticate header, so Claude and ChatGPT can't find where to sign in"**. Same cause.

**The same live check with curl, without signing in.** This is separate from the code's report and doesn't change its result:

| Request | Answer |
| --- | --- |
| `tools/list` with no token | `HTTP/1.1 401 Unauthorized`, with `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-06.muhammadnadeemjahangir.workers.dev/.well-known/oauth-protected-resource/mcp"` |
| That metadata address | `HTTP/1.1 200 OK`, with `"authorization_servers":["https://learn-mcp-step-06.muhammadnadeemjahangir.workers.dev/api/auth"]` |
| `tools/list` with a made-up token | `HTTP/1.1 401 Unauthorized`, `error="invalid_token"` |
| No token, calling itself Python | `HTTP/1.1 403 Forbidden`, `error code: 1010` |

## 2. Claude's review: leads to check yourself

The Submission checklist, in the README's order:

- [ ] **Fork synced.** Evidence found: after a fetch, your branch has every commit of the bootcamp's `main` (0 behind).
- [ ] **All code in the step folder and pushed.** Evidence missing: the code is in the folder, but only `README.md` is committed. Your commit and push are still to do.
- [ ] **No secrets committed.** Evidence found: the four secret files are ignored and in no commit. `.dev.vars.example` line 3 and `.env.example` line 5 hold placeholders only.
- [ ] **Deployed, and the `/mcp` URL works.** Evidence found: the 401 answers above, and the screenshots. I didn't sign in myself.
- [ ] **Row-level security forced, no BYPASSRLS, and both checks catch each planted bug.** Evidence found, in the files and the test run:
  - All six business tables have "ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY", with "USING (org_id = current_setting('app.tenant_id', true))" and the same `WITH CHECK` (`db/migrations/0006_row_level_security.sql`, lines 23 to 51).
  - "ALTER ROLE sales_connector NOBYPASSRLS NOCREATEDB NOCREATEROLE" (`db/migrations/0005_connector_role.sql`, line 17). A test expects "rolbypassrls: false" and "memberships: 0" (`test/roles.test.ts`, line 30).
  - The three planted bugs are tests of their own (`test/isolation.test.ts`, lines 150, 163 and 178). See the first lead below for one gap.
  - Can't tell from the files: whether the live Neon branch has the same policies. I didn't query it.
- [ ] **Works in claude.ai or Claude Desktop.** Evidence found: `claude.png` shows "used Step 06 Connector 2 times".
- [ ] **Works in ChatGPT.** Evidence found: `chatgpt.png` shows "using Step 06 Connector".
- [ ] **Screenshots show paging and creating an order in both.** Evidence found. Claude: page 1 (`claude.png`), page 2 (`claude-2.png`), order SO-1124 at the catalog price (`claude-3.png`). ChatGPT: pages 1 and 2 (`chatgpt.png`), order SO-1128 (`chatgpt-2.png`). I saw no email address, key or other chat in them.
- [ ] **NOTES.md starts with the live URL.** Evidence found: "Live server: https://learn-mcp-step-06.muhammadnadeemjahangir.workers.dev/mcp" (`NOTES.md`, line 3).
- [ ] **Reflection.** Evidence found: all three lines are filled in (`NOTES.md`, lines 53 to 55). Whether they are in your own words is for you to say.
- [ ] **Tagged `step-06-done` and pushed.** Evidence missing: no such tag yet. It comes after the commit.
- [ ] **Submitted through the form.** Can't tell from the files.

Then the other leads:

- [ ] **The query check never runs a successful `create_order`.** The list of calls it checks leaves this tool out, and the test that makes sure every tool is tried adds the name by hand: "const tried = new Set([...calls.map((c) => c.name.split(" ")[0]), "create_order"]);" (`test/isolation.test.ts`, line 84). With the login that skips row-level security, `create_order` runs only with a customer or product that doesn't exist (lines 88 to 98), so it stops before the later queries. If "FROM orders WHERE org_id = $1" (`src/orders.ts`, line 85) or the company match on line 96 lost its filter, I expect no test to notice. The filters are there today, and row-level security stands behind them, so this is a gap in the test and not a leak. I read this in the code and didn't plant the bug. Check: which test would fail if you removed the filter on line 85?
- [ ] **"My decisions" has no reason.** Quote: "One decision I made or agreed with was to use a separate database role with limited permissions." (`NOTES.md`, line 25). It agrees with the code. The notes layout asks for the choices "and why" (`docs/notes-template.md`, line 19). "What I built" also names only row-level security (`NOTES.md`, line 9), not the three tools or Hyperdrive. The rubric gives a point for NOTES.md "in your own words" (`SUBMITTING.md`, line 138).
- [ ] **Two sections of NOTES.md say that Claude wrote them.** Quotes: "Written by Claude, from the test runs." (`NOTES.md`, line 29) and "Written by Claude, from checks on 29 December 2026." (line 41). The label is honest. But the step asks you to "explain in NOTES.md which check catches which bug" (`README.md`, instruction 6). Check: is there a line of yours under the table that says why the matrix misses the third bug?
- [ ] **Part of the bug table has no test behind it.** The tests confirm what the matrix does with all three bugs, and that the query check catches the third. No test asserts the query-check column for the first two bugs (`NOTES.md`, lines 33 and 34). From the code, both entries look right.
- [ ] **The database password goes through a command line.** Quote: "const made = cf("hyperdrive", "create", "--body", JSON.stringify(request));" (`scripts/connector.ts`, line 73). The step asked for a `hyperdrive.json` without the password and a command that you run yourself. The script makes the password itself and hides it in its output, but for a moment other programs on your computer could read it in the list of running commands. It also turns caching off: "caching: { disabled: true }" (line 71).

What I read and have no lead on:

- The company comes only from the verified token: "const orgId = claims[COMPANY_CLAIM];" (`src/index.ts`, line 32), and the role is read again from the database on every request (line 35).
- Sales queries go through one helper, which runs "SELECT set_config('app.tenant_id', $1, true)" inside the transaction (`src/db.ts`, line 49). The only database client in `src/` is on line 39 of that file.
- `create_order` takes no price, and refuses one. The price is copied inside Postgres: "SELECT p.org_id, $2, p.product_id, item.quantity, p.price" (`src/orders.ts`, line 94).
- The isolation tests act as another company, and would fail if row-level security were turned off or its policies removed: they check that it is forced and that a company still sees its own rows (`test/matrix.ts`, lines 32 and 36). I found no skipped or empty test.

## 3. Not checked

- The live Neon branch: its policies, the connector role, and the rows. I read only the migrations.
- The live Hyperdrive config, including whether caching is really off, and the three connections that NOTES.md describes.
- The deployed secrets, and whether the deployed code is the same as the code in this folder.
- Anything behind sign-in on the live server. The screenshots are the evidence for that.
- The submission form, and who wrote which words in NOTES.md.

## 4. Your decisions

- [ ] Whether to add your reason to "My decisions", and a line of your own under the bug table (`NOTES.md`).
- [ ] Whether to close the `create_order` gap in the query check now, or note it and leave it for step 7's cross-tenant tests.
- [ ] Whether the same order sent twice may stay two orders. The tool says so openly: "Each call saves another order, so never repeat a call that worked." (`src/server.ts`, line 271), with `idempotentHint: false` (line 308). The step doesn't ask for more. If you keep it, it would fit under "My decisions".
- [ ] Whether to fill in the `Practice:` line. It isn't graded.
