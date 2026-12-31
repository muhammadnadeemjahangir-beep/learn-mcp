import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyDemoSales } from "../db/seed.ts";
import { forTenant } from "../src/db.ts";
import { createOrder } from "../src/orders.ts";
import { callAs, connect, createTables, type Person, post, reply } from "./helpers.ts";

let db: Client; // the owner, to look behind the tools
let ali: Person;
let sara: Person; // another company, with a copy of the same sales
let all: { order_no: string; date: string; customer: string; total: number }[];

beforeAll(async () => {
	await createTables();
	[ali, sara] = [await connect("Ali"), await connect("Sara")];
	db = new Client({ connectionString: env.TEST_DATABASE_URL });
	db.on("error", (error) => console.log("Test connection closed:", error.message));
	await db.connect();
	await copyDemoSales(db, ali.orgId);
	await copyDemoSales(db, sara.orgId);
	const { rows } = await db.query(
		"SELECT order_no, order_date::text AS date, c.name AS customer, sum(quantity * unit_price)::float8 AS total FROM orders o JOIN customers c USING (org_id, customer_id) JOIN order_items i USING (org_id, order_id) WHERE org_id = $1 GROUP BY order_id, order_no, order_date, c.name ORDER BY order_date DESC, order_id DESC",
		[ali.orgId],
	);
	all = rows;
});
afterAll(() => db.end());

const list = async (args: Record<string, unknown> = {}, person = ali) =>
	(await callAs(person, "list_orders", args)).structuredContent;

describe("list_orders", () => {
	it("walks through every order once, newest first", async () => {
		const seen: string[] = [];
		const sizes: number[] = [];
		let cursor: string | undefined;
		do {
			const page = await list({ limit: 50, cursor });
			expect(page.matching).toEqual({ orders: 123, revenue: all.reduce((sum, o) => sum + o.total, 0) });
			seen.push(...page.orders.map((o: any) => o.orderNo));
			sizes.push(page.orders.length);
			cursor = page.nextCursor ?? undefined;
		} while (cursor);
		expect(sizes).toEqual([50, 50, 23]);
		expect(seen).toEqual(all.map((o) => o.order_no));
	});

	it("shows no order twice when a new one arrives between two pages", async () => {
		const first = await list({ limit: 10 });
		await db.query(
			"INSERT INTO orders (org_id, order_id, order_no, customer_id, order_date) SELECT org_id, 9999, 'NEW-1', customer_id, '2027-01-01' FROM customers WHERE org_id = $1 LIMIT 1",
			[ali.orgId],
		);
		try {
			const second = await list({ limit: 10, cursor: first.nextCursor });
			expect(second.orders.map((o: any) => o.orderNo)).toEqual(all.slice(10, 20).map((o) => o.order_no));
		} finally {
			await db.query("DELETE FROM orders WHERE org_id = $1 AND order_no = 'NEW-1'", [ali.orgId]);
		}
	});

	it("filters by dates, customer and product together", async () => {
		const november = all.filter((o) => o.date.startsWith("2026-11"));
		expect((await list({ from: "2026-11-01", to: "2026-11-30" })).matching.orders).toBe(november.length);
		const karachi = await list({ customer: "KARACHI foods", limit: 50 });
		expect(karachi.matching.orders).toBe(all.filter((o) => o.customer === "Karachi Foods").length);
		expect(new Set(karachi.orders.map((o: any) => o.customer))).toEqual(new Set(["Karachi Foods"]));
		const saffron = await list({ product: "saffron" });
		expect(saffron.orders.map((o: any) => o.orderNo)).toEqual(["SO-1071"]);
		// The total is the whole order's, not only the product that was searched for.
		expect(saffron.orders[0].total).toBe(all.find((o) => o.order_no === "SO-1071")!.total);
	});

	it("treats a name as plain text, and answers an empty page without an error", async () => {
		for (const customer of ["%", "_", "' OR 1=1 --"]) {
			expect(await list({ customer })).toEqual({ currency: "PKR", orders: [], matching: { orders: 0, revenue: 0 }, nextCursor: null });
		}
	});

	it("refuses a damaged cursor, or one from other filters, and says what to do", async () => {
		const { nextCursor } = await list({ limit: 5 });
		for (const args of [{ cursor: "nonsense" }, { cursor: nextCursor, customer: "karachi" }]) {
			const result = await callAs(ali, "list_orders", args);
			expect(result.isError).toBe(true);
			expect(result.content[0].text).toContain("leave cursor out");
		}
	});

	it("gives only your own orders for another company's cursor", async () => {
		await db.query("UPDATE customers SET name = 'Sara ' || name WHERE org_id = $1", [sara.orgId]);
		const { nextCursor } = await list({ limit: 5 });
		const page = await list({ limit: 5, cursor: nextCursor }, sara);
		expect(page.orders).toHaveLength(5);
		for (const order of page.orders) expect(order.customer).toMatch(/^Sara /);
	});

	it("keeps a full page small enough for the model", async () => {
		const result = await callAs(ali, "list_orders", { limit: 50 });
		expect(result.content[0].text.length).toBeLessThan(10_000);
	});
});

