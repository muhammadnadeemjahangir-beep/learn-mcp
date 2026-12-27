import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
	createNote,
	deleteNote,
	getNote,
	listNotes,
	NOTE_ID,
	type NoteStore,
	noteSchema,
	noteSummarySchema,
	TAGS,
} from "./notes.ts";
import { registerPrompts } from "./prompts.ts";
import { registerNoteResources } from "./resources.ts";
import { type Caller, listMembers } from "./tenant.ts";

const noteId = z
	.string()
	.regex(NOTE_ID, "Not a note ID. Use an ID exactly as list_notes returns it.")
	.describe("The note's ID, exactly as list_notes or create_note returned it");

// isError tells the model the call failed, and the text tells it what to do next.
function toolError(text: string) {
	return { isError: true, content: [{ type: "text" as const, text }] };
}

// The same words for a note that never existed and one that belongs to someone else,
// so the answer never hints that another company's note exists.
function noteNotFound() {
	return toolError("Record not found");
}

// The handler calls this for every request, so no two requests share a server.
// onNotesChanged runs after a note is created or deleted.
export function createServer(
	caller: Caller,
	store: NoteStore,
	authDb: D1Database,
	onNotesChanged: () => void,
): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-04", version: "1.0.0" });

	server.registerTool(
		"list_notes",
		{
			title: "List notes",
			description:
				"List the signed-in user's own saved account notes, newest first: each note's ID, title, tag and date, without its full text. Use it to show, browse or find notes, or to get the ID of a note the user describes in words. For the full text of one note, use get_note.",
			inputSchema: z.object({
				limit: z
					.number()
					.int()
					.min(1)
					.max(50)
					.default(20)
					.describe("How many notes to return, from 1 to 50"),
				cursor: z
					.string()
					.max(1000)
					.optional()
					.describe("nextCursor from the previous page. Leave it out for the first page"),
			}),
			outputSchema: z.object({
				notes: z.array(noteSummarySchema),
				nextCursor: z.string().optional().describe("Present only when there are more notes"),
			}),
			annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
		},
		async ({ limit, cursor }) => {
			let page: Awaited<ReturnType<typeof listNotes>>;
			try {
				page = await listNotes(store, limit, cursor);
			} catch (error) {
				console.error("list_notes failed", error);
				return toolError(
					cursor
						? "Could not read that page. Call list_notes again without a cursor to start from the first page."
						: "The notes could not be read just now. Try again in a moment.",
				);
			}
			// Some clients show the model only this text, so it needs the date too.
			const lines = page.notes.map(
				(n) => `- ${n.title} [${n.tag}], saved ${n.createdAt} (${n.id})`,
			);
			// A stale cursor can give an empty page, so don't claim there are no notes at all.
			const empty = cursor
				? "No notes on this page. Leave out the cursor to start from the first page."
				: "No notes found.";
			const heading = lines.length === 0 ? empty : `${lines.length} note(s):`;
			const more = page.nextCursor ? ["More notes are available: pass nextCursor as cursor."] : [];
			return {
				content: [{ type: "text", text: [heading, ...lines, ...more].join("\n") }],
				structuredContent: page,
			};
		},
	);

	server.registerTool(
		"get_note",
		{
			title: "Get note",
			description:
				"Read one saved note in full, by its ID. Use it when the user wants to open a note or asks what it says. If you only know the title or the customer, list_notes gives the ID.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: noteSchema,
			annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
		},
		async ({ id }) => {
			const note = await getNote(store, id);
			if (!note) return noteNotFound();
			return {
				content: [
					{
						type: "text",
						text: `${note.title} [${note.tag}], saved ${note.createdAt}\n\n${note.text}`,
					},
				],
				structuredContent: note,
			};
		},
	);

	server.registerTool(
		"create_note",
		{
			title: "Create note",
			description:
				"Create and save a new account note. Use it when the user asks to note, save, write down, log or remember something about a customer, such as a call, a visit or an order. It always adds a new note and never changes an existing one.",
			inputSchema: z.object({
				title: z
					.string()
					.trim()
					.min(1, "The title is empty. Give a short title.")
					.max(80, "The title is too long. Keep it to 80 characters and put the detail in text.")
					.describe("Short title naming the person or company, for example Ali, Karachi Foods: price list"),
				text: z
					.string()
					.trim()
					.min(1, "The note is empty. Put what happened in text.")
					.max(2000, "The note is too long. Keep it to 2000 characters, or split it into two notes.")
					.describe("The note itself: what happened and what comes next"),
				tag: z
					.enum(TAGS)
					.default("other")
					.describe("What the note is about. Use other when none of the rest fits"),
			}),
			outputSchema: noteSchema,
			annotations: {
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: false,
			},
		},
		async (input) => {
			const note = await createNote(store, input);
			onNotesChanged();
			return {
				content: [{ type: "text", text: `Saved "${note.title}" as ${note.id}.` }],
				structuredContent: note,
			};
		},
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete note",
			description:
				"Delete one saved note permanently, by its ID. It cannot be undone. Use it only when the user asks to delete or remove a note. If the user describes the note in words, list_notes gives the ID, and more than one note may match.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({ deletedId: z.string(), title: z.string() }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ id }) => {
			const note = await deleteNote(store, id);
			if (!note) return noteNotFound();
			onNotesChanged();
			return {
				content: [{ type: "text", text: `Deleted "${note.title}" (${id}).` }],
				structuredContent: { deletedId: id, title: note.title },
			};
		},
	);

	server.registerTool(
		"list_company_members",
		{
			title: "List company members",
			description:
				"List the people in the user's own company: name, email and role. Only company admins may use it. Use it when an admin asks who is in their company or who has which role. It never shows notes.",
			inputSchema: z.object({}),
			outputSchema: z.object({
				members: z.array(z.object({ name: z.string(), email: z.string(), role: z.string() })),
			}),
			annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
		},
		async () => {
			// Checked here on every call. Hiding the tool would not stop a direct call.
			if (caller.role !== "admin") {
				return toolError(
					"403 Forbidden: only an admin of your company can list its members. Your role is member. Ask a company admin for the list. Trying again won't help.",
				);
			}
			const members = await listMembers(authDb, caller.orgId);
			const lines = members.map((m) => `- ${m.name} <${m.email}>, ${m.role}`);
			return {
				content: [{ type: "text", text: [`${members.length} member(s):`, ...lines].join("\n") }],
				structuredContent: { members },
			};
		},
	);

	registerNoteResources(server, store);
	registerPrompts(server);

	return server;
}
