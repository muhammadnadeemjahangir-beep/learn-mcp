# Check of step-00-readiness-check before commit

Checked on 2026-12-26 with the work-checker skill. Pass and fail come from the code's report, [`step-check.md`](step-check.md) (no AI in it, saved unedited). The leads in part 2 are Claude's reading: check each quote yourself before you act on it.

**Where it ran:** on your computer, in your local `learn-mcp` clone, with `--run`. `--live` was left out because Step 00 has no deployed server. The skill's self-test passed first (38 of 38).

## 1. What the code found

5 exception(s). For each one, in the code's own words, then the likely cause:

- [ ] **"NOTES.md: no `Route:` line, or more than one route left in it (layout in docs/notes-template.md)"**. Likely because the template line still lists all three routes: "Route: Semester edition / On my own / FDE Hackathon   (keep one)"; check which one is yours (`step-00-readiness-check/NOTES.md`, line 3).
- [ ] **"NOTES.md: no `Hours:` line with numbers (layout in docs/notes-template.md)"**. Likely because the blanks were never filled in: "Hours: in class ___ · at home ___ · total ___"; check your own hours (`step-00-readiness-check/NOTES.md`, line 4).
- [ ] **"NOTES.md: the reflection line on what you learned is missing or empty"**. Likely because the label has nothing after it: "- What I learned:"; check that you have written it in your own words (`step-00-readiness-check/NOTES.md`, line 31).
- [ ] **"NOTES.md: the reflection line on what was hard and how you got past it is missing or empty"**. Likely because the label has nothing after it: "- What was hard, and how I got past it:"; check as above (`step-00-readiness-check/NOTES.md`, line 32).
- [ ] **"NOTES.md: the reflection line on what you will learn next on your own is missing or empty"**. Likely because the label has nothing after it: "- What I will learn next on my own:"; check as above (`step-00-readiness-check/NOTES.md`, line 33).

None of the five looks like a false alarm.

## 2. Claude's review: leads to check yourself

One line per Submission checklist item, in the README's order:

- [ ] **Fork exists, cloned, and added with your GitHub fork to a Claude project that says never to commit or push.** Partly found, the rest can't be told from the files. Evidence found for the fork and clone: "fork and clone done" (`step-00-readiness-check/NOTES.md`, line 21), and `git remote -v` shows `origin` as `muhammadnadeemjahangir-beep/learn-mcp` and `upstream` as `panaversity/learn-mcp`. The project instructions given to this thread include "Never commit or push" (project settings, not a file). Can't tell from the files: whether GitHub Desktop made the clone, and whether your GitHub fork is added to the project.
- [ ] **`node` (24 or later), `npm`, `git` and `npx cf` all print a version.** Evidence found: "| Node.js | v24.22.3 (updated from v20.10.0) | Yes |", "| npm | 11.19.1 | Yes |", "| git | 2.52.0.windows.1 | Yes |", "| cf (Cloudflare CLI) | 1.4.0 | Yes |" (`step-00-readiness-check/NOTES.md`, lines 12 to 15). I ran the four version commands today and each printed the same version.
- [ ] **Work-checker and practice-questions are on your Claude account, and both self-tests pass.** Self-tests: evidence found. Both skills are in your personal skills folder on this computer, and today they printed "38 of 38 tests passed." and "29 of 29 tests passed." (command output, not recorded in `NOTES.md`). Can't tell from the files: whether both are uploaded to your Claude account under Customize → Skills.
- [ ] **You passed all seven checks, or read the lessons and passed on a second try.** Evidence missing. All seven rows say "Not yet", and the "What I read" column is empty in every row (`step-00-readiness-check/NOTES.md`):
  - Line 21: "| 1. Git and GitHub | Not yet: fork and clone done; commit, tag and push still to do | |"
  - Line 22: "| 2. The terminal | Not yet: all four tools print a version; environment variable test still to do | |"
  - Line 23: "| 3. Reading TypeScript | Not yet: waiting for my answers | |"
  - Line 24: "| 4. HTTP, JSON and APIs | Not yet: waiting for my answers | |"
  - Line 25: "| 5. SQL basics | Not yet: waiting for my answers | |"
  - Line 26: "| 6. Keeping secrets safe | Not yet: waiting for my answers | |"
  - Line 27: "| 7. Working with Claude in a Claude project | Not yet: waiting for my answers | |"
- [ ] **Reflection: three lines in your own words.** Evidence missing. The three labels are there with nothing after them: "- What I learned:", "- What was hard, and how I got past it:", "- What I will learn next on my own:" (`step-00-readiness-check/NOTES.md`, lines 31 to 33).
- [ ] **`NOTES.md` is committed and pushed, with the tag `step-00-done`.** Evidence missing for the finished version. An earlier version is committed and pushed (commit `b2d6dd2`, "Create NOTES.md"), but the current one is not: `git status --short` prints " M step-00-readiness-check/NOTES.md". There is no `step-00-done` tag in the clone or on your fork; the code's report says "not tagged yet: tag the commit in GitHub Desktop once the step is finished" (`step-00-readiness-check/step-check.md`, line 43).

Then any other lead:

- [ ] **The pushed NOTES.md is out of date.** The version on your fork still says "| Node.js | v20.10.0 | No: the bootcamp needs Node 24, 24.22.1 or later |" (`NOTES.md` at commit `b2d6dd2`, line 12), while your local copy says v24.22.3. Check: that your next commit includes the updated file.
- [ ] **The commit summary differs from the step's.** The step asks for "`step-00: readiness check`" (`step-00-readiness-check/README.md`, check 1 and build instruction 4); the existing commit is "Create NOTES.md". Check: the summary you type on the final commit, which is the one to tag. There is no need to rewrite the pushed one.
- [ ] **An extra file sits in a bootcamp-owned folder.** `git status --short` prints "?? .claude/skills/work-checker.zip". It is not one of the step's files. Check: that it is unticked in GitHub Desktop when you commit.

## 3. Not checked

- Typecheck, tests and architecture check: `--run` was on, but Step 00 has no code or `package.json`, so the report has no result for them.
- Whether your GitHub fork is added to the Claude project, and whether the two skills are on your Claude account.
- Whether the skill checks were done without help: only you know that. I did not open the README's "Check your answers" sections.
- "Everything is committed" and the tag: the code lists both as "not checked", because the step is still in progress.

## 4. Your decisions

- [ ] Which route you are on, and your hours (`NOTES.md`, lines 3 and 4).
- [ ] For each of the seven checks, whether you passed, and what you read if you didn't (`NOTES.md`, lines 21 to 27).
- [ ] Your three reflection lines (`NOTES.md`, lines 31 to 33).
- [ ] Whether to commit the two reports with the step, and what to do with `.claude/skills/work-checker.zip` (it is yours to keep, move or delete).
