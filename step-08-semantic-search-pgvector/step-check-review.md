# Check of step-08-semantic-search-pgvector before commit

Checked on 30 December 2026, and again on 31 December after the notes were finished, with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it. Claude also wrote most of this step's code, so this is not an independent review.

**Where it ran:** the local clone, with `--run` and `--live`. The checker's self-test passed first (38 of 38).

## 1. What the code found

The typecheck passed, and so did the tests: 224 of 224, in 9 files. The exceptions, with the likely cause of each:

- [ ] **NOTES.md: no practice answers, and no defence video link.** The practice line isn't graded. The video link is there (line 6), but it is a OneDrive link, and the checker only knows YouTube, Loom, Google Drive and Vimeo. The link opened without signing in.
- [ ] **"no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet. The file exists; check that it is ticked in GitHub Desktop.
- [ ] **"looks like a secret assigned in code or config"**, twice. `.dev.vars` line 1 is likely the real local secret, where it belongs, and git ignores it. `vitest.config.ts` line 48 is likely a false alarm: its value says itself that it is for tests only.
- [ ] **"looks like a Postgres connection string with a password"**, in the four `.env.*` files. Likely real, and in the right place: "`.env.*`" (`.gitignore`, line 16) covers them all, and `.env.workers-ai`.
- [ ] **"a migration grants BYPASSRLS"**. Likely a false alarm. No migration grants it: `0005_connector_role.sql` line 17 takes it away ("ALTER ROLE sales_connector NOBYPASSRLS"), and `0008_search_by_meaning.sql` line 62 only checks the owner's login ("rolsuper OR rolbypassrls").
- [ ] **"it answered HTTP 403, not 401"**, and no `resource_metadata`. Likely a false alarm: Cloudflare blocks the checker's Python client. With curl, `/mcp` answered 401 and `WWW-Authenticate` named the resource metadata. A made-up token got 401 too.

## 2. Claude's review: leads to check yourself

- [ ] **Fork synced.** Evidence found: after a fetch, this clone has every commit of `panaversity/learn-mcp`.
- [ ] **Code pushed.** Evidence missing: nothing in this step is committed yet.
- [ ] **No secrets committed.** Evidence found: git ignores every file that holds one.
- [ ] **Deployed.** Evidence found: the curl check above, and the screenshots.
- [ ] **Question set in CI, and the numbers in NOTES.md.** Evidence found: `../.github/workflows/step-08.yml` runs `eval:retrieval:test`, and NOTES.md has the numbers. CI has never run on GitHub, because nothing is pushed: look at the **Actions** tab after the push.
- [ ] **Tenant isolation.** Evidence found: "FORCE ROW LEVEL SECURITY" (`db/migrations/0008_search_by_meaning.sql`, lines 39 and 44), and the tests "in the shared tables and in a database of its own, in both directions" and "even from a query that forgot its company filter" (`test/search.test.ts`, lines 159 and 171).
- [ ] **Screenshots.** Evidence found: `claude.png` and `chatgpt.png` each show a cited answer and an abstention. `claude-2.png` and `chatgpt-2.png` show the changed Ramadan rule, and the retailer's own rule for the same question.
- [ ] **Defence video.** Evidence found: 4 minutes 27 seconds, and it opens without signing in. It shows Claude, `search-tools.ts`, `index.ts`, `search.ts`, the row-level security migration, the isolation test (`test/search.test.ts`, line 171) and the changed discount rule. Can't tell from the pictures: what is said.
- [ ] **Reflection.** Evidence found: three lines at the end of NOTES.md.
- [ ] **Tag and form.** Evidence missing: still to do.

Other leads:

- [ ] **One isolation test failed once.** On 31 December, one full run failed at "through any query, even without row-level security (the query check)". That run also printed "Database connection lost" (`src/db.ts`, line 41), and the six full runs after it all passed without that line. So the likely cause is a dropped connection to the test database, not a missing company filter. The check couldn't tell the two apart, and now it can: "the call failed" (`test/matrix.ts`). If it fails again, read which of the two it says.
- [ ] **Replacing a document asks nothing first.** The retailer's policy was once overwritten by mistake with the distributor's text, from ChatGPT signed in as the retailer's admin. It was not a leak, and the retailer's rules were put back. Check: whether `add_policy_document` should ask for a confirmation. Step 16 teaches confirmations.
- [ ] **An off-topic question can still get rules.** "Can a customer pay us in US dollars?" scored 0.597, above 0.54. NOTES.md records it.

## 3. Not checked

CI on GitHub, the speech in the defence video, and a review by a second AI.

## 4. Your decisions

- [ ] Whether to have a second AI review the step before the commit.
