import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findAnomalies } from "../db/anomalies.ts";
import { copyDemoSales, DEMO_COMPANY } from "../db/seed.ts";
import { forTenant } from "../src/db.ts";
import { COMPARISON_NAMES, QUESTION_NAMES, SUMMARY_NAMES } from "../src/sales.ts";
import { addSecretSales } from "./fixtures.ts";
import { callAs, connect, createTables, type Person, post, reply, services } from "./helpers.ts";

let db: Client;
let ali: Person; // has a copy of the demo sales
let sara: Person; // another company, with one customer of its own
let noor: Person; // a new company with no data

beforeAll(async () => {
	await createTables();
	[ali, sara, noor] = [await connect("Ali"), await connect("Sara"), await connect("Noor")];
	db = new Client({ connectionString: env.TEST_DATABASE_URL });
	db.on("error", (error) => console.log("Test connection closed:", error.message));
	await db.connect();
	expect(await copyDemoSales(db, ali.orgId)).toBe(123);
	await addSecretSales(db, sara.orgId, ali.orgId);
});

afterAll(() => db.end());

const summary = async (person: Person, by: string, args = {}) =>
	callAs(person, "get_sales_summary", { by, ...args });

const ask = async (person: Person, question: string, args = {}) =>
	callAs(person, "answer_business_question", { question, ...args });

// Works the totals out from the raw spreadsheet in TypeScript, without the server's SQL.
async function spreadsheet() {
	const { rows } = await db.query(
		"SELECT *, order_date::text AS day FROM staging.flat_sales WHERE org_id = $1 ORDER BY row_no",
		[DEMO_COMPANY],
	);
	return rows.flatMap((row) => {
		const [names, categories, prices, quantities] = ["product_name", "category", "unit_price", "quantity"].map(
			(column) => String(row[column]).split("; "),
		) as [string[], string[], string[], string[]];
		return names.map((product, i) => ({
			order: row.order_no as string,
			day: row.day as string,
			email: row.customer_email as string,
			product,
			category: categories[i]!,
			quantity: Number(quantities[i]),
			amount: Number(prices[i]) * Number(quantities[i]),
		}));
	});
}

const totals = <T>(items: T[], key: (item: T) => string, value: (item: T) => number) => {
	const sums: Record<string, number> = {};
	for (const item of items) sums[key(item)] = (sums[key(item)] ?? 0) + value(item);
	return sums;
};

describe("the migrations", () => {
	it("lose no order line, unit or rupee on the way to 3NF", async () => {
		const lines = await spreadsheet();
		const { rows } = await db.query(
			"SELECT count(*)::int AS lines, sum(quantity)::int AS units, sum(quantity * unit_price)::float8 AS amount FROM order_items WHERE org_id = $1",
			[DEMO_COMPANY],
		);
		expect(rows[0]).toEqual({
			lines: lines.length,
			units: lines.reduce((sum, l) => sum + l.quantity, 0),
			amount: lines.reduce((sum, l) => sum + l.amount, 0),
		});
	});

	it("keep the newest city and spelling for a customer the spreadsheet contradicts", async () => {
		const { rows } = await db.query(
			"SELECT name, city FROM customers WHERE org_id = $1 AND email IN ('orders@karachifoods.example', 'buy@lahoretraders.example') ORDER BY name",
			[DEMO_COMPANY],
		);
		expect(rows).toEqual([
			{ name: "Karachi Foods", city: "Hyderabad" },
			{ name: "Lahore Traders", city: "Lahore" },
		]);
	});

	it("keep the old price on old orders", async () => {
		const { rows } = await db.query(
			"SELECT DISTINCT i.unit_price::float8 AS sold, p.price::float8 AS today FROM order_items i JOIN products p USING (org_id, product_id) WHERE org_id = $1 AND p.name = 'Basmati Rice 5kg' ORDER BY sold",
			[DEMO_COMPANY],
		);
		expect(rows).toEqual([
			{ sold: 1850, today: 1990 },
			{ sold: 1990, today: 1990 },
		]);
	});

	it("refuse a row that points at another company's row", async () => {
		const { rows } = await db.query(
			"SELECT max(customer_id) AS id FROM customers WHERE org_id = $1",
			[ali.orgId],
		);
		await expect(
			db.query("INSERT INTO orders (org_id, order_no, customer_id, order_date) VALUES ($1, 'X-1', $2, '2026-01-01')", [
				sara.orgId,
				rows[0].id,
			]),
		).rejects.toThrow("foreign key");
	});

	it.each([
		["a quantity of zero", "UPDATE order_items SET quantity = 0 WHERE org_id = $1", "check"],
		["a negative price", "UPDATE products SET price = -1 WHERE org_id = $1", "check"],
		["an empty name", "UPDATE customers SET name = '' WHERE org_id = $1", "check"],
		["a missing date", "UPDATE orders SET order_date = NULL WHERE org_id = $1", "not-null"],
		["the same email twice", "UPDATE customers SET email = 'same@x.example' WHERE org_id = $1", "unique"],
	])("refuse %s", async (_, sql, reason) => {
		await expect(db.query(sql, [ali.orgId])).rejects.toThrow(reason);
	});

	it("show the three anomalies, and leave the table as it was", async () => {
		const before = await spreadsheet();
		const found = await findAnomalies(db);
		expect(found.update.rows.map((r) => r.customer_city)).toEqual(["Karachi", "Hyderabad"]);
		expect(found.insert.result).toContain("null value");
		expect(found.delete).toMatchObject({ product: "Saffron 1g", rowsLeft: 0 });
		expect(await spreadsheet()).toEqual(before);
	});

	it("copy the demo sales only into an empty company", async () => {
		expect(await copyDemoSales(db, ali.orgId)).toBeNull();
	});
});

