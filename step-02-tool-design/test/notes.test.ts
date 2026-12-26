import { env, exports } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";

// One request in the 2026-07-28 format: no handshake and no session, so
// everything the server needs travels with the request.
async function send(method: string, params: Record<string, unknown>) {
	const headers: Record<string, string> = {
		// The handler checks Host, which a real client always sends.
		Host: "localhost",
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		"MCP-Protocol-Version": "2026-07-28",
		"Mcp-Method": method,
	};
	if (typeof params.name === "string") headers["Mcp-Name"] = params.name;
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers,
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method,
			params: {
				...params,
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
	return JSON.parse(data ? data.slice("data: ".length) : text).result;
}

const call = (name: string, args: Record<string, unknown> = {}) =>
	send("tools/call", { name, arguments: args });

const save = async (title: string) =>
	(await call("create_note", { title, text: `About ${title}` })).structuredContent;

const MISSING_ID = "note_000000000000000";

beforeEach(async () => {
	const { keys } = await env.NOTES.list();
	await Promise.all(keys.map((key) => env.NOTES.delete(key.name)));
});

it("offers four notes tools with the right safety hints", async () => {
	const { tools } = await send("tools/list", {});
	const hints = Object.fromEntries(
		tools.map((t: { name: string; annotations: Record<string, boolean> }) => [
			t.name,
			[t.annotations.readOnlyHint, t.annotations.destructiveHint],
		]),
	);
	expect(hints).toEqual({
		list_notes: [true, false],
		get_note: [true, false],
		create_note: [false, false],
		delete_note: [false, true],
	});
});

it("creates, reads and deletes a note", async () => {
	const created = await call("create_note", {
		title: "Ali, Karachi Foods",
		text: "Wants a price list on Friday",
		tag: "call",
	});
	const { id } = created.structuredContent;
	expect(created.content[0].text).toContain(id);

	const read = await call("get_note", { id });
	expect(read.structuredContent).toEqual(created.structuredContent);
	expect(read.content[0].text).toContain("price list");

	const deleted = await call("delete_note", { id });
	expect(deleted.structuredContent).toEqual({ deletedId: id, title: "Ali, Karachi Foods" });
	expect((await call("get_note", { id })).isError).toBe(true);
});

it("keeps notes in KV, not in the Worker's memory", async () => {
	const { id } = await save("Sana");
	expect(await env.NOTES.get(`note:${id}`, "json")).toMatchObject({ title: "Sana" });
});

it("lists newest first, in pages, without the full text", async () => {
	for (const title of ["first", "second", "third"]) {
		await save(title);
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	const page1 = (await call("list_notes", { limit: 2 })).structuredContent;
	expect(page1.notes.map((n: { title: string }) => n.title)).toEqual(["third", "second"]);
	expect(page1.notes[0]).not.toHaveProperty("text");

	const page2 = (await call("list_notes", { limit: 2, cursor: page1.nextCursor }))
		.structuredContent;
	expect(page2.notes.map((n: { title: string }) => n.title)).toEqual(["first"]);
	expect(page2.nextCursor).toBeUndefined();
});

it.each(["get_note", "delete_note"])("%s says what to do about a missing note", async (tool) => {
	const reply = await call(tool, { id: MISSING_ID });
	expect(reply.isError).toBe(true);
	expect(reply.content[0].text).toContain("list_notes");
});

it.each([
	["get_note", { id: "Ali" }, "list_notes"],
	["create_note", { title: "   ", text: "x" }, "title is empty"],
	["create_note", { title: "x", text: "y".repeat(2001) }, "2000 characters"],
	["create_note", { title: "x", text: "y", tag: "phone" }, "complaint"],
])("%s explains invalid input %#", async (tool, args, hint) => {
	const reply = await call(tool, args);
	expect(reply.isError).toBe(true);
	expect(reply.content[0].text).toContain(hint);
});
