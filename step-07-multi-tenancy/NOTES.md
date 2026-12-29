# Step 07 notes: Multi-tenant MCP servers and databases

Live server: https://learn-mcp-step-07.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: around 8

## What I built and how to run it

I built a server that manages company data and keeps each company's information secure.

Run these in `step-07-multi-tenancy/`:

- `npm install` installs the pinned packages.
- Copy `.dev.vars.example` to `.dev.vars`. Make the four connection files that `.env.example` describes: `.env.step-07`, `.env.step-07-dev`, `.env.tenant-retailer` and `.env.tenant-retailer-dev`. Git ignores them all.
- `npm run typecheck` checks the TypeScript. `npm test` starts its own Postgres on this computer, with a shared and a dedicated database, and deletes it afterwards.
- `npm run db:migrate:all:dev` and `npm run db:migrate:all` run the missing migrations on every customer's database.
- `npm run connector:dev` and `npm run connector:dev:retailer` give the server's own role a login on the dev branches, for `npm run dev`.
- `npm run hyperdrive:create` and `npm run hyperdrive:create:retailer` create the two Hyperdrive configs.
- `npm run db:seed:step -- <company ID>` copies the demo sales into a shared company. `npm run db:seed:retailer -- <company ID>` puts a marked copy in the retailer's database.
- `npm run migrate:local` makes the sign-in tables on this computer, and `npm run migrate:remote` the online ones.
- `npm run deploy:first` publishes the first time. After that, use `npm run deploy`.

The isolation decision and the test results are in `TENANCY.md`.

## My decisions

- I kept most companies in one shared database because it saves cost and makes management easier.
- I gave the big retailer its own database because it needs better performance, isolation and independent scaling.

## Practice

Practice:

## Reflection

- What I learned: How to build a multi-tenant system, manage database security and protect company data.
- What was hard, and how I got past it: Understanding database isolation and access control was difficult. I got past it by learning, testing and fixing issues gradually. Earlier I logged in with same user and applied retailer as well as distributor related queries then disconnected the connector then retest the queries. Similarly I submit wrong screenshot and rectified by retesting and submit again on indication.
- What I will learn next on my own: Advanced database security, cloud deployment and scaling multi-tenant applications.
