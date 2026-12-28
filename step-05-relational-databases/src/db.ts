import { Client, type QueryResultRow } from "pg";

/** Runs one fixed SQL statement. Values travel apart from the SQL, as $1, $2 and so on. */
export type Query = <Row extends QueryResultRow>(sql: string, values: unknown[]) => Promise<Row[]>;

// Opens a connection for one tool call and always closes it. On Workers, a
// connection belongs to the request that opened it, so it can't be shared.
// (Step 6 adds Hyperdrive, which keeps connections ready and makes this faster.)
export async function readDatabase<T>(
	connectionString: string,
	work: (query: Query) => Promise<T>,
): Promise<T> {
	// Neon may be asleep and need a moment to wake, so allow for that.
	const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
	// Without a listener, a dropped connection would crash the whole request.
	client.on("error", (error) => console.error("Database connection lost:", error.message));
	try {
		await client.connect();
		// Postgres itself now refuses any write, whatever the SQL says.
		await client.query("BEGIN READ ONLY");
		await client.query("SET LOCAL statement_timeout = '10s'");
		const result = await work(async (sql, values) => (await client.query(sql, values)).rows as never);
		await client.query("COMMIT");
		return result;
	} finally {
		// Closing also ends a transaction that failed halfway.
		await client.end().catch(() => {});
	}
}
