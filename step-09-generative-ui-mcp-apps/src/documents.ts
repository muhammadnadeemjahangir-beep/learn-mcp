// Splits a policy document into passages, one for each rule, and saves it.
import type { Query } from "./db.ts";
import { toVector } from "./search.ts";

export const MAX_CHARACTERS = 20_000;
export const MAX_RULES = 100;
export const MAX_RULE_CHARACTERS = 1_000;

export type Rule = { line: number; text: string };

const NUMBERED = /^\s*(?:\d+[.)]|[-*•])\s+/;

/**
 * One passage for each rule, with the line it starts on, so an answer can point at one
 * rule and not at a whole page. In a document with numbered or bulleted rules, a line
 * without a number belongs to the rule above it. Without any, each line is a rule.
 */
export function splitRules(document: string): Rule[] {
	const lines = document.split(/\r?\n/);
	const hasNumbers = lines.some((line) => NUMBERED.test(line));
	const rules: Rule[] = [];
	let open = false;
	lines.forEach((line, index) => {
		const text = line.replace(NUMBERED, "").trim();
		// A blank line or a heading ends the rule above it.
		if (!text || line.startsWith("#")) open = false;
		else if (!hasNumbers || NUMBERED.test(line)) {
			rules.push({ line: index + 1, text });
			open = true;
		} else if (open) rules.at(-1)!.text += ` ${text}`;
	});
	return rules;
}

/** Says what is wrong with a document in words the model can act on, or returns its rules. */
export function readDocument(text: string): { rules: Rule[] } | { problem: string } {
	if (text.length > MAX_CHARACTERS) {
		return { problem: `The document is too large: ${text.length} characters, and the most is ${MAX_CHARACTERS}. Ask the user to split it into smaller documents with their own names.` };
	}
	const rules = splitRules(text);
	if (!rules.length) return { problem: "No rules were found. Write one rule on each line, numbered 1., 2., 3." };
	if (rules.length > MAX_RULES) {
		return { problem: `The document is too large: ${rules.length} rules, and the most is ${MAX_RULES}. Ask the user to split it into smaller documents with their own names.` };
	}
	const long = rules.find((rule) => rule.text.length > MAX_RULE_CHARACTERS);
	if (long) {
		return { problem: `The rule on line ${long.line} is too long: ${long.text.length} characters, and the most is ${MAX_RULE_CHARACTERS}. Ask the user to split it into shorter rules.` };
	}
	return { rules };
}

/**
 * Saves the document and replaces an older one with the same name. Run it in one
 * transaction: then a search sees the old rules or the new ones, never a mix or nothing.
 */
export async function saveDocument(query: Query, orgId: string, name: string, rules: Rule[], embeddings: number[][]) {
	if (rules.length !== embeddings.length) throw new Error("Each rule needs one embedding");
	// This also locks the document's row, so a second admin replacing it waits.
	const [document] = await query<{ id: string }>(
		`INSERT INTO policy_documents (org_id, name) VALUES ($1, $2)
ON CONFLICT (org_id, name) DO UPDATE SET updated_at = now()
RETURNING document_id::text AS id`,
		[orgId, name],
	);
	const removed = await query("DELETE FROM policy_passages WHERE org_id = $1 AND document_id = $2 RETURNING line", [orgId, document!.id]);
	await query(
		`INSERT INTO policy_passages (org_id, document_id, line, content, embedding)
SELECT $1, $2, r.line, r.content, r.embedding::vector
FROM unnest($3::int[], $4::text[], $5::text[]) AS r (line, content, embedding)`,
		[orgId, document!.id, rules.map((r) => r.line), rules.map((r) => r.text), embeddings.map(toVector)],
	);
	return { replaced: removed.length > 0 };
}
