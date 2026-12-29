# Step 06 notes: Production data tools on Neon

Live server: https://learn-mcp-step-06.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: in class 0 · at home 6 · total 6

## What I built and how to run it

In this step I added Row-Level Security (RLS) to all six tables in my database.

Run these in `step-06-neon-production/`:

- `npm install` installs the pinned packages.
- Copy `.dev.vars.example` to `.dev.vars`. Copy `.env.example` to `.env.step-06-dev` and `.env.step-06`. Then put the real values in. Git ignores all three.
- `npm run typecheck` checks the TypeScript. `npm test` starts its own Postgres on this computer, runs every migration and test, and deletes it.
- `npm run db:migrate:dev` runs the new migrations on the `step-06-dev` branch, and `npm run db:migrate:step` on the `step-06` branch, which the online server uses.
- `npm run connector:dev` gives the server's own role a login on the dev branch, for `npm run dev`.
- `npm run hyperdrive:create` does the same on the `step-06` branch and creates the Hyperdrive config.
- `npm run db:seed:dev -- <company ID>` and `npm run db:seed:step -- <company ID>` copy the demo sales into a company.
- `npm run migrate:local` makes the sign-in tables on this computer, and `npm run dev` starts the server.
- `npm run deploy:first` publishes the first time. After that, use `npm run deploy`.

## My decisions

I agreed to use a separate database role with limited permissions, because it is safer than using the owner account for everything. If something goes wrong or the app is hacked, the damage will be limited.

## Which check catches which bug

*Written by Claude, from the test runs. Each bug was planted in the real code, tested, and then removed.*

| Planted bug | Data matrix (server's role, row-level security on) | Query check (a login that skips row-level security) |
| --- | --- | --- |
| The write rule on `orders` accepts any company (`WITH CHECK (true)`) | Caught it | Did not see it |
| The company is never set for the transaction | Caught it | Caught it |
| `list_orders` has no company filter | Did not see it | Caught it |

Both checks are in `test/isolation.test.ts`. `test/roles.test.ts` checks that the server's role has no `BYPASSRLS`.

**In my own words:** The data matrix check catches the bug where one company can write data for another company. It tests company separation and checks whether users can access or change another company's data.

## How I know the requests go through Hyperdrive

*Written by Claude, from checks on 29 December 2026.*

- After the tests in Claude and ChatGPT, the database listed three open connections with the name `Cloudflare Hyperdrive`, all logged in as `sales_connector`.
- The Worker holds no other database connection string.
- Query caching is off in the Hyperdrive config.

## Practice

Practice:

## Reflection

- What I learned: I learned that Row-Level Security protects company data and makes sure one company cannot access another company's records, even if a query has a mistake.
- What was hard, and how I got past it: The hard part was understanding how RLS, Hyperdrive caching and security tests work. I got past it by studying examples and testing different situations.
- What I will learn next on my own: Next, I want to learn more about Hyperdrive, database caching and how to make multi-company applications more secure on my own.
