// Every SQL statement the tools can run. The model picks a name from a list and
// gives dates and a row limit; it can never send SQL. $1 is always the company,
// and it always comes from the verified token.
import type { Query } from "./db.ts";

type Value = string | number | null;
export type Row = Record<string, Value>;

// One row for each order line, with its names looked up. Every join matches the
// company as well as the ID. $2 and $3 are the first and last day, or null.
const SALES = `WITH sales AS (
	SELECT o.order_id, o.order_no, o.order_date, c.customer_id, c.name AS customer, c.city,
		p.product_id, p.name AS product, p.price, g.name AS category,
		i.quantity, i.unit_price, i.quantity * i.unit_price AS amount
	FROM orders AS o
	JOIN customers AS c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
	JOIN order_items AS i ON i.org_id = o.org_id AND i.order_id = o.order_id
	JOIN products AS p ON p.org_id = i.org_id AND p.product_id = i.product_id
	JOIN categories AS g ON g.org_id = p.org_id AND g.category_id = p.category_id
	WHERE o.org_id = $1
		AND ($2::date IS NULL OR o.order_date >= $2::date)
		AND ($3::date IS NULL OR o.order_date <= $3::date)
)`;

// Money is added up as exact numeric, and only the finished total becomes a float.
const REVENUE = "sum(amount)::float8 AS revenue";
const ORDERS = "count(DISTINCT order_id)::int AS orders";

export const QUESTIONS = {
	monthly_revenue: {
		meaning: "revenue and number of orders in each month",
		sql: `SELECT to_char(order_date, 'YYYY-MM') AS month, ${REVENUE}, ${ORDERS}
FROM sales GROUP BY month ORDER BY month LIMIT $4`,
	},
	top_products: {
		meaning: "products with the most revenue",
		sql: `SELECT product, category, sum(quantity)::int AS units, ${REVENUE}
FROM sales GROUP BY product_id, product, category ORDER BY sum(amount) DESC, product LIMIT $4`,
	},
	top_customers: {
		meaning: "customers who bought the most",
		sql: `SELECT customer, city, ${ORDERS}, ${REVENUE}
FROM sales GROUP BY customer_id, customer, city ORDER BY sum(amount) DESC, customer LIMIT $4`,
	},
	revenue_by_category: {
		meaning: "revenue for each product category",
		sql: `SELECT category, sum(quantity)::int AS units, ${REVENUE}
FROM sales GROUP BY category ORDER BY sum(amount) DESC, category LIMIT $4`,
	},
	revenue_by_city: {
		meaning: "revenue for each customer city",
		sql: `SELECT city, count(DISTINCT customer_id)::int AS customers, ${ORDERS}, ${REVENUE}
FROM sales GROUP BY city ORDER BY sum(amount) DESC, city LIMIT $4`,
	},
	average_order_value: {
		meaning: "average value of an order in each month",
		sql: `SELECT to_char(order_date, 'YYYY-MM') AS month, ${ORDERS},
	round(sum(amount) / count(DISTINCT order_id), 2)::float8 AS average_order
FROM sales GROUP BY month ORDER BY month LIMIT $4`,
	},
	largest_orders: {
		meaning: "single orders with the highest value",
		sql: `SELECT order_no, order_date::text AS order_date, customer, count(*)::int AS products, sum(amount)::float8 AS value
FROM sales GROUP BY order_id, order_no, order_date, customer ORDER BY sum(amount) DESC, order_no LIMIT $4`,
	},
	repeat_customers: {
		meaning: "customers with more than one order, most orders first",
		sql: `SELECT customer, ${ORDERS}, min(order_date)::text AS first_order, max(order_date)::text AS last_order
FROM sales GROUP BY customer_id, customer HAVING count(DISTINCT order_id) > 1
ORDER BY count(DISTINCT order_id) DESC, customer LIMIT $4`,
	},
	quiet_customers: {
		meaning: "customers with no order in the last 60 days before the newest order of the period",
		sql: `SELECT customer, city, max(order_date)::text AS last_order,
	(SELECT max(order_date) FROM sales) - max(order_date) AS days_before_newest_order
FROM sales GROUP BY customer_id, customer, city
HAVING max(order_date) < (SELECT max(order_date) FROM sales) - 60
ORDER BY max(order_date), customer LIMIT $4`,
	},
	price_changes: {
		meaning: "products sold at more than one price, with the lowest, highest and today's price",
		sql: `SELECT product, min(unit_price)::float8 AS lowest_sold, max(unit_price)::float8 AS highest_sold, price::float8 AS price_today
FROM sales GROUP BY product_id, product, price HAVING count(DISTINCT unit_price) > 1
ORDER BY product LIMIT $4`,
	},
} as const;

