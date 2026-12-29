// Copies the demo company's sales into another company, so its people have data to ask about.
import type { ClientBase } from "pg";

export const DEMO_COMPANY = "demo_company";

// Parents first: a foreign key needs the row it points to.
const TABLES = ["staging.flat_sales", "customers", "categories", "products", "orders", "order_items"];

/** Says which company this transaction is for. Row-level security shows and accepts only its rows. */
export const setCompany = (client: ClientBase, orgId: string) =>
	client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);

/** Returns the number of orders copied, or null if the company already has data. */
export async function copyDemoSales(client: ClientBase, orgId: string): Promise<number | null> {
	await client.query("BEGIN");
	try {
		await setCompany(client, orgId);
		const { rows } = await client.query(
			"SELECT EXISTS (SELECT 1 FROM customers WHERE org_id = $1) OR EXISTS (SELECT 1 FROM staging.flat_sales WHERE org_id = $1) AS used",
			[orgId],
		);
		if (rows[0].used) {
			await client.query("ROLLBACK");
			return null;
		}
		// No transaction can see two companies at once. So each table is read as the demo
		// company and then saved as the new one. The rows stay text on the way, so no
		// price is ever rounded. The numbers stay the same, because every key also has
		// the company in it.
		for (const table of TABLES) {
			await setCompany(client, DEMO_COMPANY);
			const copy = await client.query(
				`SELECT json_agg(to_jsonb(t) || jsonb_build_object('org_id', $1::text))::text AS rows FROM ${table} AS t WHERE org_id = $2`,
				[orgId, DEMO_COMPANY],
			);
			await setCompany(client, orgId);
			await client.query(`INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table}, $1::json)`, [
				copy.rows[0].rows,
			]);
		}
		const count = await client.query("SELECT count(*)::int AS orders FROM orders WHERE org_id = $1", [
			orgId,
		]);
		await client.query("COMMIT");
		return count.rows[0].orders;
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}
