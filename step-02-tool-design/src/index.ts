import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.ts";

// Safe to create once: it holds the factory, not any request's data.
const handler = createMcpHandler(() => createServer(env.NOTES));

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;
