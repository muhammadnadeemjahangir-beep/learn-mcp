# How sign-in works

This file was written by Claude, as instructions 2 to 8 of the step ask. The step's notes are in [NOTES.md](NOTES.md).

## One call, from start to finish

1. Claude calls `/mcp` without a token. The server answers 401 and says where its sign-in details are.
2. The app opens `/sign-in`. The person signs in, or creates an account and gets a company of their own as its admin.
3. A person in more than one company chooses one on `/select-company`. Better Auth refuses a company they don't belong to.
4. `/consent` shows which app is asking and where it will send them. On Allow, the app gets a token that holds the user ID and the company ID.
5. On every call, `src/index.ts` checks the token, then looks up the person's role in D1. Someone who was removed gets 403 on their next call. Signing in again doesn't bring them back: only a new person gets a company, so they see a page that says they don't belong to one.
6. `noteStore` in `src/notes.ts` turns the company and user from the token into the start of every KV key: `org:<orgId>:user:<userId>:note:<noteId>`. No tool accepts a company or user ID.

## Where the settings are

Each option in `src/auth.ts` has a comment that says why it is set. The main choices:

| Choice | Why | What it costs |
| --- | --- | --- |
| Email and password | Needs no Google or GitHub app | Emails aren't verified yet, so invitations are switched off |
| Tokens last 15 minutes | A stolen one is soon useless | Apps refresh more often |
| A refresh token works once | A second use is refused | An app that loses a reply must sign in again |
| The role is read on every call, not kept in the token | A demotion works at once | One small D1 read for each call |
| Anyone may create an account | The grader and new customers can try it | Strangers can too, each in an empty company of their own |

## How an app identifies itself

- **Client ID Metadata Document (preferred):** the app's ID is a web address that describes it. Only addresses on `claude.ai`, `claude.com` and `chatgpt.com` are fetched.
- **Dynamic Client Registration (fallback):** the app registers itself, with a name it chose. The consent page says that name isn't verified.

## Security review

| Checked | Result |
| --- | --- |
| Token validation | Signature, issuer, audience and expiry. Tests try a changed token and correctly signed ones with a wrong audience, issuer or date |
| Return addresses | Only an address the app registered. A changed consent link is refused |
| Metadata fetcher | Refuses 301, 302, 303, 307 and 308, and lets 304 through. A test for each |
| Secrets | Only in Cloudflare and the git-ignored `.dev.vars`. The server refuses to run without one |
| Other websites (CORS) | None may read replies from `/mcp`. The sign-in pages can't be put in a frame |
| Password guessing | Limited for each address, counted in D1 |
| Member list | Only admins, through `list_company_members`. Better Auth's own two addresses for it are switched off |
| Page cursors | A cursor from someone else's list shows none of their notes |
| Change notifications | Each user has their own listeners, so one company can't tell when another saves a note |

**Known limits:** a Worker can't check which computer a web name leads to, so the list of allowed hosts is the protection there. There is no email verification, password reset or company sign-in (SSO) yet.
