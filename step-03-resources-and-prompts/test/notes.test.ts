import { createExecutionContext } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import worker from "../src/index.ts";

// One request in the 2026-07-28 format: no handshake and no session, so
// everything the server needs travels with the request.
function post(
	method: string,
	params: Record<string, unknown>,
	target: (request: Request) => Promise<Response> = (request) => exports.default.fetch(request),
): Promise<Response> {
	const headers: Record<string, string> = {
		// The handler checks Host, which a real client always sends.
		Host: "localhost",
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		"MCP-Protocol-Version": "2026-07-28",
		"Mcp-Method": method,
	};
	const name = params.name ?? params.uri;
	if (typeof name === "string") headers["Mcp-Name"] = name;
	const request = new Request("http://localhost/mcp", {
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
	return target(request);
}

async function reply(response: Response) {
	const text = await response.text();
	// The reply is plain JSON, or one server-sent event with JSON on its data line.
	const data = text.split("\n").find((line) => line.startsWith("data: {"));
	return JSON.parse(data ? data.slice("data: ".length) : text);
}

async function send(method: string, params: Record<string, unknown> = {}) {
	const response = await post(method, params);
	const message = await reply(response);
	expect(response.status, JSON.stringify(message)).toBe(200);
	return message.result;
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

it("gives the saved date in the text, for clients that show the model only text", async () => {
	const { id, createdAt } = await save("Zara");
	expect((await call("list_notes")).content[0].text).toContain(createdAt);
	expect((await call("get_note", { id })).content[0].text).toContain(createdAt);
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

it("lists each note as a resource, and reads back the text a tool saved", async () => {
	const { id } = await save("Bilal");
	const { resources } = await send("resources/list");
	expect(resources).toHaveLength(1);
	expect(resources[0]).toMatchObject({ uri: `note://${id}`, title: "Bilal" });

	const { contents } = await send("resources/read", { uri: resources[0].uri });
	expect(contents).toEqual([
		{ uri: `note://${id}`, mimeType: "text/plain", text: "About Bilal" },
	]);
});

it("offers the note://{id} template", async () => {
	const { resourceTemplates } = await send("resources/templates/list");
	expect(resourceTemplates).toMatchObject([{ uriTemplate: "note://{id}" }]);
});

it.each([`note://${MISSING_ID}`, "note://Ali"])("answers not found for %s", async (uri) => {
	const { error } = await reply(await post("resources/read", { uri }));
	expect(error).toMatchObject({ message: expect.stringContaining("not found"), data: { uri } });
});

it("offers one prompt, with an optional tag", async () => {
	const { prompts } = await send("prompts/list");
	expect(prompts).toMatchObject([
		{ name: "summarize_notes", arguments: [{ name: "tag", required: false }] },
	]);
});

it("fills the tag into the prompt, and points at the tools and resources", async () => {
	const text = async (args: Record<string, string>) =>
		(await send("prompts/get", { name: "summarize_notes", arguments: args })).messages[0].content
			.text;
	expect(await text({ tag: "order" })).toContain('tagged "order"');
	const all = await text({});
	expect(all).not.toContain("tagged");
	for (const part of ["list_notes", "get_note", "note://"]) expect(all).toContain(part);
});

it("rejects a tag that doesn't exist", async () => {
	const { error } = await reply(
		await post("prompts/get", { name: "summarize_notes", arguments: { tag: "phone" } }),
	);
	expect(error).toBeDefined();
});

it("tells an open listener when a note is created and when it is deleted", async () => {
	// The test runtime won't let one request write to another's open stream, so
	// all three calls go straight to the Worker's code, inside this one test.
	const direct = (request: Request) =>
		worker.fetch(request as Parameters<typeof worker.fetch>[0], env, createExecutionContext());
	const callDirect = async (name: string, args: Record<string, unknown>) =>
		(await reply(await post("tools/call", { name, arguments: args }, direct))).result;

	const response = await post(
		"subscriptions/listen",
		{ notifications: { resourcesListChanged: true } },
		direct,
	);
	const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
	const next = async () => (await reader.read()).value ?? "";

	expect(await next()).toContain("acknowledged");
	const created = await callDirect("create_note", { title: "Hina", text: "Called" });
	expect(await next()).toContain("notifications/resources/list_changed");
	await callDirect("delete_note", { id: created.structuredContent.id });
	expect(await next()).toContain("notifications/resources/list_changed");
	await reader.cancel();
});
