// Measures the search with a fixed question set, and fails when it gets worse.
//   npm run eval:retrieval        the real model. Needs .env.workers-ai
//   npm run eval:retrieval:test   the test embedder, for CI. No network
//   ... -- --save                 keeps today's numbers as the new baseline
// It starts an empty Postgres and loads both companies into the same tables. Then it
// searches with the server's own login and the server's own code, so nothing is simulated.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { Client } from "pg";
import { copyDemoSales } from "../db/seed.ts";
import { forTenant } from "../src/db.ts";
import { nearestPassages, searchPolicies, searchProducts } from "../src/search.ts";
import { testEmbedder } from "../src/test-embedder.ts";
import startPostgres from "../test/postgres.ts";
import { loadCompany } from "./load.ts";
import { modelOverHttps } from "./workers-ai.ts";

type Expected = "abstain" | { document: string; line: number };
type Question = { company: string; question: string; expect: Expected };
type Score = { found: number; abstained: number };

const BASELINE = "evals/baseline.json";
const args = process.argv.slice(2);
const embedder = args.includes("test") ? testEmbedder : modelOverHttps();
const questions: Question[] = JSON.parse(readFileSync("evals/retrieval.json", "utf8"));

if (!process.env.TEST_DATABASE_URL) {
	const port = await new Promise<number>((resolve) => {
		const server = createServer().listen(0, "127.0.0.1", () => {
			const address = server.address();
			server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
		});
	});
	process.env.TEST_POSTGRES_PORT = String(port);
	process.env.TEST_DATABASE_URL = `postgresql://test@127.0.0.1:${port}/postgres`;
}
process.env.TEST_CONNECTOR_PASSWORD = randomBytes(32).toString("base64url");
const login = new URL(process.env.TEST_DATABASE_URL);
login.username = "sales_connector";
login.password = process.env.TEST_CONNECTOR_PASSWORD;

const stop = await startPostgres();
try {
	const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
	client.on("error", () => {});
	await client.connect();
	const companies = [...new Set(questions.map((q) => q.company))];
	try {
		await copyDemoSales(client, `eval_${companies[0]}`);
		for (const company of companies) await loadCompany(client, `eval_${company}`, company, embedder);
	} finally {
		await client.end();
	}

	const vectors = await embedder.embed(questions.map((q) => q.question));
	const score: Score = { found: 0, abstained: 0 };
	const right: number[] = [];
	const offTopic: number[] = [];
	const table = [];
	for (const [i, { company, question, expect }] of questions.entries()) {
		const sales = { connectionString: login.href, orgId: `eval_${company}` };
		const [nearest, answer] = await forTenant(sales, async (query) => [
			await nearestPassages(query, sales.orgId, vectors[i]!),
			await searchPolicies(query, sales.orgId, vectors[i]!, embedder.policyThreshold),
		]);
		const matches = (p: { document: string; line: number }) => expect !== "abstain" && p.document === expect.document && p.line === expect.line;
		// Counted from the tool's own answer, after the threshold: what the user really gets.
		const good = expect === "abstain" ? answer.length === 0 : answer.some(matches);
		if (good) score[expect === "abstain" ? "abstained" : "found"]++;
		if (expect === "abstain") offTopic.push(nearest[0]?.similarity ?? 0);
		else right.push(nearest.find(matches)?.similarity ?? 0);
		table.push({
			ok: good ? "yes" : "NO",
			company,
			question: question.slice(0, 48),
			expected: expect === "abstain" ? "abstain" : `${expect.document} ${expect.line}`,
			nearest: nearest.map((p) => `${p.document.split(" ")[0]} ${p.line} (${p.similarity})`).join(", "),
		});
	}
	console.table(table);
	const total = { found: right.length, abstained: offTopic.length };
	console.log(`Embedder: ${embedder.name}. Threshold: ${embedder.policyThreshold}`);
	console.log(`Found in the top three: ${score.found} of ${total.found}`);
	console.log(`Abstained correctly:    ${score.abstained} of ${total.abstained}`);
	console.log(`Lowest similarity of a right passage: ${Math.min(...right)}. Highest for an off-topic question: ${Math.max(...offTopic)}.`);

	// Not part of the score. Sizes and codes are what a search by meaning is known to miss, so
	// this compares it with a search by words, to decide if we need both.
	const codes: { question: string; expect: string }[] = JSON.parse(readFileSync("evals/product-codes.json", "utf8"));
	const codeVectors = await embedder.embed(codes.map((c) => c.question));
	const sales = { connectionString: login.href, orgId: `eval_${companies[0]}` };
	const compared = await forTenant(sales, async (query) => {
		const rows = [];
		for (const [i, { question, expect }] of codes.entries()) {
			const [meaning] = await searchProducts(query, sales.orgId, codeVectors[i]!, 0, 1);
			const words = await query<{ name: string }>(
				"SELECT name FROM products WHERE org_id = $1 AND to_tsvector('simple', name) @@ websearch_to_tsquery('simple', $2) ORDER BY name LIMIT 1",
				[sales.orgId, question],
			);
			rows.push({ question, expect, "first by meaning": meaning?.product ?? "nothing", "first by words": words[0]?.name ?? "nothing" });
		}
		return rows;
	});
	console.log("\nProduct codes:");
	console.table(compared);

	const baseline: Record<string, Score> = JSON.parse(readFileSync(BASELINE, "utf8"));
	if (args.includes("--save")) {
		writeFileSync(BASELINE, `${JSON.stringify({ ...baseline, [embedder.name]: score }, null, "\t")}\n`);
		console.log("Saved as the new baseline.");
	} else {
		const before = baseline[embedder.name];
		if (!before) throw new Error(`No baseline for ${embedder.name} yet. Check the numbers, then run again with --save.`);
		if (score.found < before.found || score.abstained < before.abstained) {
			throw new Error(`WORSE than the baseline: ${before.found} found and ${before.abstained} abstained.`);
		}
		console.log("Not worse than the baseline.");
	}
} catch (error) {
	console.error("FAILED:", (error as Error).message);
	process.exitCode = 1;
} finally {
	stop();
}
