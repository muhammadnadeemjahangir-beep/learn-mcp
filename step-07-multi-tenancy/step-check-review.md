# Check of step-07-multi-tenancy before commit

Checked on 30 December 2026 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** the local clone, with `--run` and `--live`. The checker's self-test passed first (38 of 38).

## 1. What the code found

12 exceptions. The typecheck passed, and so did the tests: 202 of 202, in 8 files. For each exception, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but empty: "Practice:" (`NOTES.md`, line 32). It doesn't block the commit.
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet. The file exists and git doesn't ignore it; check that it is ticked in GitHub Desktop.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (twice).
  - `.dev.vars`, line 1: likely your real local secret, where it belongs. Git ignores the file.
  - `vitest.config.ts`, line 45: likely a false alarm. The value says itself that it is for tests only and protects nothing.
- [ ] **"Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it"** (six times): `.env` lines 2 and 3, and line 2 of `.env.step-07`, `.env.step-07-dev`, `.env.tenant-retailer` and `.env.tenant-retailer-dev`. Likely real, and in the right place: `.gitignore` lines 15 and 16 cover all five files, and the git history of this clone holds only `.example` versions.
- [ ] **"The live server (--live): it answered HTTP 403, not 401: clients only start sign-in on a 401"**. Likely a false alarm: Cloudflare blocks the checker's Python client (error 1010) before the call reaches the server. See the curl check below.
- [ ] **"The live server (--live): no `resource_metadata="…"` in the WWW-Authenticate header, so Claude and ChatGPT can't find where to sign in"**. The same likely cause.

### Claude's own check with curl (not part of the code's report)

Without signing in, at the `/mcp` URL in `NOTES.md`:

| Call | Answer |
| --- | --- |
| `tools/list` with no token | 401, and `WWW-Authenticate` names the resource metadata |
| The resource metadata | 200, and it names an authorization server (`…/api/auth`) |
| The authorization server's own metadata | 200 |
| `tools/list` with a made-up token | 401, `invalid_token` |
| The same call with a Python client's name | 403, `error code: 1010`, which explains the two exceptions |

## 2. Claude's review: leads to check yourself

One line per Submission checklist item, in the README's order:

- [ ] **Fork synced.** Evidence found: after a fetch, this clone is 0 commits behind `panaversity/learn-mcp`.
- [ ] **Code in the folder and pushed.** Evidence missing: the code is in the folder, but nothing in it is committed or pushed yet.
- [ ] **No secrets committed.** Evidence found: the files that hold secrets are all ignored by git, and none is in the list of files to commit.
- [ ] **Deployed, and the URL works.** Evidence found: the curl check above. The last deploy (30 December, 02:59 Pakistan time) is newer than every file in `src/`.
- [ ] **TENANCY.md: comparison, decision, test results.** Evidence found: "## The three ways" (line 5), "## The decision" (line 18) and "202 tests passed, 34 of them in `test/tenancy/`" (line 61). The 202 matches today's run.
- [ ] **Tenant isolation.** Evidence found, in the code and the tests: see "How the isolation holds" below.
- [ ] **Works in Claude.** Evidence found: `claude.png` to `claude-5.png`.
- [ ] **Works in ChatGPT.** Evidence found: `chatgpt.png` and `chatgpt-2.png`.
- [ ] **Screenshots: two users, own data only, a cross-company request refused.** Evidence found in both clients.
  - `claude.png`: Karachi Distributor, 123 orders, and LR-1123 isn't found.
  - `claude-2.png`: Lahore Retailer, 91 orders, and SO-1001 isn't found.
  - `claude-3.png` and `claude-4.png`: one person in both companies, each picked in turn. An admin's change is saved in `claude-4.png`.
  - `claude-5.png`: the server's own 403 answer to a member.
  - `chatgpt.png` (123 orders) and `chatgpt-2.png` (91 orders): the same two checks. Neither names the company, so only the numbers show which one it is.
  - I saw no email address, key or other chat in any of them. `NOTES.md` doesn't mention the screenshots.
- [ ] **NOTES.md starts with the live URL.** Evidence found: line 3.
- [ ] **Reflection.** Evidence found: three lines, 36 to 38. See the NOTES.md leads below.
- [ ] **Tagged `step-07-done` and pushed.** Evidence missing: the tag is not in this clone or on GitHub. It comes after the commit.
- [ ] **Form.** Can't tell from the files.

### How the isolation holds

