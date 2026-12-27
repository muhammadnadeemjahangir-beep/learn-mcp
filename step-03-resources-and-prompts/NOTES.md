# Step 03 notes: Resources and Prompts

Live server: https://learn-mcp-step-03.muhammadnadeemjahangir.workers.dev/mcp
Route: Semester edition
Hours: in class 1 · at home 2 · total 3

## What I built and how to run it

I selected the Notes tool and the Summarize My Notes prompt from the + menu in Claude. The Notes tool helps me save and access my notes whenever I need them, while the summary prompt helps me get a quick overview of my saved notes.

Run these in `step-03-resources-and-prompts/`:

- `npm install` installs the pinned packages.
- `npm run dev` starts the server on this computer, with its own local notes. Add `/mcp` to the URL it prints.
- `npm run typecheck` checks the TypeScript.
- `npm test` runs the tests.
- `npm run deploy` publishes the Worker `learn-mcp-step-03` to Cloudflare.

## My decisions

I decided to keep the summary limited to the last 7 days because I think recent notes are more useful for reviewing current activities. There is no need to go through all the old notes every time I want a quick update.

## Why prompts are rarely used today, and how a skill differs

Prompts are not used as much in a fixed or complicated way nowadays because we can simply explain what we want from AI in normal language. A skill is different because it gives AI a set of reusable instructions to help it perform a particular task whenever needed.

## Tool, resource or prompt?

I understood it this way: saving a note is a tool because it actually performs an action and stores information on the server. Attaching a note is a resource because it gives AI information to work with. The summary is a prompt because it tells AI what to do with that information.

The full table is in [PRIMITIVES.md](PRIMITIVES.md).

## How Claude and ChatGPT show resources and prompts

- Claude: When I selected the Notes tool and the summary prompt, Claude showed me the saved note and the instructions for summarizing it. This helped me understand how Claude can use the connected server and the selected prompt together.
- ChatGPT: No, the + menu doesn't show the notes or the prompt.

## Practice

Practice:

## Reflection

- What I learned: I learned how different components, such as tools, resources, and prompts, work together in an AI application.
- What was hard, and how I got past it: Initially, it was a little difficult to understand how everything connects and communicates with the notes server. I got through it by following the steps, testing things myself, and fixing issues along the way.
- What I will learn next on my own: Going forward, I would like to explore more features and learn how to make the application more useful and practical.
