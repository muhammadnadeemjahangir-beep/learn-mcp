# Check of step-03-resources-and-prompts before commit

Checked on 2026-12-27 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** your local clone, with `--run` and `--live`, using the skill copy in your personal skills folder (its self-test passed 38 of 38).

## 1. What the code found

6 exceptions. For each one, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: the reflection line on what you learned is missing or empty"**. The line has only its label: "- What I learned:" (`NOTES.md`, line 44).
- [ ] **"NOTES.md: the reflection line on what was hard and how you got past it is missing or empty"**. Same: "- What was hard, and how I got past it:" (`NOTES.md`, line 45).
- [ ] **"NOTES.md: the reflection line on what you will learn next on your own is missing or empty"**. Same: "- What I will learn next on my own:" (`NOTES.md`, line 46).
- [ ] **"NOTES.md: no `Practice:` line: step 22's scorer reads it (not graded)"**. The label is there with no answers after it: "Practice:" (`NOTES.md`, line 40). Not graded.
- [ ] **"Git: no package-lock.json committed: pin versions"**. Likely only because nothing in this step is committed yet: `package-lock.json` is in the folder and git lists it as untracked. Check that it is ticked in GitHub Desktop when you commit.
- [ ] **"The live server (--live): it answered HTTP 403: … "Error 1010: Access denied""** (shortened here; full text in `step-check.md`). Likely a false alarm: Cloudflare appears to refuse the checker's Python client. A separate `tools/list` request sent once with curl, without signing in, answered `HTTP 200` with four tools (`list_notes`, `get_note`, `create_note`, `delete_note`) and the server name `learn-mcp-step-03`. That curl result is not part of the code's report.

## 2. Claude's review: leads to check yourself

One line per Submission checklist item, in the README's order:

- [ ] **Fork synced with the bootcamp repo.** Evidence missing: the bootcamp's `main` is now at `d5025aa`, which your local `main` (`70c9c24`) doesn't contain. Check: sync the fork when you are ready.
- [ ] **All code in the step folder and pushed.** Evidence missing for "pushed": the code is in the folder, but git lists all of it as untracked. Expected before the commit.
- [ ] **No secrets committed.** Evidence found: the code's report says "No key, token, password or connection string in the step's files | yes" (`step-check.md`). I found no `.dev.vars` or `.dev.vars.example` in the folder, and the code reads no secret.
- [ ] **Deployed, and the `/mcp` URL works.** Evidence found, from curl and not from the code's report: `HTTP 200`, as above. I can't tell which Cloudflare account it is in, or whether the deployed version matches the files (see the lead on the last deploy).
- [ ] **Works in claude.ai or Claude Desktop.** Evidence found: `claude.png` shows "Used Step 03 Connector" and "The prompt and the attached note both came through correctly."
- [ ] **Works in ChatGPT, or NOTES.md records how it shows resources and prompts.** Evidence found for both: `chatgpt.png` shows "I found 3 notes about Ali from Karachi Foods in Step 03 Connector", and "ChatGPT: No, the + menu doesn't show the notes or the prompt." (`NOTES.md`, line 35).
- [ ] **Screenshots show a note attached and a prompt run, in Claude and ChatGPT (or the Inspector).** Evidence found: `claude.png` shows the attachments "note_2wnsq3cke718a31" and "summarize_notes_text". `chatgpt.png` shows a tool call only, so the Inspector screenshots carry that half: `inspector-resource.png` shows "note://note_2wnsmxbjz12d526" with its text, and `inspector-prompt.png` shows the filled prompt, "Summarize my account notes tagged "call" from the last 7 days." They aren't committed yet.
- [ ] **NOTES.md starts with the live `/mcp` URL.** Evidence found: "Live server: https://learn-mcp-step-03.muhammadnadeemjahangir.workers.dev/mcp" (`NOTES.md`, line 3).
- [ ] **Reflection, three lines in your own words.** Evidence missing: all three are empty (`NOTES.md`, lines 44 to 46).
- [ ] **Tagged `step-03-done` and pushed.** Evidence missing: the tags are `step-00-done`, `step-01-done`, `step-02-done` and `deadline-extended`. Expected before the commit.
- [ ] **Submitted through the form.** Can't tell from the files. Class learners submit after each milestone.

