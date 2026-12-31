# Step 09 notes: Generative UI with MCP Apps

Live server: https://learn-mcp-step-09.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: 5 - 6 hours

## What I built and how to run it

A sales management system to view orders, analyze monthly sales and create new orders.

Run these in `step-09-generative-ui-mcp-apps/`:

- `npm install` installs the pinned packages.
- Copy `.dev.vars.example` to `.dev.vars`. Make the connection files that `.env.example` describes. Git ignores them all.
- `npm run build:widgets` builds each screen in `widgets/` into one file. The dev, test and deploy commands run it first.
- `npm run preview:widgets` shows the screens on this computer with sample data, without Claude or ChatGPT.
- `npm run typecheck` checks the TypeScript. `npm test` starts its own Postgres and deletes it afterwards.
- `npm run db:migrate:all` runs the missing migrations on every customer's database. Step 09 adds `0010_order_request_id.sql`.
- `npm run db:seed:step -- <company ID>` copies the demo sales into a company.
- `npm run deploy:first` publishes the first time. After that, use `npm run deploy`.

## Tested in Claude and ChatGPT

Tested on 1 January 2027 with the same three requests in both apps.

| Request | Screen | Claude | ChatGPT |
| --- | --- | --- | --- |
| Show me all orders placed by Karachi Foods in December 2026 | Table | Works, with a short summary | Works, but it lists the orders again |
| How did our sales go month by month in 2026? | Line chart | Works, with a short summary | Works, but it adds its own chart and table |
| I want to add a new order for Karachi Foods | Form | Works, and it saved SO-1124 | Works, and it asked about the duplicate of SO-1124 |

## My decisions

I decided to:

- Use tables to view and compare orders easily.
- Use charts to understand monthly sales trends.
- Use an order form to enter customer orders accurately.

I decided to give each order request a unique ID because it prevents duplicate orders when a salesperson retries after a slow internet connection or timeout.

## Practice

Practice:

## Reflection

- What I learned: The Chat App draws the screens, while the server provides the data. I also learned how to decide where to use tables, line graphs, bar charts, and input forms based on the type of information and user requirements.
- What was hard, and how I got past it: The scenario about the slow speed of internet while which the salesman entered new order and to avoid duplicate entry was a bit difficult but I suggested few option then got refined by learning, fixing and testing.
- What I will learn next on my own: Advanced SQL queries, database relationships, and sales data visualization.
