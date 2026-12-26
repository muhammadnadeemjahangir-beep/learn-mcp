# Step 02 notes: Designing Good Tools

Live server: https://learn-mcp-step-02.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: in class 1 · at home 0 · total 1

## What I built and how to run it

I built a customer notes system using MCP tools that allows ChatGPT and Claude to create, save, retrieve, list, and manage customer interaction notes.

Run these in `step-02-tool-design/`:

- `npm install` installs the pinned packages.
- `npm run dev` starts the server on this computer, with its own local notes. Add `/mcp` to the URL it prints.
- `npm run typecheck` checks the TypeScript.
- `npm test` runs the tests.
- `npm run deploy` publishes the Worker `learn-mcp-step-02` to Cloudflare.

The bad-versus-good tool comparison is in [TOOL-DESIGN.md](TOOL-DESIGN.md).

## My decisions

If two notes match the name Ali, the server should not delete either note immediately. It should ask the user to identify the correct note before deleting anything.

## Why the notes are not kept in memory

Notes stored only in the server's memory can disappear when the server restarts or shuts down because RAM is temporary and does not permanently save data.

## Practice

Practice:

## Reflection

- What I learned: I learned how MCP connects AI assistants with external tools and how saved notes can be shared and accessed across different AI assistants through a common server.
- What was hard, and how I got past it: The challenging part was verifying that ChatGPT and Claude were actually using the correct MCP tools. I tested creating and retrieving customer notes in both assistants and captured screenshots as evidence.
- What I will learn next on my own: I want to learn how to build more advanced MCP tools, implement persistent database storage, handle duplicate records safely, and connect AI assistants with real business workflows.
