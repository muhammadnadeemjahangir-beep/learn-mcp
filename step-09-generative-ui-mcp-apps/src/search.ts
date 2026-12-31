// Search by meaning. $1 is always the company from the verified token, as in every other
// query, and row-level security hides other companies' rows even without it.
import type { Query } from "./db.ts";

/** Postgres reads a vector as text: [0.1,0.2,...]. */
export const toVector = (numbers: number[]) => `[${numbers.join(",")}]`;

export type Passage = { document: string; line: number; text: string; similarity: number };
export type FoundProduct = { product: string; category: string; description: string; price: number; similarity: number };

// <=> is the cosine distance: 0 for the same direction. So 1 minus it is the similarity.
export const NEAREST_PASSAGES = `SELECT d.name AS document, p.line, p.content AS text, 1 - (p.embedding <=> $2::vector) AS similarity
FROM policy_passages AS p
JOIN policy_documents AS d ON d.org_id = p.org_id AND d.document_id = p.document_id
WHERE p.org_id = $1
ORDER BY p.embedding <=> $2::vector
LIMIT 3`;

const NEAREST_PRODUCTS = `SELECT p.name AS product, c.name AS category, p.description, p.price::float8 AS price, 1 - (p.description_embedding <=> $2::vector) AS similarity
FROM products AS p
JOIN categories AS c ON c.org_id = p.org_id AND c.category_id = p.category_id
WHERE p.org_id = $1 AND p.description_embedding IS NOT NULL
ORDER BY p.description_embedding <=> $2::vector
LIMIT $3`;

const rounded = <T extends { similarity: number }>(rows: T[]) =>
	rows.map((row) => ({ ...row, similarity: Math.round(row.similarity * 1000) / 1000 }));

/**
 * For this transaction: if the vector index is used and its nearest rows belong to other
 * companies, keep walking until there are enough of this company's own. Otherwise a small
 * company in a large shared table could get no answer.
 */
export const WALK_ON = "SELECT set_config('hnsw.iterative_scan', 'strict_order', true)";

/** The nearest three, however far away they are. The question set measures these too. */
export async function nearestPassages(query: Query, orgId: string, question: number[]) {
	await query(WALK_ON, []);
	return rounded(await query<Passage>(NEAREST_PASSAGES, [orgId, toVector(question)]));
}

/** Only passages close enough to be an answer. An empty list means: abstain. */
export const searchPolicies = async (query: Query, orgId: string, question: number[], threshold: number) =>
	(await nearestPassages(query, orgId, question)).filter((p) => p.similarity >= threshold);

export const searchProducts = async (query: Query, orgId: string, need: number[], threshold: number, limit: number) =>
	rounded(await query<FoundProduct>(NEAREST_PRODUCTS, [orgId, toVector(need), limit])).filter((p) => p.similarity >= threshold);
