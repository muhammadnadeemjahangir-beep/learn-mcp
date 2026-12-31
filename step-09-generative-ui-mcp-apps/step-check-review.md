# Check of step-09-generative-ui-mcp-apps before commit

Checked on 1 January 2027 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it. Claude also helped to write this step, so this is not an independent review.

**Where it ran:** the local clone, with `--run` and `--live`. The checker's self-test passed first (38 of 38).

## 1. What the code found

The typecheck passed, and so did the tests: 242 of 242, in 10 files. 9 exceptions, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but empty (`NOTES.md`, line 44). It isn't graded.
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet. The file exists and git doesn't ignore it; check that it is ticked in GitHub Desktop.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (`.dev.vars`, line 1). Likely your real local secret, in its right place: git ignores the file, and no commit in the history holds it.
- [ ] **"Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it"** (`.env.step-09`, line 2). Likely real and in its right place: ignored, never committed.
- [ ] **"Secrets: looks like a Postgres connection string with a password: if it is real and was ever committed, rotate it, then remove it"** (`.env.tenant-retailer`, line 2). The same.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (`vitest.config.ts`, line 48). Likely a false alarm: the comment above it says "Tests bring their own secrets, so they never need or read a real one."
- [ ] **"The bootcamp's stack and tenancy rules (AGENTS.md): a migration grants BYPASSRLS"**. Likely a false alarm: the migration takes the right away, "ALTER ROLE sales_connector NOBYPASSRLS NOCREATEDB NOCREATEROLE;" (`db/migrations/0005_connector_role.sql`, line 17), and a test expects "rolbypassrls: false" (`test/roles.test.ts`, line 30).
- [ ] **"The live server (--live): it answered HTTP 403, not 401: clients only start sign-in on a 401"**. Likely a false alarm: Cloudflare refuses the checker's Python client. With curl in this run, without signing in, `tools/list` answered 401.
- [ ] **"The live server (--live): no `resource_metadata="…"` in the WWW-Authenticate header, so Claude and ChatGPT can't find where to sign in"**. The same cause. With curl, the header named the resource metadata. That address answered 200 and named an authorization server (`/api/auth` on this Worker). A made-up token got 401, "invalid_token".

## 2. Claude's review: leads to check yourself

The Submission checklist, in the README's order:

- [ ] **Fork synced.** Evidence missing: `main` is 7 commits behind `panaversity/learn-mcp`. None of the 7 touches Step 09.
- [ ] **Code in the folder and pushed.** In the folder: yes. Pushed: evidence missing, nothing in this step is committed yet.
- [ ] **No secrets committed.** Evidence found: git ignores `.dev.vars`, `.env.step-09` and `.env.tenant-retailer`, and none is in the history. The two example files hold placeholders only.
- [ ] **Deployed, and `/mcp` works.** Evidence found: the curl answers above, and both screenshots. Can't tell from the files: whether the published version is the same as the code here.
- [ ] **Tenant isolation.** Evidence found:
  - The company comes from the verified token: "const orgId = claims[COMPANY_CLAIM];" (`src/index.ts`, line 39).
  - Membership is read again on every request: "await resolveTenant(env.AUTH_DB, { orgId, userId })" (`src/index.ts`, line 45).
  - A screen's call takes the same road as the model's: "await app.callServerTool(" (`widgets/src/order-form.tsx`, line 102) reaches `/mcp` through the chat app.
  - The pages hold no company data: "is the same page for every company, with no orders inside" (`test/screens.test.ts`, line 87).
  - The suite tries the tools that the screens use as another company: "through any tool that reads" and "by saving an order" (`test/tenancy/cross-tenant.test.ts`, lines 82 and 108). A removed member gets 403 (line 188).
- [ ] **Works in Claude.** Evidence found: `claude.png` shows the orders table in the chat.
- [ ] **Works in ChatGPT.** Evidence found: `chatgpt.png` shows the same table.
- [ ] **Screenshots.** Evidence found: both are in the folder, and I saw nothing private in them. The chart and the form are described in `NOTES.md` (lines 29 and 30), but no picture shows them. The checklist asks for one widget only.
- [ ] **NOTES.md starts with the live URL.** Evidence found: line 3.
- [ ] **Reflection.** Three lines are there, but the second doesn't answer its question: see the first lead.
- [ ] **Tag `step-09-done`.** Evidence missing: not here and not on GitHub.
- [ ] **Form.** Can't tell from the files. `LESSON-PROGRESS.md`, line 6, says that the Step 08 update is still open too.

Other leads, the most important first:

