import { type McpServer, ResourceNotFoundError, ResourceTemplate } from "@modelcontextprotocol/server";
import { getNote, listNotes, NOTE_ID, type NoteStore } from "./notes.ts";

// The SDK's resources/list sends one page, so it offers the newest notes only.
// Every older note can still be read: the template covers any note's ID.
const LISTED_NOTES = 50;

export function registerNoteResources(server: McpServer, store: NoteStore) {
	server.registerResource(
		"note",
		new ResourceTemplate("note://{id}", {
			list: async () => {
				const { notes } = await listNotes(store, LISTED_NOTES);
				return {
					resources: notes.map((note) => ({
						uri: `note://${note.id}`,
						name: note.id,
						title: note.title,
						description: `Account note [${note.tag}], saved ${note.createdAt.slice(0, 10)}`,
					})),
				};
			},
		}),
		{
			title: "Account note",
			description: "The full text of one saved account note, to attach to a chat",
			mimeType: "text/plain",
		},
		async (uri, { id }) => {
			// Reading changes nothing. A malformed ID gets the same answer as a missing note.
			const note = typeof id === "string" && NOTE_ID.test(id) ? await getNote(store, id) : null;
			if (!note) throw new ResourceNotFoundError(uri.href);
			return { contents: [{ uri: uri.href, mimeType: "text/plain", text: note.text }] };
		},
	);
}
