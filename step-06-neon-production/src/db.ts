import { Client, type QueryResultRow } from "pg";

/** Runs one fixed SQL statement. Values travel apart from the SQL, as $1, $2 and so on. */
export type Query = <Row extends QueryResultRow>(sql: string, values: unknown[]) => Promise<Row[]>;

/** Where the database is, and the company this call is for. The company comes only from the verified token. */
export type TenantContext = { connectionString: string; orgId: string };

/** The one failure where nobody knows if the changes were saved. After any other, nothing was. */
export class CommitError extends Error {}

/**
 * What may go to the log about a database error: its code and the rule it broke. The
 * message and the details can quote a row, and a log isn't the place for one.
 */
export function safeError(error: unknown): string {
	const { name, code, constraint } = error as { name?: string; code?: string; constraint?: string };
	return [name, code, constraint].filter(Boolean).join(" ");
}

// The only way to the sales database. It opens a transaction, tells Postgres which
// company it is for, runs the tool's queries and commits. Row-level security then
// hides every other company's rows, even from a query that forgot its filter.
//
// set_config(..., true) lasts for this transaction only. Hyperdrive lends the same
// connection to the next request, and the company must not still be set then.
//
// On Workers, a connection belongs to the request that opened it, so each call opens
// its own. Hyperdrive makes that cheap: it is close by, and it keeps the slow
// connections to Neon open.
export async function forTenant<T>(
	{ connectionString, orgId }: TenantContext,
	work: (query: Query) => Promise<T>,
	access: "READ ONLY" | "READ WRITE" = "READ ONLY",
): Promise<T> {
	// Postgres would show no rows anyway. An error is easier to notice.
	if (!orgId) throw new Error("No company for this call");
	// Neon may be asleep and need a moment to wake, so allow for that.
	const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
	// Without a listener, a dropped connection would crash the whole request.
	client.on("error", (error) => console.error("Database connection lost:", safeError(error)));
	try {
		await client.connect();
		// With READ ONLY, Postgres itself refuses any write, whatever the SQL says.
		await client.query(`BEGIN ${access}`);
		let result: T;
		try {
			await client.query(
				"SELECT set_config('app.tenant_id', $1, true), set_config('statement_timeout', '10s', true)",
				[orgId],
			);
			result = await work(async (sql, values) => (await client.query(sql, values)).rows as never);
		} catch (error) {
			// Undoes everything since BEGIN. If the connection is gone, Postgres does it alone.
			await client.query("ROLLBACK").catch(() => {});
			throw error;
		}
		try {
			await client.query("COMMIT");
		} catch (error) {
			throw new CommitError("The answer to COMMIT never came", { cause: error });
		}
		return result;
	} finally {
		await client.end().catch(() => {});
	}
}