- [ ] **1. The reflection skips "what was hard, and how I got past it".** Quote: "It was not hard it was interesting." (`NOTES.md`, line 49). The checklist asks what was hard and how you got past it, and the rubric counts these lines in the NOTES.md point (`SUBMITTING.md`, line 138). Check: was there one moment that didn't work at first, or that you had to ask about twice?
- [ ] **2. The duplicate protection covers the form, not every order.** Quote: "I decided to give each order request a unique ID because it prevents duplicate orders" (`NOTES.md`, line 40). When the model saves an order itself, there is no ID: "Leave it out when you call this yourself" (`src/server.ts`, line 352), and "Each call saves another order" (line 331). Check: does your sentence say which orders are protected?
- [ ] **3. The question about a double order can be wrong for an order with more than 5 products.** `list_orders` gives "Up to 5 of them, the most valuable first" (`src/results.ts`, line 20), and the form compares only those: "order.items.every((item) => wanted.has(item))" (`widgets/src/order-form.tsx`, line 36). If only the sixth product or its quantity differs, the form still says "has the same customer, products and quantities" (line 173). It only asks, so nothing wrong is saved. Check: try two orders with 6 products.
- [ ] **4. After one failed try, the form no longer looks for a double order.** Quote: "else if (!tried)" (`widgets/src/order-form.tsx`, line 89). That is right for the same order, because the ID settles it. But if the first try was refused and the user then changes the order, the changed one isn't compared with today's orders. Check: is that what you want?
- [ ] **5. No test reaches the database's own rule against double orders.** The rule is there, for each company: "UNIQUE (org_id, request_id)" (`db/migrations/0010_order_request_id.sql`, line 8). Its comment says "This rule holds even if the code is wrong" (line 6). But the tests go through `create_order`, where the lock and the lookup stop the repeat first (`src/orders.ts`, lines 87 to 90). From reading, they would still pass without the rule. Check: does any test insert the same ID twice directly?
- [ ] **6. Who makes the screens.** Quote: "The Chat App draws the screens, while the server provides the data." (`NOTES.md`, line 48). The server provides the page too: "served at its own ui:// address" (`src/screens.ts`, line 2). Check: would a reader learn that the page is yours?
- [ ] **7. What was built.** Quote: "A sales management system to view orders, analyze monthly sales and create new orders." (`NOTES.md`, line 9). Check: does it say what is new in this step, screens inside Claude and ChatGPT?
- [ ] **8. The words behind two of the screens aren't tested.** The orders table has a test: "still has the whole answer in words, for an app that shows no screens" (`test/screens.test.ts`, line 110). The chart's tool and the form's tool do answer in words (`src/server.ts`, lines 221 and 318), but I found no test for those words when the call works.
- [ ] **9. Two small gaps for someone who runs this.** `npm test` "needs Postgres installed on this computer" (`test/postgres.ts`, lines 2 and 3), with pgvector, and `NOTES.md` line 17 doesn't say so. `.env.example` names "npm run embed", but the scripts are `embed:dev`, `embed:step` and `embed:retailer`.
- [ ] **10. A private detail in a public file.** `LESSON-PROGRESS.md`, line 5, mentions an account "made by mistake" and part of its name. Your fork is public. Check: do you want that there?

What I looked for and found in order:

- **Untrusted text.** The pages show names as React text. There is no `innerHTML`, `dangerouslySetInnerHTML` or `eval` in `widgets/src`.
- **Security settings of the screens.** No outside address is allowed: "No outside addresses are listed, so the page can't load or send anything itself." (`src/screens.ts`, line 25). The pages use no `window.openai` and call no address themselves. A test checks that no script or style file is fetched (`test/screens.test.ts`, line 42), but not this setting.
- **The request ID.** It is looked up for each company, after a lock, so five tries at one moment save one order (`test/orders.test.ts`, line 224). Another company's ID finds nothing (line 248).
- **Tool names, descriptions and schemas.** Each says when to use it and which tool to use instead. Inputs have limits, and `create_order` refuses extra fields.
- **Tests.** No skipped, `.only` or empty test. Planted bugs show that the isolation checks notice a leak (`test/isolation.test.ts`, line 158).

## 3. Not checked

- The live tools behind sign-in, the published version compared with this code, and the deployed secrets.
- Whether migration 0010 is on the retailer's own live database. An order saved with the form (`NOTES.md`, line 30) suggests that the shared one has it.
- The chart and the form in Claude and ChatGPT, dark mode, and a phone.
- A review by a second AI.

## 4. Your decisions

- [ ] What to write for "what was hard" (`NOTES.md`, line 49), in your own words.
- [ ] Whether leads 3, 4 and 5 are worth a change now, or a line in `NOTES.md`.
- [ ] Whether to add pictures of the chart and the form.
- [ ] Whether the account detail stays in `LESSON-PROGRESS.md`.
