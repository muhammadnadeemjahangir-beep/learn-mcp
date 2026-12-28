// Copies the demo company's sales into another company, so its people have data to ask about.
import type { ClientBase } from "pg";

export const DEMO_COMPANY = "demo_company";

// Parents first: a foreign key needs the row it points to. The numbers stay the
// same, because every key also has the company in it.
const COPIES = [
	"INSERT INTO staging.flat_sales (org_id, row_no, order_no, order_date, customer_name, customer_email, customer_city, product_name, category, unit_price, quantity) SELECT $1, row_no, order_no, order_date, customer_name, customer_email, customer_city, product_name, category, unit_price, quantity FROM staging.flat_sales WHERE org_id = $2",
	"INSERT INTO customers (org_id, customer_id, name, email, city) SELECT $1, customer_id, name, email, city FROM customers WHERE org_id = $2",
	"INSERT INTO categories (org_id, category_id, name) SELECT $1, category_id, name FROM categories WHERE org_id = $2",
	"INSERT INTO products (org_id, product_id, category_id, name, price) SELECT $1, product_id, category_id, name, price FROM products WHERE org_id = $2",
	"INSERT INTO orders (org_id, order_id, order_no, customer_id, order_date) SELECT $1, order_id, order_no, customer_id, order_date FROM orders WHERE org_id = $2",
	"INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) SELECT $1, order_id, product_id, quantity, unit_price FROM order_items WHERE org_id = $2",
];

/** Returns the number of orders copied, or null if the company already has data. */
export async function copyDemoSales(client: ClientBase, orgId: string): Promise<number | null> {
	await client.query("BEGIN");
	try {
		const { rows } = await client.query(
			"SELECT EXISTS (SELECT 1 FROM customers WHERE org_id = $1) OR EXISTS (SELECT 1 FROM staging.flat_sales WHERE org_id = $1) AS used",
			[orgId],
		);
		if (rows[0].used) {
			await client.query("ROLLBACK");
			return null;
		}
		for (const sql of COPIES) await client.query(sql, [orgId, DEMO_COMPANY]);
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
