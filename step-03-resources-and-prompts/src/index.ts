import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.ts";

// Safe to create once: it holds the factory, not any request's data.
const handler = createMcpHandler(() =>
	// The server is new for every request, but listeners are attached to the
	// handler, so the handler is what tells them that the list of notes changed.
	createServer(env.NOTES, () => handler.notify.resourcesChanged()),
);

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;
