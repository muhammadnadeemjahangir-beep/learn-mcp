# Check of step-04-auth before commit

Checked on 27 December 2026 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** on your computer, in your local clone, with `--run` and `--live`.

## 1. What the code found

8 exceptions. For each one, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but has no answers after it: "Practice:" (`NOTES.md`, under `## Practice`). Not graded; check whether you want to fill it in.
- [ ] **"NOTES.md: no YouTube, Loom, Google Drive or Vimeo link: this step ends a milestone and needs its defence"**. Likely because the defence isn't recorded or linked yet: "Link:" (`NOTES.md`, under `## Defence video`). This is a pass-or-fail item: `SUBMITTING.md` section 9 says a step that needs a defence "doesn't pass without it, however many points it scores".
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet: `git status` shows "?? step-04-auth/package-lock.json". Check that it is ticked in GitHub Desktop when you commit.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (`.dev.vars`, line 1). Likely your real local secret, in the file meant for it. Git ignores the file (`.gitignore`, line 12: ".dev.vars"), and I found no `.dev.vars` in the tracked files or in the history. Check that it never appears in GitHub Desktop's Changes tab.
- [ ] **"Secrets: looks like a secret assigned in code or config: if it is real and was ever committed, rotate it, then remove it"** (`vitest.config.ts`, line 10). Looks like a false alarm: the comment above it says "Tests bring their own secret, so they never need or read a real one." (line 9). Check that the value isn't used anywhere else.
- [ ] **"The bootcamp's stack and tenancy rules (AGENTS.md): a module-level collection is written to: `step-04-auth/src/index.ts` line 16 (`handlers`) (check it is a constant, not data)"**. It is not a constant, but it looks like connection handlers rather than data: "It holds no notes and no roles: those are read again on every request." (line 15). The key includes the company and the user: "const key = `org:${orgId}:user:${userId}`;" (line 19). Check two costs: nothing ever removes an entry, so it grows with each user until the Worker restarts, and a listener connected to another copy of the Worker won't hear about a change.
- [ ] **"The live server (--live): it answered HTTP 403, not 401: clients only start sign-in on a 401"**. Likely a false alarm: Cloudflare refused the checker's Python client before your server saw the call. See the separate evidence below.
- [ ] **"The live server (--live): no `resource_metadata="…"` in the WWW-Authenticate header, so Claude and ChatGPT can't find where to sign in"**. Same likely cause as the line above.

**Separate evidence, not part of the code's report.** I called the live server with curl, without signing in, on 27 December 2026 at 05:18 UTC:

| Request | Answer |
| --- | --- |
| `tools/list`, no token | 401, with `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-04.muhammadnadeemjahangir.workers.dev/.well-known/oauth-protected-resource/mcp", scope="openid offline_access"` |
| `tools/list`, made-up token | 401, with `error="invalid_token"` and the same `resource_metadata` |
| The resource metadata address | 200, naming the authorization server `https://learn-mcp-step-04.muhammadnadeemjahangir.workers.dev/api/auth` |
| The authorization server's metadata | 200 |
| `tools/list`, no token, Python's client name | 403, "error code: 1010" (Cloudflare's block, which matches what the checker met) |

The code's line "It refuses a made-up token: yes" may also have come from that block, so the curl 401 is the better evidence for it.

## 2. Claude's review: leads to check yourself

The Submission checklist, in the README's order:

- [ ] **Fork synced.** Partly. Your fork on GitHub includes the bootcamp repo's latest commit (d5025aa), but this computer is 6 commits behind your fork: "## main...origin/main [behind 6]" (`git status -sb`). Check: **Pull origin** in GitHub Desktop.
- [ ] **All code in `step-04-auth/` and pushed.** Evidence missing: the code is in the folder, but none of it is committed. The code report says "19 changed or new file(s) not committed yet".
- [ ] **No secrets committed.** Evidence found so far: `.dev.vars` is ignored, and `.dev.vars.example` holds a placeholder, "replace-me-with-at-least-32-random-characters" (line 3).
- [ ] **Deployed and `/mcp` works.** Evidence found that it is live and refuses strangers (the curl table above). Can't tell from the files whether the live version is your latest code: see "Live version" below.
- [ ] **Works in Claude.** Evidence found: `claude.png` shows a note saved, two notes listed and one company member; `claude-3.png` lists them again.
- [ ] **Works in ChatGPT.** Evidence found: `chatgpt-3.png` shows "Successfully saved" and "1 note found"; `chatgpt.png` shows that Sara's account can't open Ali's note ("Not found").
- [ ] **Project defence.** Evidence missing: "Link:" (`NOTES.md`).
- [ ] **Screenshots of signing in and using your own notes.** Evidence found: `claude-2.png` and `chatgpt-2.png` show the "Allow this app?" page for each app, with the email addresses covered. Not committed yet.
- [ ] **NOTES.md starts with the live URL.** Evidence found: "Live server: https://learn-mcp-step-04.muhammadnadeemjahangir.workers.dev/mcp" (line 3).
- [ ] **Reflection.** Evidence found: all three lines are there, for example "Understanding powershell commands error handling output". They are the last section of the file, as asked. They are short: check that each says enough for a grader, above all how you got past the hard part.
- [ ] **Tagged `step-04-done` and pushed.** Evidence missing: the newest step tag is `step-03-done`. Tag only after the defence link and everything else is committed, because a pushed tag is final.
- [ ] **Submitted through the form.** Can't tell from the files.

