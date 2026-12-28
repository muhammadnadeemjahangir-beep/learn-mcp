# Step 04 notes: Sign-in and companies

Live server: https://learn-mcp-step-04.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: in class 0 · at home 2 · total 2

## What I built and how to run it

To make separate account online

This step added company management, user authentication and role-based access. Ali and Sara can maintain their own company notes separately. Ali cannot see Sara's company's notes, and Sara cannot access Ali's company's information.

Run these in `step-04-auth/`:

- `npm install` installs the pinned packages.
- `npm run migrate:local` makes the sign-in tables on this computer. Before `npm run dev`, copy `.dev.vars.example` to `.dev.vars` and put a random value in it.
- `npm run dev` starts the server on this computer. Add `/mcp` to the URL it prints.
- `npm run typecheck` checks the TypeScript, and `npm test` runs the tests.
- `npm run migrate:remote` makes the tables in the online database.
- `npm run deploy:first` publishes the first time and makes the secret. After that, `npm run deploy` publishes.

How sign-in works, and the security review, are in [AUTH.md](AUTH.md).

## My decisions

It should only say record not found

I chose "Record not found" because it is a simple and neutral message. It does not reveal whether a record exists in another company's account, helping maintain privacy and data security.

Sara should only have access to information belonging to her own company. Telling her that the note belongs to another company could reveal private business information. The system should simply show "Record not found" to protect company privacy.

## Defence video

Link: https://1drv.ms/v/c/6bff392e438d41c8/IQBLzVI77k9ERaI5OtfqYhawAYg3mFGJLK-pSkCC6FCevws?e=yio9ep

## Practice

Practice:

## Reflection

- What I learned: To create and connect connector and call via account with separate space
- What was hard, and how I got past it: Understanding powershell commands error handling output. I logged in again to authenticate my account, then ran the publish command again. This time it worked and the project was published successfully.
- What I will learn next on my own: relational database
