// Embeds a company's documents and product descriptions and saves them. "npm run embed"
// and the retrieval check both use it, so the check measures what really gets loaded.
import { readdirSync, readFileSync } from "node:fs";
import { join, parse } from "node:path";
import type { ClientBase } from "pg";
import { setCompany } from "../db/seed.ts";
import type { Query } from "../src/db.ts";
import { readDocument, saveDocument } from "../src/documents.ts";
import { type Embedder, withName } from "../src/embed.ts";
import { toVector } from "../src/search.ts";

export const POLICY_SETS = readdirSync("policies");

export async function loadCompany(client: ClientBase, orgId: string, policySet: string, { embed }: Embedder) {
	if (!POLICY_SETS.includes(policySet)) throw new Error(`Use one of these policy sets: ${POLICY_SETS.join(", ")}`);
	const folder = join("policies", policySet);
	const documents = [];
	for (const file of readdirSync(folder).sort()) {
		const { name } = parse(file);
		const read = readDocument(readFileSync(join(folder, file), "utf8"));
		if ("problem" in read) throw new Error(`${file}: ${read.problem}`);
		documents.push({ name, rules: read.rules, embeddings: await embed(read.rules.map((r) => withName(name, r.text))) });
	}
	const query: Query = async (sql, values) => (await client.query(sql, values)).rows as never;
	await client.query("BEGIN");
	try {
		await setCompany(client, orgId);
		for (const { name, rules, embeddings } of documents) await saveDocument(query, orgId, name, rules, embeddings);
		const products = await query<{ id: string; name: string; description: string }>(
			"SELECT product_id::text AS id, name, description FROM products WHERE org_id = $1 AND description IS NOT NULL ORDER BY product_id",
			[orgId],
		);
		const embeddings = products.length ? await embed(products.map((p) => withName(p.name, p.description))) : [];
		await query(
			`UPDATE products AS p SET description_embedding = e.embedding::vector
FROM unnest($2::bigint[], $3::text[]) AS e (product_id, embedding)
WHERE p.org_id = $1 AND p.product_id = e.product_id`,
			[orgId, products.map((p) => p.id), embeddings.map(toVector)],
		);
		await client.query("COMMIT");
		return { documents: documents.length, passages: documents.reduce((n, d) => n + d.rules.length, 0), products: products.length };
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}
