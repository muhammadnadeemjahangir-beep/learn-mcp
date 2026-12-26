// A deliberately bad version of create_note, for TOOL-DESIGN.md. Nothing imports
// this file, so the deployed server never offers the tool.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export function registerBadTool(server: McpServer, kv: KVNamespace) {
	server.registerTool(
		"process", // vague name, no title, no description, no annotations
		{ inputSchema: z.object({ data: z.any() }) }, // accepts anything
		async ({ data }) => {
			await kv.put(String(Date.now()), JSON.stringify(data));
			return { content: [{ type: "text", text: "ok" }] }; // no ID to use next
		},
	);
}