export type Question = keyof typeof QUESTIONS;
export const QUESTION_NAMES = Object.keys(QUESTIONS) as [Question, ...Question[]];

export async function answerQuestion(
	query: Query,
	orgId: string,
	question: Question,
	{ from, to, limit }: { from?: string; to?: string; limit: number },
) {
	// One extra row shows whether there are more.
	const rows = await query<Row>(`${SALES}\n${QUESTIONS[question].sql}`, [
		orgId,
		from ?? null,
		to ?? null,
		limit + 1,
	]);
	const [period] = await query<{ first: string | null; last: string | null }>(
		"SELECT min(order_date)::text AS first, max(order_date)::text AS last FROM orders WHERE org_id = $1",
		[orgId],
	);
	return { rows: rows.slice(0, limit), more: rows.length > limit, dataFrom: period!.first, dataTo: period!.last };
}

// ---- describe_schema ----

const TABLES = ["customers", "categories", "products", "orders", "order_items", "flat_sales"];

const COLUMNS_SQL = `SELECT n.nspname AS schema, t.relname AS "table", obj_description(t.oid, 'pg_class') AS purpose,
	a.attname AS "column", format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable,
	col_description(t.oid, a.attnum) AS note
FROM pg_class AS t
JOIN pg_namespace AS n ON n.oid = t.relnamespace
JOIN pg_attribute AS a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE n.nspname IN ('public', 'staging') AND t.relkind = 'r' AND t.relname = ANY($1)
ORDER BY array_position($1, t.relname::text), a.attnum`;

// p: primary key, f: foreign key, u: unique, c: check
const KEYS_SQL = `SELECT t.relname AS "table", pg_get_constraintdef(k.oid) AS rule
FROM pg_constraint AS k
JOIN pg_class AS t ON t.oid = k.conrelid
JOIN pg_namespace AS n ON n.oid = t.relnamespace
WHERE n.nspname IN ('public', 'staging') AND t.relname = ANY($1) AND k.contype IN ('p', 'f', 'u', 'c')
ORDER BY array_position(ARRAY['p', 'f', 'u', 'c'], k.contype::text), k.conname`;

const COUNTS_SQL = `SELECT
	(SELECT count(*)::int FROM customers WHERE org_id = $1) AS customers,
	(SELECT count(*)::int FROM categories WHERE org_id = $1) AS categories,
	(SELECT count(*)::int FROM products WHERE org_id = $1) AS products,
	(SELECT count(*)::int FROM orders WHERE org_id = $1) AS orders,
	(SELECT count(*)::int FROM order_items WHERE org_id = $1) AS order_items,
	(SELECT count(*)::int FROM staging.flat_sales WHERE org_id = $1) AS flat_sales`;

type ColumnRow = {
	schema: string;
	table: string;
	purpose: string | null;
	column: string;
	type: string;
	nullable: boolean;
	note: string | null;
};

export async function describeTables(query: Query, orgId: string) {
	const columns = await query<ColumnRow>(COLUMNS_SQL, [TABLES]);
	const keys = await query<{ table: string; rule: string }>(KEYS_SQL, [TABLES]);
	const [counts] = await query<Record<string, number>>(COUNTS_SQL, [orgId]);
	return TABLES.map((table) => {
		const own = columns.filter((c) => c.table === table);
		return {
			table: own[0]?.schema === "public" ? table : `${own[0]?.schema}.${table}`,
			purpose: own[0]?.purpose ?? "",
			yourRows: counts![table] ?? 0,
			columns: own.map((c) => ({
				name: c.column,
				type: c.type,
				nullable: c.nullable,
				...(c.note ? { note: c.note } : {}),
			})),
			rules: keys.filter((k) => k.table === table).map((k) => k.rule),
		};
	});
}

