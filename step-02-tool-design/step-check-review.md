# Check of step-02-tool-design before commit

Checked on 2026-12-26 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** on your computer, in your local clone, with `--run --live`. This review replaces an earlier one by Claude and keeps its leads that still hold.

## 1. What the code found

3 exceptions. For each one, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. Likely because the line is there but empty: "Practice:" (`NOTES.md`, line 31). Check: answer the practice questions, then fill it in.
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely because nothing in this step is committed yet: "?? package-lock.json" (`git status`). Check: tick the file in GitHub Desktop when you commit.
- [ ] **"The live server (--live): it answered HTTP 403: {"type":"https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/","title":"Error 1010: Access denied","st"**. Likely a false alarm: Cloudflare seems to refuse the checker's Python client, as in Step 01. **The code report did not confirm the live server. A separate curl request did:** `tools/list`, sent without signing in, returned HTTP 200 with `list_notes`, `get_note`, `create_note` and `delete_note`.

## 2. Claude's review: leads to check yourself

The Submission checklist, in the README's order:

- [ ] **Fork synced with the bootcamp repo.** Evidence missing: your fork's `main` is at `22365f8`, and the bootcamp's is at `ac24fa4`, "README: link the AI-Native Engineer Roadmap". Check: **Sync fork** on GitHub, then **Pull origin**.
- [ ] **All code in the step folder and pushed.** Evidence missing: the code is in the folder but not committed or pushed, for example "?? src/" (`git status`).
- [ ] **No secrets committed.** Evidence found: "No key, token, password or connection string in the step's files | yes" (`step-check.md`, line 57). There is no `.dev.vars.example`, and I saw nothing in the code that needs a secret. The KV namespace ID in `cloudflare.config.ts` is an identifier, not a key.
- [ ] **Deployed, and the `/mcp` URL works.** Evidence found: "Live server: https://learn-mcp-step-02.muhammadnadeemjahangir.workers.dev/mcp" (`NOTES.md`, line 3), and the curl request in part 1.
- [ ] **Works in claude.ai or Claude Desktop.** Evidence found: "Used Step 02 Connector: list notes" (`claude.png`).
- [ ] **Works in ChatGPT.** Evidence found: "You have 3 customer notes saved so far, covering 2 businesses." (`chatgpt.png`). One of the three carries the date Claude added, "Friday (1 January 2027)", so both apps read the same store.
- [ ] **Screenshots show the right notes tool in both.** Evidence found for Claude, for creating and listing: "Used Step 02 Connector: create note" (`claude.png`). Evidence missing for ChatGPT: no tool name is visible, see the first lead below.
- [ ] **NOTES.md starts with the live `/mcp` URL.** Evidence found: it is the first line under the title (`NOTES.md`, line 3).
- [ ] **Reflection, three lines in your own words.** Evidence found: all three are filled in (`NOTES.md`, lines 35 to 37). Can't tell from the files whose words they are; you confirmed in the project chat that you wrote them.
- [ ] **Tagged `step-02-done` and pushed.** Evidence missing: this comes after the commit.
- [ ] **Submitted through the form.** Can't tell from the files. Class learners submit first after class 3.

Other leads, the most useful first:

- [ ] **ChatGPT's pictures don't name the tool.** They show a label instead: "Retrieving Ali Karachi Foods Notes" (`chatgpt-tools.png`). Check: does clicking the label show `list_notes`?
- [ ] **Your decision says the server asks, but the server doesn't.** Quote: "It should ask the user to identify the correct note before deleting anything." (`NOTES.md`, line 23). The tool deletes whatever ID it is given: "const note = await deleteNote(kv, id);" (`src/server.ts`, line 162). Its description only hints: "more than one note may match" (`src/server.ts`, line 151). In `claude.png` it was Claude that asked. Check: who do you want to be responsible for asking, and does the description say so?
- [ ] **Deleting wasn't shown in ChatGPT.** The last request in the picture is "Open the one about the price list and tell me exactly what it says." (`chatgpt.png`). Check: does ChatGPT also ask which note before it deletes one?
- [ ] **Your memory answer covers restarts only.** Quote: "can disappear when the server restarts or shuts down" (`NOTES.md`, line 27). Question for you: what happens when two copies of the Worker run at the same time?
- [ ] **Only one tool handles a storage failure.** `list_notes` catches it: "The notes could not be read just now. Try again in a moment." (`src/server.ts`, line 68). `get_note` has no such catch around "const note = await getNote(kv, id);" (`src/server.ts`, line 96), nor do `create_note` and `delete_note`. Check: what would the model see if KV failed during a save?
- [ ] **No tool can correct a note.** Claude offered to: "If you meant a different Friday, tell me and I'll correct the note." (`claude.png`), but `create_note` "always adds a new note and never changes an existing one" (`src/server.ts`, line 110). Question for you: what would the model do if you took up that offer?
- [ ] **The comparison's example doesn't contain one of its key words.** The example is "Called Ali at Karachi Foods, he wants a price list on Friday." (`TOOL-DESIGN.md`, line 17), but the reason given is that "the words "log" and "call" are in the description" (`TOOL-DESIGN.md`, line 20). Check: where is "log" in that request?
- [ ] **One test proves a little less than its name.** "keeps notes in KV, not in the Worker's memory" (`test/notes.test.ts`, line 87) shows that a saved note reaches KV. It doesn't show that the tools read it back from there. Question for you: would it still pass if `get_note` read from a copy in memory?
- [ ] **Paging is tested only when all goes well.** The test uses "limit: 2" and a good cursor (`test/notes.test.ts`, lines 97 and 101). Question for you: what should happen with a limit of 51, or a cursor that isn't valid?
- [ ] **Your next goal mentions storage you already have.** Quote: "implement persistent database storage" (`NOTES.md`, line 37). The notes already persist in Workers KV. Question for you: how will the database in step 5 differ from KV?

What I read and have no lead on: the tool names, the input limits and required fields, the read-only and destructive hints on all four tools, and the messages for a missing note or invalid input.

## 3. Not checked

- Whether the deployed code is exactly the code in this folder.
- Which tools ran behind the screenshots, where no tool name is visible.
- How the live server behaves when KV fails.
- The submission form.

## 4. Your decisions

- [ ] Whether to take a ChatGPT picture that names the tool, or that shows deleting.
- [ ] Whether asking before a delete is the app's job or belongs in the tool's description, and whether to reword your decision (`NOTES.md`, line 23).
- [ ] Whether to add the second reason to your memory answer (`NOTES.md`, line 27).
- [ ] Whether a storage failure needs its own message in the other three tools.
- [ ] When to tag. A pushed tag is final: never move or delete it.
