// Saves a new order. Everything here runs in one transaction, so an order without
// its lines can never exist.
import type { Query } from "./db.ts";
import type { OrderFormData } from "./results.ts";

export type NewOrder = {
	customer: string;
	items: { product: string; quantity: number }[];
	orderDate: string;
	/** The same for every try to save one order. */
	requestId?: string;
};

export type SavedOrder = {
	orderNo: string;
	date: string;
	customer: string;
	city: string;
	items: { product: string; quantity: number; unitPrice: number; amount: number }[];
	total: number;
	/** True when an earlier try had already saved this order, so nothing new was saved. */
	alreadySaved: boolean;
};

type OrderLine = SavedOrder["items"][number];
type Customer = { id: string; name: string; email: string; city: string };
type Product = { id: string; name: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Returns the saved order, or a problem the model can fix. With a problem, nothing was saved. */
export async function createOrder(
	query: Query,
	orgId: string,
	{ customer, items, orderDate, requestId }: NewOrder,
): Promise<{ order: SavedOrder } | { problem: string }> {
	// The exact name or email first, then names that contain it, to suggest.
	const customers = await query<Customer>(
		`SELECT customer_id::text AS id, name, email, city FROM customers
WHERE org_id = $1 AND (position(lower($2) IN lower(name)) > 0 OR lower($2) = email)
ORDER BY lower(name) = lower($2) OR email = lower($2) DESC, name LIMIT 6`,
		[orgId, customer],
	);
	const buyers = customers.filter((c) => same(c.name, customer) || same(c.email, customer));
	if (buyers.length > 1) {
		return {
			problem: `More than one customer is called "${customer}". Ask the user which one, then call again with the email: ${buyers.map((c) => `${c.email} (${c.city})`).join(", ")}.`,
		};
	}
	const buyer = buyers[0];
	if (!buyer) {
		return {
			problem: `There is no customer called "${customer}". ${
				customers.length
					? `Did the user mean: ${customers.map((c) => c.name).join(", ")}? Ask, then call again with the full name.`
					: "Ask the user for the customer's full name. get_sales_summary by customer shows the names."
			}`,
		};
	}

	const chosen: { id: string; quantity: number }[] = [];
	for (const item of items) {
		const products = await query<Product>(
			`SELECT product_id::text AS id, name FROM products
WHERE org_id = $1 AND position(lower($2) IN lower(name)) > 0
ORDER BY name = $2 DESC, lower(name) = lower($2) DESC, name LIMIT 6`,
			[orgId, item.product],
		);
		const product = products[0];
		if (!product || !same(product.name, item.product)) {
			return {
				problem: `There is no product called "${item.product}". ${
					products.length
						? `Did the user mean: ${products.map((p) => p.name).join(", ")}? Ask if you aren't sure, then call again with the full name.`
						: "Ask the user for the product's full name. get_sales_summary by product shows the names."
				}`,
			};
		}
		if (chosen.some((c) => c.id === product.id)) {
			return { problem: `"${product.name}" is in the order twice. Give each product once, with the whole quantity.` };
		}
		chosen.push({ id: product.id, quantity: item.quantity });
	}

	// Two orders saved at the same moment would both read the same last number. The
	// second one waits here until the first is finished. Other companies don't wait.
	await query("SELECT pg_advisory_xact_lock(hashtextextended('order_no:' || $1, 0))", [orgId]);
	// Look only now, after the wait: two tries at the same moment also come here one by one.
	if (requestId) {
		const earlier = await findRequest(query, orgId, requestId);
		if (earlier) {
			const sameOrder =
				earlier.customerId === buyer.id &&
				earlier.lines.length === chosen.length &&
				earlier.lines.every((line) => chosen.some((c) => c.id === line.id && c.quantity === line.quantity));
			if (!sameOrder) {
				return {
					problem: `This request already saved order ${earlier.orderNo}, with another customer, other products or other quantities. Check that order first. For one more order, open a new order form.`,
				};
			}
			const lines = earlier.lines.map(({ id, ...line }) => line);
			return { order: { orderNo: earlier.orderNo, date: earlier.date, customer: buyer.name, city: buyer.city, items: lines, total: sum(lines), alreadySaved: true } };
		}
	}
	const [order] = await query<{ order_id: string; order_no: string }>(
		`INSERT INTO orders (org_id, order_no, customer_id, order_date, request_id)
SELECT $1, 'SO-' || coalesce(max(substring(order_no FROM '^SO-([0-9]{1,9})$')::int), 1000) + 1, $2, $3, $4
FROM orders WHERE org_id = $1
RETURNING order_id::text, order_no`,
		[orgId, buyer.id, orderDate, requestId ?? null],
	);
	// The price goes from products to order_items inside Postgres. It never passes
	// through the model or this code, so neither can change it.
	const lines = await query<OrderLine>(
		`WITH saved AS (
	INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
	SELECT p.org_id, $2, p.product_id, item.quantity, p.price
	FROM unnest($3::bigint[], $4::int[]) AS item (product_id, quantity)
	JOIN products AS p ON p.org_id = $1 AND p.product_id = item.product_id
	RETURNING product_id, quantity, unit_price
)
SELECT p.name AS product, s.quantity, s.unit_price::float8 AS "unitPrice", (s.quantity * s.unit_price)::float8 AS amount
FROM saved AS s JOIN products AS p ON p.org_id = $1 AND p.product_id = s.product_id
ORDER BY amount DESC, product`,
		[orgId, order!.order_id, chosen.map((c) => c.id), chosen.map((c) => c.quantity)],
	);
	// Throwing undoes the whole order. This can only happen if a product is deleted right now.
	if (lines.length !== chosen.length) throw new Error("Not every line was saved");
	return {
		order: {
			orderNo: order!.order_no,
			date: orderDate,
			customer: buyer.name,
			city: buyer.city,
			items: lines,
			total: sum(lines),
			alreadySaved: false,
		},
	};
}

// In paisa while adding, because decimal fractions don't add up exactly.
const sum = (lines: OrderLine[]) => lines.reduce((total, line) => total + Math.round(line.amount * 100), 0) / 100;

/** The order that an earlier try with this ID saved, with the prices it was saved at. */
async function findRequest(query: Query, orgId: string, requestId: string) {
	const rows = await query<OrderLine & { id: string; orderNo: string; date: string; customerId: string }>(
		`SELECT o.order_no AS "orderNo", o.order_date::text AS date, o.customer_id::text AS "customerId",
	p.product_id::text AS id, p.name AS product, i.quantity, i.unit_price::float8 AS "unitPrice", (i.quantity * i.unit_price)::float8 AS amount
FROM orders AS o
JOIN order_items AS i ON i.org_id = $1 AND i.order_id = o.order_id
JOIN products AS p ON p.org_id = $1 AND p.product_id = i.product_id
WHERE o.org_id = $1 AND o.request_id = $2
ORDER BY amount DESC, product`,
		[orgId, requestId],
	);
	const first = rows[0];
	if (!first) return null;
	const { orderNo, date, customerId } = first;
	return { orderNo, date, customerId, lines: rows.map(({ id, product, quantity, unitPrice, amount }) => ({ id, product, quantity, unitPrice, amount })) };
}

/** What the order form offers to choose from. It lists the first LIMIT names of each. */
export async function orderChoices(query: Query, orgId: string, limit = 200): Promise<Pick<OrderFormData, "customers" | "products" | "more">> {
	// The email tells two customers with one name apart. It isn't needed for the others, so
	// it stays in the database.
	const customers = await query<OrderFormData["customers"][number]>(
		`SELECT name, city, CASE WHEN count(*) OVER (PARTITION BY lower(name)) > 1 THEN email END AS email
FROM customers WHERE org_id = $1 ORDER BY name, city LIMIT $2`,
		[orgId, limit + 1],
	);
	const products = await query<OrderFormData["products"][number]>(
		"SELECT name AS product, price::float8 AS price FROM products WHERE org_id = $1 ORDER BY name LIMIT $2",
		[orgId, limit + 1],
	);
	return {
		customers: customers.slice(0, limit),
		products: products.slice(0, limit),
		more: customers.length > limit || products.length > limit,
	};
}
