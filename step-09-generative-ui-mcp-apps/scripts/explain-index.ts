// Shows with EXPLAIN whether Postgres uses the vector index, for a small company and for
// one with 20,000 passages, in an empty Postgres on this computer. The large company's
// embeddings are random numbers: good enough for a plan and a time, not for an answer.
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { Client } from "pg";
import { forTenant } from "../src/db.ts";
import { NEAREST_PASSAGES, toVector, WALK_ON } from "../src/search.ts";
import { testEmbedder } from "../src/test-embedder.ts";
import startPostgres from "../test/postgres.ts";
import { loadCompany } from "./load.ts";

const PASSAGES = 20_000;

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
const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
client.on("error", () => {});
try {
	await client.connect();
	await loadCompany(client, "small", "distributor", testEmbedder);
	const [question] = await testEmbedder.embed(["Can I give 15% off?"]);
	const explain = async (orgId: string, title: string) => {
		const rows = await forTenant({ connectionString: login.href, orgId }, async (query) => {
			await query(WALK_ON, []);
			return query<{ "QUERY PLAN": string }>(`EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF) ${NEAREST_PASSAGES}`, [orgId, toVector(question!)]);
		});
		console.log(`\n== ${title}`);
		for (const row of rows) console.log(row["QUERY PLAN"].replace(/'\[[^']*'/g, "'[1,024 numbers]'"));
	};
	const size = async () => (await client.query("SELECT pg_size_pretty(pg_table_size('policy_passages')) AS rows, pg_size_pretty(pg_relation_size('policy_passages_by_meaning')) AS index")).rows[0];

	await client.query("ANALYZE policy_passages");
	await explain("small", "15 passages in the table");

	console.log(`\nAdding a company with ${PASSAGES} passages. This takes a minute or two.`);
	await client.query("INSERT INTO policy_documents (org_id, document_id, name) VALUES ('large', 1, 'Large')");
	await client.query(
		`INSERT INTO policy_passages SELECT 'large', 1, n, 'Rule ' || n, (SELECT array_agg(random() - 0.5) FROM generate_series(1, 1024) WHERE n > 0)::vector FROM generate_series(1, $1::int) AS n`,
		[PASSAGES],
	);
	await client.query("ANALYZE policy_passages");
	await explain("large", `the company with ${PASSAGES} passages`);
	await explain("small", "the small company, in the same large table");
	console.log("\nSize on disk for all of them:", await size());
} catch (error) {
	console.error("FAILED:", (error as Error).message);
	process.exitCode = 1;
} finally {
	await client.end().catch(() => {});
	stop();
}
