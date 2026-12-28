// Runs the numbered SQL files in db/migrations/ in order, each one once.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Client } from "pg";

const FOLDER = join(import.meta.dirname, "migrations");

/** Returns the names of the files that ran. `upTo` stops after that number. */
export async function migrate(client: Client, upTo = Number.POSITIVE_INFINITY): Promise<string[]> {
	await client.query(
		"CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
	);
	const files = readdirSync(FOLDER)
		.filter((name) => /^\d{4}_\w+\.sql$/.test(name))
		.sort();
	const ran: string[] = [];
	for (const name of files) {
		if (Number(name.slice(0, 4)) > upTo) break;
		// Git may change line endings on Windows. That is not a change to the SQL.
		const sql = readFileSync(join(FOLDER, name), "utf8").replaceAll("\r\n", "\n");
		const checksum = createHash("sha256").update(sql).digest("hex");
		// The file and its record are saved together, or neither is.
		await client.query("BEGIN");
		try {
			// If two people run this at once, the second waits here for the first.
			await client.query("LOCK TABLE schema_migrations IN EXCLUSIVE MODE");
			const { rows } = await client.query("SELECT checksum FROM schema_migrations WHERE name = $1", [
				name,
			]);
			if (rows.length === 0) {
				await client.query(sql);
				await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [
					name,
					checksum,
				]);
				ran.push(name);
			} else if (rows[0].checksum !== checksum) {
				throw new Error(`${name} was changed after it ran. Undo the change and add a new file instead.`);
			}
			await client.query("COMMIT");
		} catch (error) {
			await client.query("ROLLBACK");
			throw error;
		}
	}
	return ran;
}
