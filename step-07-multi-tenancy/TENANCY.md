# How this server keeps companies apart

One deployment serves every Stockroom customer. This record says how their data is kept apart, why, and which tests prove it.

## The three ways

| | Shared tables with row-level security | A schema for each company | A database for each company |
| --- | --- | --- | --- |
| **Isolation** | Every row carries `org_id`, and Postgres hides other companies' rows. It depends on the company being set for each transaction | Depends on the schema the connection is set to use | Strongest: another company's rows aren't in the database at all |
| **Cost** | A few rows for each new company | A set of tables for each company | A database for each company, with its own compute when it is its own Neon project |
| **Migrations** | Run once | Run once for each company | Run once for each company, and one that is missed breaks the tools there |
| **Noisy neighbours** | One company's heavy reports can slow the others | The same: they share one compute | None, with its own Neon project |
| **Backups** | A restore takes every company back together. One company alone must be copied out by `org_id` | Hard to restore one company alone | One company can be restored without touching the others |
| **Compliance** | Harder to show to an auditor, and one region for all | The same | Easiest: its own region, backups and deletion |

Sources: [Neon on multitenancy](https://neon.com/docs/guides/multitenancy), and the book's lesson [19.7](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/).

## The decision

- **Shared tier, the default.** The small distributors share tables, under the row-level security of Step 06. One migration serves them all, and a new customer costs a few rows.
- **Enterprise tier, for a written reason.** The large retailer gets a Neon database of its own, because its contract asks for one. It has the same tables, the same migrations and the same row-level security, so a routing mistake still shows no rows.
- **No schema for each company.** It has the many migrations of separate databases, without their separate compute and backups. Neon advises against it for this kind of product.

The dedicated database is a **separate Neon project**, not a second database in the `learn-mcp` project. A project has its own compute, region and restore, which are the reasons a customer pays for this tier.

Neon itself prefers a project for each customer where possible. We don't do that for everyone, because each one adds a migration target, a Hyperdrive config and a login to look after.

## Where the company comes from

1. The user picks a company when they connect. The access token carries it for its whole life.
2. On every request, the server reads the user's membership, their role and the company's tier from the sign-in database. No membership means no access, even with a token that is still valid.
3. Every handler gets one tenant context: `{ orgId, userId, role, tier }`. No tool takes a company or user ID as input.

Membership decides **which company's data** a call may touch. The role decides **what the call may do** there.

The `tenants` table (company, tier, database binding) sits in D1 beside the memberships, although D1 is otherwise for sign-in data only. One read then answers "is this person a member, and where is the data?", and an enterprise call never opens the shared database. It holds no business data. A company with no row in it is refused, never sent to the shared tables by default.

## Every place that touches company data

| Place | How it gets the company |
| --- | --- |
| The five sales tools that read (`describe_schema`, `answer_business_question`, `get_sales_summary`, `list_orders`, `compare_designs`) | From the tenant context, through the tenant router. The company is set for one transaction |
| `create_order` | The same, in a transaction that may write |
| `list_company_members`, and the new `invite_member` and `remove_member` | From the tenant context, with the admin role checked inside the tool |
| `list_my_companies` | From the user ID in the context. It shows only that person's own companies |
| Company settings in Neon | From the tenant context, under row-level security |
| Company settings in KV | The key is made by `tenantKey(ctx, "settings")`, so it starts with `org:<orgId>:` |
| The `list_orders` cursor | It holds a position and the filters, and gives no rights. The rows come from the token's company |
| Logs | A failed tool logs its name and an error code, without the company or the user. Only a missing company database logs the company ID. Never a row, a token or an input |
| Durable Objects, queue messages, Workflow runs, tasks and events (later steps) | `tenantObjectName(ctx)` and the `TenantEnvelope` type |
| Resources and prompts | This server has none. A new one must take the tenant context like a tool |

## Known limits

- **Invitations.** The server sends no email and doesn't verify addresses. An invitation can be accepted only on the `/invitations` page, by a signed-in user whose **verified** email matches it. Until email sending is added, Stockroom's staff must confirm the address in another way and mark it as verified in D1.
- **Settings.** The copy in KV can be up to five minutes old, so nothing that must be exact at once (a block, a limit on money) may be read from it.
- **Noisy neighbours.** Shared companies have no call limits yet. Step 11 adds them.

## Test results

*Run on 30 December 2026 with `npm test`: 202 tests passed, 34 of them in `test/tenancy/`.*

The suite uses three companies: two in the shared tables and one with a database of its own. It runs in both directions between the shared and the dedicated company, and between the two neighbours in the shared tables. Every attempt failed, as it must:

| Attempt | Result |
| --- | --- |
| Every tool that reads | Only the caller's own company |
| The other company's order number, customer, product or page cursor | Nothing found |
| An order for the other company's customer or product | Refused, and a normal order is saved only at home |
| Changing the other's settings, inviting into it, or removing its people | No effect there |
| A query with no company filter, on all seven tables | Row-level security shows only the caller's rows |
| The other's cache key, or a company ID made to look like one | No shared entry |
| Choosing a company at sign-in without being a member | Refused |
| A token that is still valid after removal, or signing in again | Refused |
| Resources and prompts | This server has none |

A suite that never fails proves nothing. So each of these bugs was planted in the real code, tested and removed again. The suite failed every time:

| Planted bug | Tests that failed |
| --- | --- |
| The row-level security policy on `orders` shows every row | 3 |
| The cache key leaves out the company | 5 |
| A removed member is still let in | 3 |
| The member list has no company filter | 1 |
| `remove_member` looks in every company | 9 |