describe("get_sales_summary", () => {
	it.each(["month", "product", "customer"])("gives the same exact total by %s, even when the list is cut", async (by) => {
		const full = (await callAs(ali, "get_sales_summary", { by, limit: 50 })).structuredContent;
		const cut = (await callAs(ali, "get_sales_summary", { by, limit: 1 })).structuredContent;
		const revenue = all.reduce((sum, o) => sum + o.total, 0);
		expect(full.total).toMatchObject({ revenue, orders: 123 });
		expect(full.rows.reduce((sum: number, row: any) => sum + row.revenue, 0)).toBe(revenue);
		expect(cut).toMatchObject({ more: true, total: full.total });
		expect(cut.rows).toEqual(full.rows.slice(0, 1));
	});
});

describe("create_order", () => {
	const rice = { product: "Basmati Rice 5kg", quantity: 10 };
	const create = (args: Record<string, unknown>, person = sara) => callAs(person, "create_order", args);
	// Only the companies this file writes to or names: other test files save orders at the same time.
	const saved = async () =>
		(
			await db.query(
				"SELECT (SELECT count(*)::int FROM orders WHERE org_id = ANY($1)) AS orders, (SELECT count(*)::int FROM order_items WHERE org_id = ANY($1)) AS lines",
				[[sara.orgId, ali.orgId, "other"]],
			)
		).rows[0];

	it("saves the order and its lines at the catalog price", async () => {
		const result = await create({ customer: "sara karachi foods", items: [rice, { product: "green tea 100 bags", quantity: 2 }], orderDate: "2026-12-24" });
		expect(result.isError).toBeUndefined();
		const order = result.structuredContent;
		expect(order).toMatchObject({ orderNo: "SO-1124", customer: "Sara Karachi Foods", date: "2026-12-24" });
		const { rows } = await db.query(
			"SELECT p.name AS product, i.quantity, i.unit_price::float8 AS price, p.price::float8 AS catalog FROM orders o JOIN order_items i USING (org_id, order_id) JOIN products p USING (org_id, product_id) WHERE org_id = $1 AND order_no = 'SO-1124' ORDER BY p.name",
			[sara.orgId],
		);
		expect(rows.map((r) => [r.product, r.quantity])).toEqual([["Basmati Rice 5kg", 10], ["Green Tea 100 bags", 2]]);
		for (const row of rows) expect(row.price).toBe(row.catalog);
		expect(rows[0].price).toBe(1990);
		expect(order.total).toBe(rows.reduce((sum, r) => sum + r.quantity * r.price, 0));
		const listed = await list({ limit: 1 }, sara);
		expect(listed.orders[0]).toMatchObject({ orderNo: "SO-1124", total: order.total });
	});

	it("refuses a price from the chat, and says why", async () => {
		const before = await saved();
		const args = { customer: "Sara Karachi Foods", items: [{ ...rice, unitPrice: 1500 }] };
		const message = await reply(await post(sara.token, "tools/call", { name: "create_order", arguments: args }));
		expect(message.error ?? message.result.isError).toBeTruthy();
		expect(JSON.stringify(message)).toContain("price always comes from the catalog");
		expect(await saved()).toEqual(before);
	});

	it.each([
		["an unknown customer", { customer: "Nobody Ltd", items: [rice] }, "no customer called"],
		["half a customer name", { customer: "karachi", items: [rice] }, "Sara Karachi Foods"],
		["an unknown product", { customer: "Sara Karachi Foods", items: [rice, { product: "Moon Dust", quantity: 1 }] }, "no product called"],
		["half a product name", { customer: "Sara Karachi Foods", items: [{ product: "basmati", quantity: 1 }] }, "Basmati Rice 5kg"],
		["a product twice", { customer: "Sara Karachi Foods", items: [rice, rice] }, "twice"],
		["a date in the future", { customer: "Sara Karachi Foods", items: [rice], orderDate: "2999-01-01" }, "in the future"],
	])("refuses %s, saves nothing and says what to do", async (_, args, words) => {
		const before = await saved();
		const result = await create(args);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain(words);
		expect(result.content[0].text).toContain("Nothing was saved");
		expect(await saved()).toEqual(before);
	});

	it.each([
		["no products", { items: [] }],
		["a quantity of zero", { items: [{ ...rice, quantity: 0 }] }],
		["half a bag", { items: [{ ...rice, quantity: 1.5 }] }],
		["a company", { items: [rice], orgId: "other" }],
	])("refuses %s", async (_, args) => {
		const before = await saved();
		const message = await reply(await post(sara.token, "tools/call", { name: "create_order", arguments: { customer: "Sara Karachi Foods", ...args } }));
		expect(message.error ?? message.result.isError).toBeTruthy();
		expect(await saved()).toEqual(before);
	});

	it("saves nothing at all when it fails halfway", async () => {
		const before = await saved();
		let orderWasInserted = false;
		// Quantity 0 gets past the tool's own checks here, so the order row goes in
		// first and Postgres then refuses its line.
		const attempt = forTenant({ connectionString: env.HYPERDRIVE.connectionString, orgId: sara.orgId }, (query) =>
			createOrder(
				async (sql, values) => {
					const rows = await query(sql, values);
					if (sql.startsWith("INSERT INTO orders")) orderWasInserted = rows.length === 1;
					return rows as never;
				},
				sara.orgId,
				{ customer: "Sara Karachi Foods", items: [{ ...rice, quantity: 0 }], orderDate: "2026-12-24" },
			),
			"READ WRITE",
		);
		await expect(attempt).rejects.toThrow("check constraint");
		expect(orderWasInserted).toBe(true);
		expect(await saved()).toEqual(before);
	});

	it("gives five orders at the same moment five different numbers", async () => {
		const results = await Promise.all(Array.from({ length: 5 }, () => create({ customer: "Sara Karachi Foods", items: [rice] })));
		const numbers = results.map((r) => r.structuredContent.orderNo).sort();
		expect(numbers).toEqual(["SO-1125", "SO-1126", "SO-1127", "SO-1128", "SO-1129"]);
	});

	describe("with a request ID", () => {
		const order = (requestId: string, more = {}) => ({ customer: "Sara Karachi Foods", items: [rice], requestId, ...more });

		it("gives back the first order when the same request comes again", async () => {
			const args = order(crypto.randomUUID());
			const first = await create(args);
			expect(first.structuredContent.alreadySaved).toBe(false);
			const before = await saved();
			const again = await create(args);
			expect(again.structuredContent).toEqual({ ...first.structuredContent, alreadySaved: true });
			expect(again.content[0].text).toContain("Nothing new was saved");
			expect(await saved()).toEqual(before);
		});

		it("saves one order when the same request comes five times at the same moment", async () => {
			const before = await saved();
			const args = order(crypto.randomUUID());
			const results = await Promise.all(Array.from({ length: 5 }, () => create(args)));
			expect(new Set(results.map((r) => r.structuredContent.orderNo)).size).toBe(1);
			expect(results.filter((r) => !r.structuredContent.alreadySaved)).toHaveLength(1);
			expect((await saved()).orders).toBe(before.orders + 1);
		});

		it("saves two orders for two IDs, even when the orders are the same", async () => {
			const [one, two] = [await create(order(crypto.randomUUID())), await create(order(crypto.randomUUID()))];
			expect(one.structuredContent.orderNo).not.toBe(two.structuredContent.orderNo);
		});

		it("refuses an ID that already saved a different order", async () => {
			const id = crypto.randomUUID();
			const first = await create(order(id));
			const before = await saved();
			const changed = await create(order(id, { items: [{ ...rice, quantity: 11 }] }));
			expect(changed.isError).toBe(true);
			expect(changed.content[0].text).toContain(first.structuredContent.orderNo);
			expect(await saved()).toEqual(before);
		});

		it("never finds another company's order by its ID", async () => {
			const id = crypto.randomUUID();
			await create(order(id));
			const before = await saved();
			const mine = await create({ customer: "Karachi Foods", items: [rice], requestId: id }, ali);
			expect(mine.structuredContent).toMatchObject({ customer: "Karachi Foods", alreadySaved: false });
			expect((await saved()).orders).toBe(before.orders + 1);
		});
	});

	it("can't sell to another company's customer", async () => {
		const result = await create({ customer: "Sara Karachi Foods", items: [rice] }, ali);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("no customer called");
	});
});
