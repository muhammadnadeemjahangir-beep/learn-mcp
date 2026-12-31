import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyDemoSales } from "../db/seed.ts";
import { ORDER_FORM, ORDERS_TABLE, SALES_CHART } from "../src/screens.ts";
import { callAs, connect, createTables, type Person, post, reply } from "./helpers.ts";

let db: Client; // the owner, to prepare the data
let ali: Person;
let sara: Person; // another company, with no orders

beforeAll(async () => {
	await createTables();
	[ali, sara] = [await connect("Ali"), await connect("Sara")];
	db = new Client({ connectionString: env.TEST_DATABASE_URL });
	db.on("error", (error) => console.log("Test connection closed:", error.message));
	await db.connect();
	await copyDemoSales(db, ali.orgId);
});
afterAll(() => db.end());

const read = async (person: Person, uri: string) =>
	(await reply(await post(person.token, "resources/read", { uri }))).result.contents[0];

describe("each screen", () => {
	const SCREENS = [
		["list_orders", ORDERS_TABLE],
		["get_sales_summary", SALES_CHART],
		["open_order_form", ORDER_FORM],
	] as const;

	it("belongs to one tool, and no other tool has a screen", async () => {
		const { tools } = (await reply(await post(ali.token, "tools/list"))).result;
		const withScreen = tools.filter((t: any) => t._meta?.ui).map((t: any) => [t.name, t._meta.ui.resourceUri]);
		expect(new Map(withScreen)).toEqual(new Map(SCREENS));
	});

	it.each(SCREENS)("of %s is one page the chat app can show, with nothing to fetch", async (_, uri) => {
		const page = await read(ali, uri);
		expect(page.mimeType).toBe("text/html;profile=mcp-app");
		expect(page.text).toContain('<div id="root">');
		expect(page.text).not.toMatch(/<script[^>]+src=|<link[^>]+href=/);
	});
});

describe("the order form", () => {
	it("offers the company's own customers and products, with today's prices", async () => {
		const { structuredContent: form } = await callAs(ali, "open_order_form");
		const { rows } = await db.query("SELECT name AS product, price::float8 AS price FROM products WHERE org_id = $1 ORDER BY name", [ali.orgId]);
		expect(form.products).toEqual(rows);
		expect(form.customers).toHaveLength(12);
		expect(form.more).toBe(false);
	});

	it("shows an email only when two customers share a name", async () => {
		await db.query("INSERT INTO customers (org_id, name, email, city) VALUES ($1, 'Twin Store', 'one@twin.example', 'Lahore'), ($1, 'Twin Store', 'two@twin.example', 'Multan')", [ali.orgId]);
		const { customers } = (await callAs(ali, "open_order_form")).structuredContent;
		expect(customers.filter((c: any) => c.email).map((c: any) => c.email)).toEqual(["one@twin.example", "two@twin.example"]);
		await db.query("DELETE FROM customers WHERE org_id = $1 AND name = 'Twin Store'", [ali.orgId]);
	});

	it("saves nothing when it opens, and passes on what the user already said", async () => {
		const count = async () => (await callAs(ali, "list_orders")).structuredContent.matching.orders;
		const before = await count();
		const draft = { customer: "Karachi Foods", items: [{ product: "Basmati Rice 5kg", quantity: 3 }] };
		expect((await callAs(ali, "open_order_form", draft)).structuredContent.draft).toEqual(draft);
		expect(await count()).toBe(before);
	});

	it("says so when the company has nothing to sell yet", async () => {
		const result = await callAs(sara, "open_order_form");
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("no customers or no products");
	});

	// The form looks for this before it saves: today's orders of the customer, with every
	// product written as "3 x Basmati Rice 5kg".
	it("can find an order it just saved in list_orders", async () => {
		const items = [{ product: "Basmati Rice 5kg", quantity: 3 }];
		const { orderNo, date } = (await callAs(ali, "create_order", { customer: "Karachi Foods", items })).structuredContent;
		const { orders } = (await callAs(ali, "list_orders", { customer: "Karachi Foods", from: date, limit: 50 })).structuredContent;
		expect(orders.find((o: any) => o.orderNo === orderNo)).toMatchObject({ customer: "Karachi Foods", products: 1, items: ["3 x Basmati Rice 5kg"] });
	});
});

describe("the orders table", () => {
	it("is the same page for every company, with no orders inside", async () => {
		const page = await read(ali, ORDERS_TABLE);
		expect((await read(sara, ORDERS_TABLE)).text).toBe(page.text);
		const { orders } = (await callAs(ali, "list_orders")).structuredContent;
		expect(orders.length).toBeGreaterThan(0);
		for (const order of orders) expect(page.text).not.toContain(order.orderNo);
	});

	it("needs a sign-in, like every other call", async () => {
		expect((await post(null, "resources/read", { uri: ORDERS_TABLE })).status).toBe(401);
	});

	// "Older" in the table makes this call. The filters and the cursor come from the page,
	// so they must not open another company's orders.
	it("gets only the caller's own orders when it asks for the next page", async () => {
		const first = (await callAs(ali, "list_orders", { limit: 5 })).structuredContent;
		const next = (await callAs(ali, "list_orders", { limit: 5, cursor: first.nextCursor })).structuredContent;
		expect(next.orders).toHaveLength(5);
		expect(next.orders[0].orderNo).not.toBe(first.orders[0].orderNo);
		const other = (await callAs(sara, "list_orders", { limit: 5, cursor: first.nextCursor })).structuredContent;
		expect(other.orders).toEqual([]);
	});

	it("still has the whole answer in words, for an app that shows no screens", async () => {
		const { content, structuredContent } = await callAs(ali, "list_orders", { limit: 5 });
		for (const { orderNo, customer } of structuredContent.orders) {
			expect(content[0].text).toContain(orderNo);
			expect(content[0].text).toContain(customer);
		}
	});
});
