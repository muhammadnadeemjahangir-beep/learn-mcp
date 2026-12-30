// The database commands behind "npm run db:...". The connection string comes from
// a git-ignored file, and only the host name is ever printed.
import { Client } from "pg";
import { findAnomalies } from "../db/anomalies.ts";
import { migrate } from "../db/migrate.ts";
import { copyDemoSales, DEMO_COMPANY, markAsRetailer } from "../db/seed.ts";

const [command, argument] = process.argv.slice(2);
const url = URL.parse(process.env.DATABASE_URL ?? "");
if (!url?.protocol.startsWith("postgres")) {
	console.error("DATABASE_URL is empty or isn't a Neon connection string. Paste it into the file first.");
	process.exit(1);
}
console.log(`Database: ${url.hostname}`);

const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 15_000 });
client.on("error", (error) => console.error("The connection was lost:", error.message));
try {
	await client.connect();
	// Two branches of one project look alike, so check which one this really is.
	const { rows } = await client.query("SELECT current_setting('neon.branch_id', true) AS branch");
	const expected = process.env.NEON_BRANCH_ID;
	console.log(`Neon branch: ${rows[0].branch ?? "none, this isn't Neon"}`);
	if (expected && rows[0].branch !== expected) {
		throw new Error(`This is the wrong branch. Expected ${expected}. Nothing was changed.`);
	}
	if (command === "migrate") {
		if (argument !== undefined && !/^\d+$/.test(argument)) throw new Error("Give a number, such as 1");
		const ran = await migrate(client, argument === undefined ? undefined : Number(argument));
		console.log(ran.length ? `Ran:\n${ran.join("\n")}` : "Nothing to run: this database is up to date.");
	} else if (command === "seed" || command === "seed-retailer") {
		if (!argument || argument === DEMO_COMPANY) throw new Error("Give your company's ID");
		const orders = await copyDemoSales(client, argument);
		// Only right after a copy, so real or already marked rows are never touched.
		if (orders !== null && command === "seed-retailer") {
			console.log(`Kept ${await markAsRetailer(client, argument)} of them, marked LR.`);
		}
		console.log(orders === null ? "This company already has data. Nothing changed." : `Copied ${orders} orders.`);
	} else if (command === "anomalies") {
		const found = await findAnomalies(client);
		console.log(`\nUPDATE ANOMALY: one customer, two cities\n${found.update.sql}`);
		console.table(found.update.rows);
		console.log(`\nINSERT ANOMALY: a product nobody has bought yet can't be saved\n${found.insert.sql}`);
		console.log(`Result: ${found.insert.result}`);
		console.log(`\nDELETE ANOMALY: cancelling one order loses a product\n${found.delete.sql}`);
		console.log(
			`Deleted order ${found.delete.orderNo}. Rows left that mention ${found.delete.product}: ${found.delete.rowsLeft}`,
		);
		console.log("\nEverything was rolled back, so the table is unchanged.");
	} else {
		throw new Error("Use migrate, seed, seed-retailer or anomalies");
	}
} catch (error) {
	console.error("Failed:", (error as Error).message);
	process.exitCode = 1;
} finally {
	await client.end();
}