- [ ] **The company comes from the verified token.** "const orgId = claims[COMPANY_CLAIM];" (`src/index.ts`, line 38). No tool's input has a company or user ID.
- [ ] **Membership and role are read on every request.** "? await resolveTenant(env.AUTH_DB, { orgId, userId })" (`src/index.ts`, line 44).
- [ ] **Row-level security is forced, with both rules, on all seven business tables.** For example "ALTER TABLE orders ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;" (`db/migrations/0006_row_level_security.sql`, line 38), and `company_settings` in `0007_company_settings.sql`, lines 14 to 17.
- [ ] **The company is set for one transaction, in one helper.** "SELECT set_config('app.tenant_id', $1, true)" (`src/db.ts`, line 49).
- [ ] **Hyperdrive caching is off.** "caching: { disabled: true }," (`scripts/connector.ts`, line 80). I also read both online configs without changing them: both say `"disabled": true`, log in as `sales_connector`, and point to different Neon hosts.
- [ ] **The retailer goes to its own database, with no fallback.** "if (!binding?.connectionString) throw new Error(" (`src/router.ts`, line 15).
- [ ] **Cache keys start with the company.** "name("org", ctx.orgId, ...parts);" (`src/names.ts`, line 14).
- [ ] **The cross-tenant tests really act as another company.** Each side signs in as its own person with its own token. Arrange: "const [me, other] = get();" (`test/tenancy/cross-tenant.test.ts`, line 88). Assert: "toMatchObject({ orders: [], matching: { orders: 0 } });" (line 91). I found no skipped, empty or `expect(true)` tests.

### Other leads, the most useful first

- [ ] **TENANCY.md says more about the logs than the code does.** The record says "Tool name, company, user and error code." (`TENANCY.md`, line 49). The tools log only the name and the error: "console.error(`${tool} failed:`, safeError(error));" (`src/server.ts`, line 85). `AGENTS.md` also asks for log fields that start with the company. Check: should the code log the company, or should the record change?
- [ ] **One test's title promises more than it tests.** "after being removed from it, with a token, a refresh or a new sign-in" (`test/tenancy/cross-tenant.test.ts`, line 160). Its body tries the token and a new sign-in, but no refresh; `exchange` is imported on line 10 and never used. A refresh after removal is tested elsewhere (`test/company.test.ts`, line 153, and `test/auth.test.ts`, line 108). Check: is that enough for you, or should this suite try it too?
- [ ] **That same test accepts any error.** "await expect(tokenFor(guest, other.person.orgId)).rejects.toThrow();" (line 172). An unrelated failure would pass too. Check: should it name the refusal it expects?
- [ ] **NOTES.md and TENANCY.md give different reasons for the retailer's database.** "because it needs better performance, isolation and independent scaling" (`NOTES.md`, line 28), but "because its contract asks for one" (`TENANCY.md`, line 21). Stockroom's ask in the README says that the retailer insists on it. Check: which reason would you defend?
- [ ] **TENANCY.md still calls the retailer's project a plan.** "The dedicated database is planned as a **separate Neon project**" (`TENANCY.md`, line 24). The online configs already use two different hosts. Check: is it built now?
- [ ] **`describe_schema` says PKR to every company.** "Today''s catalog price in PKR. It can change." (`db/migrations/0004_third_normal_form.sql`, line 108) reaches the model as a column note, although each company now sets its own currency. Check: what would a company that uses USD be told?
- [ ] **"Today" is Pakistan's day for every company.** "timeZone: "Asia/Karachi"" (`src/server.ts`, line 32) decides the default date of an order and what counts as the future. Check: is that a limit to write down?
- [ ] **The member list stops at 100 without saying so.** "ORDER BY u."name", u."id" LIMIT 100" (`src/tenant.ts`, line 82), and the tool then reports the number it got as the number of members (`src/company-tools.ts`, line 129).

### NOTES.md, line by line

The file was last saved at 04:29 on 30 December, and the lines that were waiting for you now have text.

- **Empty:** line 32, "Practice:" (not graded).
- **Unfinished:** none cut off. Line 5, "Hours: around 8", gives a total only; the template asks for hours in class, at home and in total.
- **Factually wrong:** nothing clearly wrong. Line 28 doesn't match `TENANCY.md` (see above).
- **Marked as written by Claude:** none. I can't tell from the file who wrote a line.
- **Very general:** line 9, "manages company data and keeps each company's information secure", would fit many servers. Line 37, "by learning, testing and fixing issues gradually", names no problem that you met. Check: would a grader learn from these what you did in this step?

## 3. Not checked

- The tools behind sign-in, called live. I didn't sign in, so only your screenshots cover them.
- The five planted bugs in `TENANCY.md`, lines 79 to 85. The file says they were planted and removed; I didn't repeat them.
- Which rows are in the online databases, and the online table that sends the retailer to its own database.
- The value of the deployed secret, and whether the form was updated.
- The optional single sign-on (instruction 6). I found no code or note about it.

## 4. Your decisions

- [ ] Whether the logs should name the company, or `TENANCY.md` line 49 should change.
- [ ] Which reason for the retailer's own database is yours (`NOTES.md`, line 28).
- [ ] Whether lines 9 and 37 of `NOTES.md` say enough about your own work.
- [ ] Whether to note that you left out the optional single sign-on, because Stockroom's retailer asks for its own sign-in (`NOTES.md` or `TENANCY.md`).
