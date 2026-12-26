# Step 01 notes: Hello World: A Minimal Remote MCP Server on Cloudflare

Live server: https://learn-mcp-step-01.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: in class 1 · at home 0 · total 1

## What I built and how to run it

My server can provide tools like greet to welcome users and get_time to show the current time in a specified timezone.

Run these in `step-01-hello-world/`:

- `npm install` installs the pinned packages.
- `npm run dev` starts the server on this computer and prints its local URL. Add `/mcp` to it in the MCP Inspector.
- `npm run typecheck` checks the TypeScript.
- `npm test` runs the tests, including 20 `greet` calls at once.
- `npm run deploy` publishes the Worker `learn-mcp-step-01` to Cloudflare. Sign in first with `npx cf auth login`.

## My decisions

I chose UTC because it is a universal standard time and avoids confusion between different timezones, and a wrong timezone gives an error because it prevents the server from returning an incorrect time.

## Why each request gets a new server

If Ayesha and Bilal share one server, their requests could interfere with each other if they use shared data, but with separate servers, each request has its own isolated environment and does not affect the other.

## Practice

Practice:

## Reflection

- What I learned: The main thing I learned is how MCP servers work, how to create tools, and how AI applications can use those tools to perform tasks.
- What was hard, and how I got past it: I got confused when I was trying to understand how the MCP server handles requests, so I studied the code, tested the tools, and checked their responses.
- What I will learn next on my own: Next I want to learn TypeScript and how to build more advanced MCP servers and connect them with AI agents.
