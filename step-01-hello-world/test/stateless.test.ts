import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

// One tools/call request in the 2026-07-28 format: no handshake and no session,
// so everything the server needs travels with the request.
async function callTool(id: number, name: string, args: Record<string, string>) {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			// The handler checks Host, which a real client always sends.
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": "2026-07-28",
			"Mcp-Method": "tools/call",
			"Mcp-Name": name,
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method: "tools/call",
			params: {
				name,
				arguments: args,
				_meta: {
					"io.modelcontextprotocol/protocolVersion": "2026-07-28",
					"io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		}),
	});
	const text = await response.text();
	expect(response.status, text).toBe(200);
	// The reply is plain JSON, or one server-sent event with JSON on its data line.
	const data = text.split("\n").find((line) => line.startsWith("data: {"));
	return JSON.parse(data ? data.slice("data: ".length) : text);
}

it("gives each of 20 concurrent greet calls its own name", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `Customer-${i + 1}`);
	const replies = await Promise.all(
		names.map((name, i) => callTool(i + 1, "greet", { name })),
	);

	replies.forEach((reply, i) => {
		expect(reply.id).toBe(i + 1);
		expect(reply.result.structuredContent.greeting).toBe(
			`Hello, ${names[i]}! Welcome to Stockroom.`,
		);
	});
});

it("get_time uses UTC when no timezone is given", async () => {
	const reply = await callTool(1, "get_time", {});
	expect(reply.result.structuredContent.timezone).toBe("UTC");
});

it("get_time explains how to fix an unknown timezone", async () => {
	const reply = await callTool(1, "get_time", { timezone: "Asia/Karachee" });
	expect(reply.result.isError).toBe(true);
	expect(reply.result.content[0].text).toContain("Asia/Karachi");
});