describe("the tools", () => {
	it("say which of them change something, and none takes SQL, a company or a user", async () => {
		const { tools } = (await reply(await post(ali.token, "tools/list"))).result;
		expect(tools.map((t: any) => t.name).sort()).toEqual([
			"add_policy_document",
			"answer_business_question",
			"compare_designs",
			"create_order",
			"describe_schema",
			"find_products",
			"get_company_settings",
			"get_sales_summary",
			"invite_member",
			"list_company_members",
			"list_my_companies",
			"list_orders",
			"open_order_form",
			"remove_member",
			"search_sales_policy",
			"update_company_settings",
		]);
		for (const tool of tools) {
			expect(tool.annotations).toMatchObject({
				readOnlyHint: !/^(add|create|update|invite|remove)_/.test(tool.name),
				destructiveHint: /^(add|update|remove)_/.test(tool.name),
			});
			expect(Object.keys(tool.inputSchema.properties ?? {}).join()).not.toMatch(/sql|org|company|user/i);
		}
	});

	it("describe_schema explains tables, keys and the copy on purpose", async () => {
		const result = await callAs(ali, "describe_schema");
		const { tables } = result.structuredContent;
		expect(tables.map((t: any) => [t.table, t.yourRows])).toEqual([
			["customers", 12],
			["categories", 5],
			["products", 18],
			["orders", 123],
			["order_items", expect.any(Number)],
			["staging.flat_sales", 279],
			["policy_documents", 0],
			["policy_passages", 0],
		]);
		const items = tables[4];
		expect(items.rules).toContain("PRIMARY KEY (org_id, order_id, product_id)");
		expect(items.rules).toContain("FOREIGN KEY (org_id, order_id) REFERENCES orders(org_id, order_id)");
		expect(items.columns.find((c: any) => c.name === "unit_price").note).toContain("copy on purpose");
		expect(result.content[0].text).toContain("FOREIGN KEY");
	});

	it("answers match totals worked out from the spreadsheet by hand", async () => {
		const lines = await spreadsheet();
		const months = (await summary(ali, "month")).structuredContent.rows;
		expect(Object.fromEntries(months.map((r: any) => [r.month, r.revenue]))).toEqual(
			totals(lines, (l) => l.day.slice(0, 7), (l) => l.amount),
		);
		const products = (await summary(ali, "product", { limit: 50 })).structuredContent.rows;
		expect(Object.fromEntries(products.map((r: any) => [r.product, r.revenue]))).toEqual(
			totals(lines, (l) => l.product, (l) => l.amount),
		);
		const byCustomer = Object.values(totals(lines, (l) => l.email, (l) => l.amount)).sort((a, b) => b - a);
		const customers = (await summary(ali, "customer", { limit: 3 })).structuredContent;
		expect(customers.rows.map((r: any) => r.revenue)).toEqual(byCustomer.slice(0, 3));
		expect(customers.more).toBe(true);
		const largest = (await ask(ali, "largest_orders", { limit: 1 })).structuredContent.rows[0];
		expect(largest.value).toBe(Math.max(...Object.values(totals(lines, (l) => l.order, (l) => l.amount))));
	});

	it("counts only the days asked for, both ends included", async () => {
		const lines = (await spreadsheet()).filter((l) => l.day >= "2026-11-01" && l.day <= "2026-11-30");
		const { rows } = (await summary(ali, "month", { from: "2026-11-01", to: "2026-11-30" })).structuredContent;
		expect(rows).toEqual([
			{
				month: "2026-11",
				revenue: lines.reduce((sum, l) => sum + l.amount, 0),
				orders: new Set(lines.map((l) => l.order)).size,
			},
		]);
	});

	it("finds quiet customers and changed prices", async () => {
		const quiet = (await ask(ali, "quiet_customers")).structuredContent.rows;
		expect(quiet.map((r: any) => r.customer)).toEqual(expect.arrayContaining(["Quetta Dry Fruits", "Model Town Mini Mart"]));
		for (const row of quiet) expect(row.days_before_newest_order).toBeGreaterThan(60);
		const prices = (await ask(ali, "price_changes")).structuredContent.rows;
		expect(prices).toContainEqual({ product: "Basmati Rice 5kg", lowest_sold: 1850, highest_sold: 1990, price_today: 1990 });
	});

	it("compare_designs explains the customer with two cities", async () => {
		const result = await callAs(ali, "compare_designs", { question: "revenue_by_city" });
		const { rows, anomalies } = result.structuredContent;
		expect(anomalies.customerConflicts).toContainEqual({
			email: "orders@karachifoods.example",
			namesInSpreadsheet: ["Karachi Foods"],
			citiesInSpreadsheet: ["Hyderabad", "Karachi"],
			nameNow: "Karachi Foods",
			cityNow: "Hyderabad",
		});
		expect(anomalies.packedRows).toBe(7);
		expect(anomalies.productsLostIfOneOrderIsDeleted).toEqual(["Saffron 1g"]);
		expect(rows.some((r: any) => r.difference !== 0)).toBe(true);
		expect(result.content[0].text).toContain("Hyderabad / Karachi");
	});

	it.each([
		["SQL as a question", { question: "SELECT * FROM customers" }],
		["SQL as a date", { question: "revenue_by_category", from: "2026-01-01'; DROP TABLE orders; --" }],
		["a date that doesn't exist", { question: "revenue_by_category", from: "2026-02-30" }],
		["too many rows", { question: "revenue_by_category", limit: 1000 }],
		["dates the wrong way round", { question: "revenue_by_category", from: "2026-05-01", to: "2026-04-01" }],
	])("refuses %s", async (_, args) => {
		const message = await reply(await post(ali.token, "tools/call", { name: "answer_business_question", arguments: args }));
		expect(message.error ?? message.result.isError).toBeTruthy();
	});

	it("the connection can't write, whatever the SQL says", async () => {
		await expect(
			forTenant({ connectionString: env.HYPERDRIVE.connectionString, orgId: ali.orgId }, (query) => query("DELETE FROM order_items WHERE org_id = $1", [ali.orgId])),
		).rejects.toThrow("read-only");
	});

	it("says so plainly when the database refuses the connection, without details", async () => {
		const { createServer } = await import("../src/server.ts");
		const { createMcpHandler } = await import("agents/mcp/server");
		const address = new URL(env.TEST_DATABASE_URL);
		address.password = "hidden-password";
		address.pathname = "/no_such_database";
		const noSuchDatabase = address.href;
		const broken = createMcpHandler(() =>
			createServer({ userId: "u", orgId: "o", role: "member", tier: "shared" }, services({ connectionString: noSuchDatabase, orgId: "o" })),
		);
		const response = await post(null, "tools/call", { name: "describe_schema", arguments: {} }, (request) => broken.fetch(request));
		const { result } = await reply(response);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("could not be read");
		expect(JSON.stringify(result)).not.toContain("hidden-password");
	});
});

