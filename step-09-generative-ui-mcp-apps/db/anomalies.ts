// The three problems a flat table causes, shown with queries on the demo company.
import type { ClientBase } from "pg";
import { DEMO_COMPANY, setCompany } from "./seed.ts";

const SEVERAL_CITIES = `SELECT customer_email, customer_city, count(*)::int AS rows, min(order_date)::text AS first_order, max(order_date)::text AS last_order
FROM staging.flat_sales
WHERE org_id = $1 AND customer_email IN (
	SELECT customer_email FROM staging.flat_sales WHERE org_id = $1
	GROUP BY customer_email HAVING count(DISTINCT customer_city) > 1)
GROUP BY customer_email, customer_city ORDER BY first_order`;

const NEW_PRODUCT = `INSERT INTO staging.flat_sales (org_id, row_no, product_name, category, unit_price)
VALUES ($1, 99999, 'Honey 500g', 'Groceries', '1200')`;

const SOLD_ONCE = `SELECT min(order_no) AS order_no, product_name FROM staging.flat_sales
WHERE org_id = $1 AND product_name NOT LIKE '%;%'
GROUP BY product_name HAVING count(*) = 1 ORDER BY product_name LIMIT 1`;
const DELETE_ORDER = "DELETE FROM staging.flat_sales WHERE org_id = $1 AND order_no = $2";
const STILL_KNOWN =
	"SELECT count(*)::int AS rows FROM staging.flat_sales WHERE org_id = $1 AND product_name LIKE '%' || $2 || '%'";

/** Changes nothing: everything it tries is rolled back. */
export async function findAnomalies(client: ClientBase) {
	await client.query("BEGIN");
	try {
		await setCompany(client, DEMO_COMPANY);
		const update = (await client.query(SEVERAL_CITIES, [DEMO_COMPANY])).rows;

		await client.query("SAVEPOINT before_insert");
		const insert = await client.query(NEW_PRODUCT, [DEMO_COMPANY]).then(
			() => "the product was added",
			(error: Error) => error.message,
		);
		await client.query("ROLLBACK TO SAVEPOINT before_insert");

		const once = (await client.query(SOLD_ONCE, [DEMO_COMPANY])).rows[0];
		await client.query(DELETE_ORDER, [DEMO_COMPANY, once.order_no]);
		const left = (await client.query(STILL_KNOWN, [DEMO_COMPANY, once.product_name])).rows[0].rows;
		return {
			update: { sql: SEVERAL_CITIES, rows: update },
			insert: { sql: NEW_PRODUCT, result: insert },
			delete: {
				sql: DELETE_ORDER,
				orderNo: once.order_no as string,
				product: once.product_name as string,
				rowsLeft: left as number,
			},
		};
	} finally {
		await client.query("ROLLBACK");
	}
}
