# Step 00 notes: Are You Ready? Readiness Check

Route: Semester edition
Hours: in class 3 · at home 3 · total 6

## My tool versions

Checked on 2026-12-26, on Windows 11.

| Tool | Version | Ready? |
| --- | --- | --- |
| Node.js | v24.22.3 (updated from v20.10.0) | Yes |
| npm | 11.19.1 | Yes |
| git | 2.52.0.windows.1 | Yes |
| cf (Cloudflare CLI) | 1.4.0 | Yes |

## The seven checks

| Check | Passed? | What I read |
| --- | --- | --- |
| 1. Git and GitHub | Not yet: fork and clone done; passes once my commit and the `step-00-done` tag are on GitHub |  |
| 2. The terminal | Not yet: versions and environment variable test done; moving into the fork's folder with `cd` not shown | To read: 12.2 and field guide F0 |
| 3. Reading TypeScript | Not yet: the three test answers are correct; two follow-ups in my own words not answered | To read: 14.4, 14.5 and 14.8 |
| 4. HTTP, JSON and APIs | Not yet: not answered | To read: 14.7 |
| 5. SQL basics | Yes, after a few tries and an explanation from Claude | Book sections 19.2 and 19.3 suggested; not confirmed as read |
| 6. Keeping secrets safe | Not yet: not answered | To read: 14.7, 17.8, field guide F0, F1 and F6 |
| 7. Working with Claude in a Claude project | Not yet: local folder added; GitHub fork not added to the project, and the rest of the test not shown | To read: 12.1, 12.3, 12.6, 12.8 and 16.1 |

## Reflection

- What I learned: An MCP server gives an AI client tools it can call. Each tool has a name, a description and an input schema, and the model relies on these to decide when to use it.
- What was hard, and how I got past it: The work-checker skill wouldn't work in Claude chat, so I uploaded its zip to my Claude account.
- What I will learn next on my own: How to write clearer tool descriptions and stricter input schemas, so the model picks the right tool and handles bad input well. I'll practise with a small read-only tool on a dataset like the ones I use as a data analyst.