describe("one company never sees another's sales", () => {
	const everyCall = [
		...QUESTION_NAMES.map((question) => ["answer_business_question", { question, limit: 50 }] as const),
		...SUMMARY_NAMES.map((by) => ["get_sales_summary", { by, limit: 50 }] as const),
		["list_orders", { limit: 50 }] as const,
		...COMPARISON_NAMES.map((question) => ["compare_designs", { question }] as const),
		["describe_schema", {}] as const,
	];

	it.each(everyCall)("%s %j", async (tool, args) => {
		const [forAli, forSara] = [await callAs(ali, tool, args), await callAs(sara, tool, args)];
		expect(forAli.isError).toBeUndefined();
		expect(forSara.isError).toBeUndefined();
		expect(JSON.stringify(forAli)).not.toMatch(/secret|gwadar/i);
		expect(JSON.stringify(forSara)).not.toMatch(/Karachi|Lahore|Basmati|Saffron|SO-1/);
	});

	it("gives each company its own totals", async () => {
		const { rows } = (await summary(sara, "customer")).structuredContent;
		expect(rows).toEqual([{ customer: "Sara Secret Shop", city: "Gwadar", orders: 1, revenue: 700 }]);
	});

	it("ignores a company sent as a tool input", async () => {
		const result = await summary(sara, "customer", { orgId: ali.orgId, org_id: ali.orgId });
		expect(JSON.stringify(result)).not.toContain("Karachi Foods");
	});

	it("tells a company with no data that it has none", async () => {
		for (const [tool, args] of [
			["answer_business_question", { question: "revenue_by_city" }],
			["get_sales_summary", { by: "month" }],
			["compare_designs", { question: "top_customers" }],
		] as const) {
			const result = await callAs(noor, tool, args);
			expect(result.isError).toBe(true);
			expect(result.content[0].text).toContain("no sales data yet");
		}
	});
});
