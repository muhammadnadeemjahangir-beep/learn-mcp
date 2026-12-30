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

// The three totals behind get_sales_summary. $4 is the row limit.
const SUMMARIES = {
	month: {
		sql: `SELECT to_char(order_date, 'YYYY-MM') AS month, ${REVENUE}, ${ORDERS}
FROM sales GROUP BY month ORDER BY month LIMIT $4`,
	},
	product: {
		sql: `SELECT product, category, sum(quantity)::int AS units, ${REVENUE}
FROM sales GROUP BY product_id, product, category ORDER BY sum(amount) DESC, product LIMIT $4`,
	},
	customer: {
		sql: `SELECT customer, city, ${ORDERS}, ${REVENUE}
FROM sales GROUP BY customer_id, customer, city ORDER BY sum(amount) DESC, customer LIMIT $4`,
	},
} as const;

export type SummaryBy = keyof typeof SUMMARIES;
export const SUMMARY_NAMES = Object.keys(SUMMARIES) as [SummaryBy, ...SummaryBy[]];

// The questions behind answer_business_question. A question that get_sales_summary
// answers isn't here too, so the model never has to choose between two right tools.
export const QUESTIONS = {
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

type Period = { from?: string; to?: string };

async function runSales(query: Query, orgId: string, sql: string, { from, to, limit }: Period & { limit: number }) {
	// One extra row shows whether there are more.
	const rows = await query<Row>(`${SALES}\n${sql}`, [orgId, from ?? null, to ?? null, limit + 1]);
	const [period] = await query<{ first: string | null; last: string | null }>(
		"SELECT min(order_date)::text AS first, max(order_date)::text AS last FROM orders WHERE org_id = $1",
		[orgId],
	);
	return { rows: rows.slice(0, limit), more: rows.length > limit, dataFrom: period!.first, dataTo: period!.last };
}

export const answerQuestion = (query: Query, orgId: string, question: Question, options: Period & { limit: number }) =>
	runSales(query, orgId, QUESTIONS[question].sql, options);

// ---- get_sales_summary ----

export async function summarizeSales(query: Query, orgId: string, by: SummaryBy, options: Period & { limit: number }) {
	const groups = await runSales(query, orgId, SUMMARIES[by].sql, options);
	// Added up from every sale, not from the rows above, which the limit may cut short.
	const [total] = await query<{ revenue: number; orders: number; units: number }>(
		`${SALES}
SELECT coalesce(sum(amount), 0)::float8 AS revenue, ${ORDERS}, coalesce(sum(quantity), 0)::int AS units FROM sales`,
		[orgId, options.from ?? null, options.to ?? null],
	);
	return { ...groups, total: total! };
}

// ---- list_orders ----

export type OrderFilters = Period & { customer?: string; product?: string; orderNo?: string };

// The place in the list where the next page starts: the last order of this page.
export type Position = { date: string; id: string };

// $1 company, $2 and $3 first and last day, $4 part of a customer's name, $5 part of
// a product's name, $6 a whole order number. position() looks for plain text, so a % in a name is only a %.
const MATCHING = `FROM orders AS o
JOIN customers AS c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
CROSS JOIN LATERAL (
	SELECT count(*)::int AS products, sum(i.quantity * i.unit_price) AS total,
		(array_agg(i.quantity || ' x ' || p.name ORDER BY i.quantity * i.unit_price DESC, p.name))[1:5] AS items
	FROM order_items AS i
	JOIN products AS p ON p.org_id = i.org_id AND p.product_id = i.product_id
	WHERE i.org_id = o.org_id AND i.order_id = o.order_id
) AS lines
WHERE o.org_id = $1
	AND ($2::date IS NULL OR o.order_date >= $2::date)
	AND ($3::date IS NULL OR o.order_date <= $3::date)
	AND ($4::text IS NULL OR position(lower($4) IN lower(c.name)) > 0)
	AND ($5::text IS NULL OR EXISTS (
		SELECT 1 FROM order_items AS i
		JOIN products AS p ON p.org_id = i.org_id AND p.product_id = i.product_id
		WHERE i.org_id = o.org_id AND i.order_id = o.order_id AND position(lower($5) IN lower(p.name)) > 0
	))
	AND ($6::text IS NULL OR upper(o.order_no) = upper($6))`;

// "Older than the last order you saw", not "skip 20 rows". A new order that arrives
// between two pages then can't push an order onto the next page a second time.
const PAGE_SQL = `SELECT o.order_id::text AS id, o.order_no, o.order_date::text AS date, c.name AS customer, c.city,
	lines.products, lines.items, lines.total::float8 AS total
${MATCHING}
	AND ($7::date IS NULL OR (o.order_date, o.order_id) < ($7::date, $8::bigint))
ORDER BY o.order_date DESC, o.order_id DESC LIMIT $9`;

const MATCHING_TOTAL_SQL = `SELECT count(*)::int AS orders, coalesce(sum(lines.total), 0)::float8 AS revenue
${MATCHING}`;

type OrderRow = {
	id: string;
	order_no: string;
	date: string;
	customer: string;
	city: string;
	products: number;
	items: string[];
	total: number;
};

export async function listOrders(
	query: Query,
	orgId: string,
	{ from, to, customer, product, orderNo }: OrderFilters,
	after: Position | null,
	limit: number,
) {
	const filters = [orgId, from ?? null, to ?? null, customer ?? null, product ?? null, orderNo ?? null];
	const rows = await query<OrderRow>(PAGE_SQL, [...filters, after?.date ?? null, after?.id ?? null, limit + 1]);
	const [matching] = await query<{ orders: number; revenue: number }>(MATCHING_TOTAL_SQL, filters);
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	return {
		orders: page.map(({ id: _, order_no, ...order }) => ({ orderNo: order_no, ...order })),
		next: rows.length > limit && last ? { date: last.date, id: last.id } : null,
		matching: matching!,
	};
}

// ---- describe_schema ----

const TABLES = ["customers", "categories", "products", "orders", "order_items", "flat_sales", "policy_documents", "policy_passages"];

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
	(SELECT count(*)::int FROM staging.flat_sales WHERE org_id = $1) AS flat_sales,
	(SELECT count(*)::int FROM policy_documents WHERE org_id = $1) AS policy_documents,
	(SELECT count(*)::int FROM policy_passages WHERE org_id = $1) AS policy_passages`;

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