Then the other leads, most important first:

- [ ] **A removed person can come back as admin of the company made for them.** `ensureCompany` runs at every sign-in. If a person has no company left, it uses the same ID as before, "const orgId = `personal_${userId}`;" (`src/tenant.ts`, line 48), and adds them again with the role `'admin'` (line 58). So if another admin removes Ali from the company that was created for Ali, and Ali belongs to no other company, Ali's next sign-in makes Ali its admin again and `list_company_members` works. I ran the real function against an in-memory database, outside your folder: Ali's role went from `admin`, to none after removal, back to `admin` in the same company. `AUTH.md` line 11 says "Someone who was removed gets 403 on their next call", which is true for the old token but not after a new sign-in. The test "shuts out a removed person at once, and refuses their refresh" (`test/auth.test.ts`, line 182) never signs in again. Today a company gets a second person only if someone adds one to the database, because invitations are off, so nobody can reach this yet through the app. Check: what should happen when a removed person signs in again?
- [ ] **A member may be able to read the member list without the tool.** The tool refuses members: "if (caller.role !== \"admin\")" (`src/server.ts`, line 206). But `src/index.ts` lines 79 and 80 pass every `/api/auth/` address to Better Auth, and its own `/organization/list-members` checks only that the caller belongs to the company, not their role (`node_modules/better-auth/dist/plugins/organization/routes/crud-members.mjs`, lines 460 to 463). A member signed in through the browser could call it for their own company. I read this in the code and didn't try it. It doesn't reach another company. Check: is "admins only" a rule for the tool, or for the information?
- [ ] **Live version.** The code now says "Record not found" (`src/server.ts`, line 31, file saved at 10:05 today). `chatgpt.png`, saved at 09:52, says "The connector indicated that it may have been deleted", which matches the older wording from step 3. Check: did you run `npm run deploy` after that change? If not, the live server doesn't have the decision your notes describe. If you did, `chatgpt.png` shows the old wording, so consider a new picture.
- [ ] **The CORS test may prove little.** "doesn't let other websites read replies" (`test/auth.test.ts`, line 84) sends no `Origin` header (`test/helpers.ts`, lines 153 to 160), so it doesn't act as another website. The setting itself is there: "{ corsOptions: false }" (`src/index.ts`, line 31). Check: would the test still pass if that line were removed?
- [ ] **The member list stops at 100 without saying so.** The query ends "LIMIT 100" (`src/tenant.ts`, line 35), and the answer says "`${members.length} member(s):`" (`src/server.ts`, line 214). A company of 150 would be reported as 100. Check: should the answer say there are more?
- [ ] **NOTES.md is thin where it is graded.** "To make separate account online" doesn't mention companies, roles, or how notes are kept apart. "It should only say record not found" gives the decision but not the reason. The commands under "Run these" are clear, but read as written by Claude; the grader looks for "your own words". I found no factual errors, and every command named there exists in `package.json`.
- [ ] **Hours are half filled.** "Hours: in class _ · at home 40 to 45 mins · total _" (`NOTES.md`, line 5). The code accepted the line because it contains a number. Check: the class hours and the total.

What I traced, so you can explain it in your defence:

- **Where the company comes from (`get_note`).** The tool takes only a note ID: "inputSchema: z.object({ id: noteId })" (`src/server.ts`, line 105). The user and company come from the verified token: "const userId = claims.sub;" and "const orgId = claims[COMPANY_CLAIM];" (`src/index.ts`, lines 52 and 53). The role is read from the database on every call: "await findRole(env.AUTH_DB, userId, orgId)" (line 56). The key is built in one place: "prefix: `org:${orgId}:user:${userId}:note:`" (`src/notes.ts`, line 27). I found no tool, resource or prompt that takes a company or user ID, no company read from a header, and no company kept from an earlier request.
- **Tests that match what they claim.** Another company: "one company can't list, read or delete another's note" (`test/auth.test.ts`, line 97) signs in as Sara, tries Ali's note ID, expects "Record not found", then checks that Ali can still read it. Wrong audience, wrong issuer and expired token: lines 66 to 82, which first check that the same signing with nothing changed is accepted. A changed token: line 58. A colleague in the same company: line 118. A demoted admin: line 173. I found no skipped or empty tests.
- **Tools.** Names, descriptions, input limits and hints read clearly. For example, `delete_note` says "It cannot be undone. Use it only when the user asks to delete or remove a note" (`src/server.ts`, line 171) and has "destructiveHint: true" (line 176).

## 3. Not checked

- The tools behind sign-in on the live server: I didn't sign in, so the screenshots are the only evidence.
- Which version of the code is live, and the secrets stored in Cloudflare.
- The defence video, because there is no link yet.
- The form.

## 4. Your decisions

- [ ] Should a removed person get their old company back when they sign in again, get a new empty one, or be refused? Record it in `NOTES.md` under "My decisions".
- [ ] Is it acceptable that a member may be able to read the member list through the sign-in API? Record it in `NOTES.md`.
- [ ] Is `handlers` acceptable as connection state, given that `AGENTS.md` says "Never keep data in a Worker's memory between requests"? If you're unsure, ask your instructor.
- [ ] Do you need to deploy again, or replace `chatgpt.png`, so the live server, the pictures and the code agree?
- [ ] What to say in the defence as "One change you made". Your "Record not found" decision may fit, if you can explain why.
