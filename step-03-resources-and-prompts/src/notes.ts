import { z } from "zod";

export const TAGS = ["call", "visit", "order", "complaint", "other"] as const;

export const noteSummarySchema = z.object({
	id: z.string(),
	title: z.string(),
	tag: z.enum(TAGS),
	createdAt: z.string().describe("ISO 8601 date and time, in UTC"),
});
export const noteSchema = noteSummarySchema.extend({ text: z.string() });

export type NoteSummary = z.infer<typeof noteSummarySchema>;
export type Note = z.infer<typeof noteSchema>;

// The shape newId makes. Tools and resources both check IDs against it.
export const NOTE_ID = /^note_[0-9a-z]{15}$/;

const PREFIX = "note:";

// KV lists keys in alphabetical order. Counting down from a far-off time makes
// newer notes sort first, and the random part keeps two notes made in the same
// millisecond apart.
function newId(now: number): string {
	const countdown = (9_999_999_999_999 - now).toString(36).padStart(9, "0");
	const random = crypto.randomUUID().slice(0, 6);
	return `note_${countdown}${random}`;
}

export async function createNote(
	kv: KVNamespace,
	input: Pick<Note, "title" | "text" | "tag">,
): Promise<Note> {
	const now = new Date();
	const summary: NoteSummary = {
		id: newId(now.getTime()),
		title: input.title,
		tag: input.tag,
		createdAt: now.toISOString(),
	};
	const note: Note = { ...summary, text: input.text };
	// The summary is also saved as metadata, so listing needs no read per note.
	await kv.put(PREFIX + note.id, JSON.stringify(note), { metadata: summary });
	return note;
}

export async function getNote(kv: KVNamespace, id: string): Promise<Note | null> {
	return kv.get<Note>(PREFIX + id, "json");
}

export async function listNotes(kv: KVNamespace, limit: number, cursor?: string) {
	const page = await kv.list<NoteSummary>({ prefix: PREFIX, limit, cursor });
	return {
		notes: page.keys.flatMap((key) => (key.metadata ? [key.metadata] : [])),
		nextCursor: page.list_complete ? undefined : page.cursor,
	};
}

export async function deleteNote(kv: KVNamespace, id: string): Promise<Note | null> {
	// KV reports success even for a missing key, so look first.
	const note = await getNote(kv, id);
	if (note) await kv.delete(PREFIX + id);
	return note;
}