Then other leads:

- [ ] **Four more parts of NOTES.md are empty.** There is no text of yours under "## What I built and how to run it" (line 7, only the commands), "## My decisions" (line 19) or "## Why prompts are rarely used today, and how a skill differs" (line 23). "## Tool, resource or prompt?" (line 27) has only the link "The full table is in [PRIMITIVES.md](PRIMITIVES.md)." (line 31). The rubric asks for "A short explanation, in your own words, of what you built, the choices you made and how to run it" (`SUBMITTING.md`, line 138).
- [ ] **PRIMITIVES.md points to answers that aren't there.** Quote: "This file was written by Claude, as instructions 3 to 5 of the step ask. My own answers are in [NOTES.md](NOTES.md)." (`PRIMITIVES.md`, line 3). Check: the second sentence isn't true until you fill in those parts. The README's instructions 4 and 5 ask for both explanations in `NOTES.md`.
- [ ] **NOTES.md has no line for Claude.** The heading is "## How Claude and ChatGPT show resources and prompts" (`NOTES.md`, line 33), but only ChatGPT has a line under it. Check: do you want to record what you saw in Claude?
- [ ] **`claude.png` shows a fault the code seems to have fixed since.** The screenshot says "I couldn't confirm the 7-day window. The connector's results showed no dates". The tool text now includes the date: "saved ${n.createdAt}" (`src/server.ts`, line 77). Check: does the prompt filter by 7 days in Claude now, and do you want a newer screenshot?
- [ ] **Was the date fix deployed?** A question: `tools/list` doesn't show it, because the fix is in a tool's result and not in its definition. Check: ask Claude to list your notes through the Step 03 Connector and see whether the text shows "saved" with a date.
- [ ] **Only one tool handles a storage failure.** `list_notes` catches it: "The notes could not be read just now. Try again in a moment." (`src/server.ts`, line 72). `get_note` calls "const note = await getNote(kv, id);" (line 103) with no such handling, and neither do `create_note` (line 150) or `delete_note` (line 175). Check: what would the model see if KV failed there?
- [ ] **A claim about KV that may be too strong.** Quote: "a missed notification loses no data, because the next `resources/list` reads the notes from KV" (`PRIMITIVES.md`, line 35). `AGENTS.md` describes KV as for data "that can be up to a minute stale". Check: could a client that re-lists right after the notification still get the old list?
- [ ] **The 50-note limit on resources has no test.** Quote: "const LISTED_NOTES = 50;" (`src/resources.ts`, line 6), recorded in `PRIMITIVES.md`, line 30. The resource test saves one note: "expect(resources).toHaveLength(1);" (`test/notes.test.ts`, line 150). Check: is that enough for you?

What I looked at with no lead to raise: the tests have no skipped or empty cases, and the notification test really opens a listener and waits for "notifications/resources/list_changed" (`test/notes.test.ts`, lines 211 and 213). The tool hints fit what each tool does. The KV namespace ID differs from step 2's.

## 3. Not checked

- Whether the deployed code matches these files. Curl asked only for the tool list, not for resources, prompts or any note.
- The two-curl listener demo in `PRIMITIVES.md`, and `npm run dev`.
- Claude, ChatGPT and the Inspector themselves: I read only the screenshots.
- The submission form, and which Cloudflare account the Worker is in.
- Who wrote the text in `NOTES.md`: I can only say what is empty.

## 4. Your decisions

- [ ] Write the empty parts of `NOTES.md` in your own words.
- [ ] Keep `claude.png` as it is, or take a newer one now that the dates are in the tool text.
- [ ] Whether the storage-failure and 50-note leads matter for this step. If you decide they don't, "My decisions" in `NOTES.md` is the place to say why.
- [ ] Whether to sync your fork before or after this commit.
