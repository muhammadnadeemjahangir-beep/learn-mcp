// Copies the demo company's sales into another company, so its people have data to ask about.
import type { ClientBase } from "pg";

export const DEMO_COMPANY = "demo_company";

// Parents first: a foreign key needs the row it points to.
const TABLES = ["staging.flat_sales", "customers", "categories", "products", "orders", "order_items"];

// The demo company's prices are in rupees, and its financial year starts in July.
const DEMO_SETTINGS = "INSERT INTO company_settings VALUES ($1, 'PKR', 7, 100000) ON CONFLICT DO NOTHING";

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
		await client.query(DEMO_SETTINGS, [orgId]);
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

/**
 * Makes a copy of the demo sales look like another company's, so a person can see at once
 * whose data an answer shows: order numbers LR-..., customers marked "(LR)", and only the
 * orders from April on. The spreadsheet copy changes in the same way.
 */
export async function markAsRetailer(client: ClientBase, orgId: string): Promise<number> {
	await client.query("BEGIN");
	try {
		await setCompany(client, orgId);
		const run = (sql: string) => client.query(sql, [orgId]);
		await run("DELETE FROM order_items WHERE org_id = $1 AND order_id IN (SELECT order_id FROM orders WHERE org_id = $1 AND order_date < '2026-04-01')");
		await run("DELETE FROM orders WHERE org_id = $1 AND order_date < '2026-04-01'");
		await run("DELETE FROM staging.flat_sales WHERE org_id = $1 AND order_date < '2026-04-01'");
		await run("UPDATE orders SET order_no = replace(order_no, 'SO-', 'LR-') WHERE org_id = $1");
		await run("UPDATE staging.flat_sales SET order_no = replace(order_no, 'SO-', 'LR-'), customer_name = customer_name || ' (LR)' WHERE org_id = $1");
		await run("UPDATE customers SET name = name || ' (LR)' WHERE org_id = $1");
		const { rows } = await run("SELECT count(*)::int AS orders FROM orders WHERE org_id = $1");
		await client.query("COMMIT");
		return rows[0].orders;
	} catch (error) {
		await client.query("ROLLBACK");
		throw error;
	}
}