// ---- compare_designs ----

// How each question names its groups in the flat table and in the normalized ones.
const COMPARISONS = {
	monthly_revenue: { flat: "to_char(order_date, 'YYYY-MM')", normalized: "to_char(order_date, 'YYYY-MM')" },
	top_customers: { flat: "customer_name", normalized: "customer" },
	revenue_by_city: { flat: "customer_city", normalized: "city" },
	revenue_by_category: { flat: "category", normalized: "category" },
} as const;

export type Comparison = keyof typeof COMPARISONS;
export const COMPARISON_NAMES = Object.keys(COMPARISONS) as [Comparison, ...Comparison[]];

// The flat side can only add up rows with one price in the cell. That gap is part
// of what the comparison shows. The two names put into the SQL come from the list
// above, never from the caller.
const compareSql = ({ flat, normalized }: (typeof COMPARISONS)[Comparison]) => `${SALES},
flat AS (
	SELECT ${flat} AS label, sum(unit_price::numeric * quantity::numeric) AS revenue
	FROM staging.flat_sales
	WHERE org_id = $1 AND unit_price NOT LIKE '%;%'
	GROUP BY 1
),
normalized AS (
	SELECT ${normalized} AS label, sum(amount) AS revenue FROM sales GROUP BY 1
)
SELECT label, flat.revenue::float8 AS flat, normalized.revenue::float8 AS normalized,
	(coalesce(flat.revenue, 0) - coalesce(normalized.revenue, 0))::float8 AS difference
FROM flat FULL JOIN normalized USING (label)
ORDER BY normalized.revenue DESC NULLS LAST, label LIMIT 50`;

// The same customer (by email) written in more than one way.
const CONFLICTS_SQL = `SELECT f.customer_email AS email, c.name AS name_now, c.city AS city_now,
	array_agg(DISTINCT f.customer_name) AS names, array_agg(DISTINCT f.customer_city) AS cities
FROM staging.flat_sales AS f
LEFT JOIN customers AS c ON c.org_id = f.org_id AND c.email = lower(f.customer_email)
WHERE f.org_id = $1
GROUP BY f.customer_email, c.name, c.city
HAVING count(DISTINCT f.customer_name) > 1 OR count(DISTINCT f.customer_city) > 1
ORDER BY f.customer_email LIMIT 20`;

const PACKED_SQL = `SELECT count(*)::int AS rows FROM staging.flat_sales
WHERE org_id = $1 AND unit_price LIKE '%;%'`;

const SOLD_ONCE_SQL = `SELECT p.name FROM products AS p
JOIN order_items AS i ON i.org_id = p.org_id AND i.product_id = p.product_id
WHERE p.org_id = $1 GROUP BY p.product_id, p.name HAVING count(*) = 1 ORDER BY p.name LIMIT 20`;

export async function compareDesigns(query: Query, orgId: string, question: Comparison) {
	const rows = await query<{
		label: string;
		flat: number | null;
		normalized: number | null;
		difference: number;
	}>(compareSql(COMPARISONS[question]), [orgId, null, null]);
	const conflicts = await query<{
		email: string;
		name_now: string | null;
		city_now: string | null;
		names: string[];
		cities: string[];
	}>(CONFLICTS_SQL, [orgId]);
	const [packed] = await query<{ rows: number }>(PACKED_SQL, [orgId]);
	const soldOnce = await query<{ name: string }>(SOLD_ONCE_SQL, [orgId]);
	return {
		rows,
		anomalies: {
			packedRows: packed!.rows,
			customerConflicts: conflicts.map((c) => ({
				email: c.email,
				namesInSpreadsheet: c.names,
				citiesInSpreadsheet: c.cities,
				nameNow: c.name_now,
				cityNow: c.city_now,
			})),
			productsLostIfOneOrderIsDeleted: soldOnce.map((p) => p.name),
		},
	};
}
