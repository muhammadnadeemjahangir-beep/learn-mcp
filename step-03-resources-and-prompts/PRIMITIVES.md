# Tool, resource or prompt?

This file was written by Claude, as instructions 3 to 5 of the step ask. The step's notes are in [NOTES.md](NOTES.md).

## Each feature, and why

| Feature | Kind | Who decides to use it | Why it is this kind |
| --- | --- | --- | --- |
| `list_notes` | Tool | The model | The model needs it in the middle of a task, and chooses the page size and cursor |
| `get_note` | Tool | The model | It returns the same text as the resource, but the model can call it by itself, and it works in clients that don't show resources |
| `create_note` | Tool | The model | It changes data, and only a tool may do that |
| `delete_note` | Tool | The model | It changes data, and its annotation warns the app that it is destructive |
| `note://{id}` | Resource | The app or the user | A note is fixed text at an address, so a rep can attach it to a chat on purpose |
| `summarize_notes` | Prompt | The user | It is a ready-made request that a manager picks. It only builds a message, and the model does the work |

**Should anything move?** No. `get_note` and `note://{id}` overlap on purpose: one is for the model, the other for the person. In step 10, the procedure inside `summarize_notes` is a good candidate for a skill.

## Why prompts are rarely used, and how a skill differs

A prompt works only if the client shows it and the user remembers to pick it. Many clients show prompts poorly or not at all, so servers can't rely on them.

| | MCP prompt | Skill served over MCP (step 10) |
| --- | --- | --- |
| **Who picks it** | The user, from a menu | The model, when the task matches the skill's description |
| **When it loads** | When the user picks it | When the task needs it. Until then, only its name and description are in view |
| **Across clients** | Depends on each client having a prompt menu | Doesn't depend on a prompt menu, though a client still needs to support skills, or be given a tool that reads them |

## Limits of this design

- `resources/list` offers the newest 50 notes, because the SDK's built-in list sends one page. Any older note can still be read at its `note://` address.
- There is no sign-in yet, so anyone with the server's URL can read every note. Step 4 fixes that.

## Watch the list-changed notification arrive

A stateless server has no standing connection to a client. A client that wants news opens a `subscriptions/listen` request and keeps it open, and `handler.notify.resourcesChanged()` writes to the streams open on that same handler. Cloudflare runs many copies of a Worker, each with its own handler, so a listener on another copy hears nothing. That is fine here: a missed notification loses no data, because the notes are in KV and a later `resources/list` shows them. KV can take up to a minute to show a change everywhere, so a list read straight after a notification may still be the old one.

Start `npm run dev`, then use two Git Bash windows. Change the port if `npm run dev` prints another one.

**Window 1** holds the stream open:

```bash
curl -N http://localhost:5173/mcp \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2026-07-28" -H "Mcp-Method: subscriptions/listen" \
  -d '{"jsonrpc":"2.0","id":1,"method":"subscriptions/listen","params":{"notifications":{"resourcesListChanged":true},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"curl","version":"1.0.0"},"io.modelcontextprotocol/clientCapabilities":{}}}}'
```

**Window 2** creates a note:

```bash
curl http://localhost:5173/mcp \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -H "MCP-Protocol-Version: 2026-07-28" -H "Mcp-Method: tools/call" -H "Mcp-Name: create_note" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"create_note","arguments":{"title":"Curl test","text":"Hello"},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"curl","version":"1.0.0"},"io.modelcontextprotocol/clientCapabilities":{}}}}'
```

Window 1 first shows `notifications/subscriptions/acknowledged`, then `notifications/resources/list_changed` when the note is created.
