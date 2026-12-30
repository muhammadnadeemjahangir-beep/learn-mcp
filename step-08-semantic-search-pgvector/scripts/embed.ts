// Loads one company's policies and product embeddings into Neon with the real model.
//   npm run embed:dev -- <company ID> distributor
// It is safe to run again: each document replaces its older version.
import { Client } from "pg";
import { loadCompany } from "./load.ts";
import { modelOverHttps } from "./workers-ai.ts";

const [orgId, policySet] = process.argv.slice(2);
const url = URL.parse(process.env.DATABASE_URL ?? "");
try {
	if (!url?.protocol.startsWith("postgres")) throw new Error("DATABASE_URL is empty. Paste it into the file first.");
	if (!orgId || !policySet) throw new Error("Give the company's ID and its policy set, such as: distributor");
	const embedder = modelOverHttps();
	console.log(`Database: ${url.hostname}`);
	const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 15_000 });
	client.on("error", (error) => console.error("The connection was lost:", error.message));
	await client.connect();
	try {
		const { rows } = await client.query("SELECT current_setting('neon.branch_id', true) AS branch");
		const expected = process.env.NEON_BRANCH_ID;
		if (!expected || rows[0].branch !== expected) {
			throw new Error(`This is the wrong branch: ${rows[0].branch}. Expected ${expected}. Nothing was changed.`);
		}
		const { documents, passages, products } = await loadCompany(client, orgId, policySet, embedder);
		console.log(`DONE: ${documents} documents with ${passages} passages, and ${products} products.`);
	} finally {
		await client.end();
	}
} catch (error) {
	console.error("NOT DONE:", (error as Error).message);
	process.exitCode = 1;
}
