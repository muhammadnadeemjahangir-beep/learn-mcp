# Check of step-01-hello-world before commit

Checked on 2026-12-26 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** on your computer, in your local clone, with `--run --live`.

## 1. What the code found

3 exceptions. For each one, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but empty: "Practice:" (`NOTES.md`, line 29); check whether you want to do the practice questions now or later.
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet: `git status` shows "?? step-01-hello-world/package-lock.json"; check that the file is ticked in GitHub Desktop when you commit.
- [ ] **"The live server (--live): it answered HTTP 403: {"type":"https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/","title":"Error 1010: Access denied","st"**. Likely because Cloudflare refuses the checker's Python client, not because the server is down. During this check, curl called the same URL without signing in: `tools/list` returned HTTP 200 with `greet` and `get_time`, and calling each tool returned HTTP 200. Check: open the URL in the MCP Inspector if you want to see it yourself.

## 2. Claude's review: leads to check yourself

The Submission checklist, in the README's order:

- [ ] **Fork synced with the bootcamp repo.** Evidence missing: your local `main` lacks one bootcamp commit, `ac24fa4`, "README: link the AI-Native Engineer Roadmap", and your fork on GitHub is at the same commit as your local `main`. It changes one line of the root `README.md` and nothing in this step. Check: use **Sync fork** on GitHub, then **Pull origin**.
- [ ] **All code in the step folder and pushed.** Evidence missing: the code is in the folder, but it is all untracked, for example "?? step-01-hello-world/src/" (`git status`), and your fork's `main` on GitHub is still at `387f1ea`, "step-00: readiness check".
- [ ] **No secrets committed.** Evidence found: "No key, token, password or connection string in the step's files | yes" (`step-check.md`, Secrets). I saw nothing in the code that needs a secret, so I see no need for a `.dev.vars.example`.
- [ ] **Deployed, and the `/mcp` URL works.** Evidence found: the URL is in `NOTES.md`, line 3, and it answered curl as described in part 1. The code's own live check did not pass. Can't tell from the files: that the Cloudflare account is yours.
- [ ] **Works in claude.ai or Claude Desktop.** Evidence found: "used Step 01 Connector" and "That greeting came from the `greet` tool on your Step 01 Connector" (`claude.png`).
- [ ] **Works in ChatGPT.** Evidence found for `greet`: "Greeting Ayesha", then "Hello, Ayesha! Welcome to Stockroom!" (`chatgpt.png`). For `get_time`, see the lead below.
- [ ] **Screenshots committed, showing `greet` in both.** Evidence found that both files exist and show `greet`. Evidence missing: they are not committed yet.
- [ ] **NOTES.md starts with the live `/mcp` URL.** Evidence found: "Live server: https://learn-mcp-step-01.muhammadnadeemjahangir.workers.dev/mcp" (`NOTES.md`, line 3).
- [ ] **Reflection, three lines in your own words.** Evidence found that all three are there and end the file: "What I learned:", "What was hard, and how I got past it:" and "What I will learn next on my own:" (`NOTES.md`, lines 33 to 35). Can't tell from the files: whose words they are.
- [ ] **Tagged `step-01-done` and pushed.** Evidence missing: "not tagged yet" (`step-check.md`, Git). This comes after the commit.
- [ ] **Submitted through the form.** Can't tell from the files. Your notes say "Route: Semester edition" (`NOTES.md`, line 4), and `SUBMITTING.md` section 8 has class learners submit first after class 3.

Other leads:

- [ ] **ChatGPT's time answer may not come from your server.** The picture shows "Getting Current Time in Lahore" and then a clock card, "4:37 PM", "Today, +0hrs" (`chatgpt.png`). Your tool returns only text and data: "content: [{ type: "text", text: `${localTime} (${timezone})` }]" (`src/server.ts`, line 76). Check: open the "Worked for a couple of seconds" line in that chat and see whether `get_time` was called. The checklist asks only for `greet`.
- [ ] **What does the 20-call test prove?** The test is "gives each of 20 concurrent greet calls its own name" (`test/stateless.test.ts`, line 40), but `greet` never waits for anything: "async ({ name }) => {" and then straight to "const greeting =" (`src/server.ts`, lines 25 and 26). Question for you: would this test still pass if all requests shared one server?
- [ ] **Your answer on shared servers is general.** Quote: "their requests could interfere with each other if they use shared data" (`NOTES.md`, line 25). Check: can you name what would be shared, and what could go wrong for Ayesha and Bilal?
- [ ] **Unrelated text in the Claude screenshot.** Quote: "/autocompact not now" (`claude.png`), and a strip of another window shows at the right edge. I saw nothing private. Check: do you want to crop it?

## 3. Not checked

- The Cloudflare account that owns the Worker, and whether the deployed code is exactly the code in this folder.
- The connectors in Claude and ChatGPT, beyond what the two screenshots show.
- The submission form.

## 4. Your decisions

- [ ] Whether to do the ungraded practice questions now, and record them on the `Practice:` line in `NOTES.md`.
- [ ] Whether to look into the ChatGPT time answer, or retake either screenshot, before you tag.
- [ ] Whether your hours are right: "Hours: in class 1 · at home 0 · total 1" (`NOTES.md`, line 5).
- [ ] When to tag. A pushed tag is final: "never move or delete a tag you have pushed" (`SUBMITTING.md`, section 6).
