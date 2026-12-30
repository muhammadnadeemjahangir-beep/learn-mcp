// Two checks that try to reach another company's data. Each returns the problems it
// found, so a test can also plant a bug and see which check notices it.
import type { Client } from "pg";
import { SECRET } from "./fixtures.ts";

const COMPANY_TABLES = `SELECT format('%I.%I', n.nspname, t.relname) AS name, t.relrowsecurity AND t.relforcerowsecurity AS forced
FROM pg_class AS t
JOIN pg_namespace AS n ON n.oid = t.relnamespace
JOIN pg_attribute AS a ON a.attrelid = t.oid AND a.attname = 'org_id' AND NOT a.attisdropped
WHERE t.relkind IN ('r', 'p') AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema'
ORDER BY name`;

/** Acts as `company` on every table that has a company, and tries to read and write rows of `other`. */
export async function tableProblems(client: Client, company: string, other: string): Promise<string[]> {
	const problems: string[] = [];
	const { rows: tables } = await client.query<{ name: string; forced: boolean }>(COMPANY_TABLES);
	if (tables.length < 6) problems.push(`only ${tables.length} tables found`);
	// Runs one statement as a company and undoes it. A refusal comes back as text.
	const attempt = async (as: string | null, sql: string, values: unknown[] = []) => {
		await client.query("BEGIN");
		try {
			if (as) await client.query("SELECT set_config('app.tenant_id', $1, true)", [as]);
			return await client.query(sql, values);
		} catch (error) {
			return (error as Error).message;
		} finally {
			await client.query("ROLLBACK");
		}
	};
	const refused = /row-level security|permission denied/;
	for (const { name, forced } of tables) {
		if (!forced) problems.push(`${name}: row-level security isn't forced`);
		const own = await attempt(company, `SELECT org_id FROM ${name}`);
		if (typeof own === "string") problems.push(`${name}: can't read its own rows: ${own}`);
		else {
			if (!own.rows.some((r) => r.org_id === company)) problems.push(`${name}: doesn't see its own rows`);
			if (own.rows.some((r) => r.org_id !== company)) problems.push(`${name}: reads another company's rows`);
		}
		const nobody = await attempt(null, `SELECT 1 FROM ${name} LIMIT 1`);
		if (typeof nobody === "string" || nobody.rowCount) problems.push(`${name}: shows rows when no company is set`);
		for (const sql of [`UPDATE ${name} SET org_id = org_id WHERE org_id = $1`, `DELETE FROM ${name} WHERE org_id = $1`]) {
			const changed = await attempt(company, sql, [other]);
			if (typeof changed === "string" ? !refused.test(changed) : changed.rowCount) {
				problems.push(`${name}: ${sql.slice(0, 6)} reaches another company's rows`);
			}
		}
		// Takes one of its own rows and tries to save it for the other company. Only
		// row-level security may be the reason that it fails, not a key or a rule.
		const row = await attempt(company, `SELECT to_jsonb(t) AS row FROM ${name} AS t WHERE org_id = $1 LIMIT 1`, [company]);
		if (typeof row !== "string" && row.rows[0]) {
			const written = await attempt(
				company,
				`INSERT INTO ${name} SELECT * FROM jsonb_populate_record(NULL::${name}, $1)`,
				[{ ...row.rows[0].row, org_id: other }],
			);
			if (typeof written !== "string" || !refused.test(written)) {
				problems.push(`${name}: INSERT for another company isn't refused by row-level security`);
			}
		}
	}
	return problems;
}

/** One tool call: its name, and a way to run it with a given database login. */
export type ToolCall = { name: string; run: (connectionString: string) => Promise<{ text: string; failed: boolean }> };

/** THE DATA MATRIX: every tool as one company, with the server's own login. */
export async function toolProblems(calls: ToolCall[], serverLogin: string): Promise<string[]> {
	const problems: string[] = [];
	for (const { name, run } of calls) {
		const { text, failed } = await run(serverLogin);
		if (failed) problems.push(`${name}: doesn't get its own company's data`);
		if (SECRET.test(text)) problems.push(`${name}: shows another company's data`);
	}
	return problems;
}

/**
 * THE QUERY CHECK: the same calls with a login that skips row-level security. Only the
 * queries' own filters are left, so a query that forgot one gives a different answer.
 */
export async function queryProblems(calls: ToolCall[], serverLogin: string, bypassLogin: string): Promise<string[]> {
	const problems: string[] = [];
	for (const { name, run } of calls) {
		const [normal, bypass] = [await run(serverLogin), await run(bypassLogin)];
		// A lost connection must not look like a missing filter: a failed call proves nothing.
		const failed = [normal, bypass].find((answer) => answer.failed);
		if (failed) problems.push(`${name}: the call failed: ${failed.text}`);
		else if (normal.text !== bypass.text) problems.push(`${name}: a query has no filter for the company`);
	}
	return problems;
}
