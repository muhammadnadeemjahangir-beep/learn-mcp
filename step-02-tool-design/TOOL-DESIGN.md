# One tool, designed badly and designed well

The bad version is `process` in [`src/bad-design.ts`](src/bad-design.ts). Nothing imports it, so it is never deployed. The good version is `create_note` in [`src/server.ts`](src/server.ts). Both save a note to Workers KV.

The model never sees the code. It sees only what is in this table.

| | Bad: `process` | Good: `create_note` | What the difference does |
| --- | --- | --- | --- |
| **Name** | A word that fits any task | The action and the thing | Clients that search tools by keyword can match "note" and "create" |
| **Description** | None | What it does, when to use it, what it doesn't do | "Write down that Ali called" leads to this tool, and an edit request doesn't |
| **Input** | `data`, anything at all | `title`, `text`, and `tag` from five choices, with length limits | The model knows what to send, and a wrong call fails with a reason |
| **Result** | `ok` | The saved note, with its ID | The next call, such as `get_note` or `delete_note`, has the ID it needs |
| **Annotations** | None | Not read-only, not destructive | The app can tell a safe tool from a risky one |

## Why the good version should be called correctly more often

Take "Called Ali at Karachi Foods, he wants a price list on Friday."

- With `process`, nothing links the request to the tool. If the model does call it, it must invent a shape for `data`, and two calls may save two different shapes that no other tool can read.
- With `create_note`, the words "log" and "call" are in the description, each field says what belongs in it, and `call` is one of the tags.

This is reasoning from the design, not a measured result. The test in Claude and ChatGPT shows what the models do with the good version.
