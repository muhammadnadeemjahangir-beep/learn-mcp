// THE CROSS-TENANT SUITE. One company in the shared tables and one with a database of its
// own. Each tries every way we know to reach the other. Every attempt must fail.
import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyDemoSales } from "../../db/seed.ts";
import { forTenant } from "../../src/db.ts";
import { tenantKey, tenantObjectName } from "../../src/names.ts";
import { COMPARISON_NAMES, QUESTION_NAMES, SUMMARY_NAMES } from "../../src/sales.ts";
import { addMarkedMeaning } from "../fixtures.ts";
import { ORDER_FORM, ORDERS_TABLE, SALES_CHART } from "../../src/screens.ts";
import { Browser, callAs, claimsOf, connect, createTables, exchange, join, leave, makeEnterprise, ORIGIN, type Person, post, register, reply, setRole, startSignIn, tokenFor } from "../helpers.ts";

type Side = { person: Person; db: Client; login: string; mark: string; orderNo: string };

let shared: Side; // a small distributor
let neighbour: Side; // another one, in the same shared tables
let dedicated: Side; // the retailer, with its own database
const clients: Client[] = [];

const open = async (connectionString: string) => {
	const client = new Client({ connectionString });
	client.on("error", () => {});
	await client.connect();
	clients.push(client);
	return client;
};

// Gives a company the demo sales, and then its own name on a customer, a product, a
// category and one order. So an answer that shows this mark came from this company.
async function side(name: string, own: boolean): Promise<Side> {
	const person = await connect(name);
	if (own) await makeEnterprise(person.orgId);
	const db = await open(own ? env.TEST_RETAILER_URL : env.TEST_DATABASE_URL);
	await copyDemoSales(db, person.orgId);
	const mark = `Only${name}`;
	const orderNo = `${mark}-1`.toUpperCase();
	const org = [person.orgId];
	await db.query(`UPDATE customers SET name = '${mark} ' || name, city = '${mark} city', email = lower('${mark}.') || email WHERE org_id = $1`, org);
	await db.query(`UPDATE products SET name = '${mark} ' || name WHERE org_id = $1`, org);
	await db.query(`UPDATE categories SET name = '${mark} ' || name WHERE org_id = $1`, org);
	await db.query(`UPDATE staging.flat_sales SET customer_name = '${mark}', customer_city = '${mark} city', category = '${mark}' WHERE org_id = $1`, org);
	await db.query("UPDATE orders SET order_no = $2 WHERE org_id = $1 AND order_id = (SELECT min(order_id) FROM orders WHERE org_id = $1)", [...org, orderNo]);
	await addMarkedMeaning(db, person.orgId, mark);
	const login = (own ? env.HYPERDRIVE_RETAILER : env.HYPERDRIVE).connectionString;
	return { person, db, login, mark, orderNo };
}

beforeAll(async () => {
	await createTables();
	shared = await side("Dilawar", false);
	neighbour = await side("Mehreen", false);
	dedicated = await side("Rashida", true);
});
afterAll(() => Promise.all(clients.map((client) => client.end())));

const pairs = [
	["a shared company", "the dedicated one", () => [shared, dedicated]],
	["the dedicated company", "a shared one", () => [dedicated, shared]],
	["a shared company", "its neighbour in the same tables", () => [shared, neighbour]],
] as [string, string, () => [Side, Side]][];

const count = async ({ db, person }: Side, table: string) =>
	(await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE org_id = $1`, [person.orgId])).rows[0].n;

const READS: [string, Record<string, unknown>][] = [
	["describe_schema", {}],
	...QUESTION_NAMES.map((question): [string, Record<string, unknown>] => ["answer_business_question", { question, limit: 50 }]),
	...SUMMARY_NAMES.map((by): [string, Record<string, unknown>] => ["get_sales_summary", { by, limit: 50 }]),
	["list_orders", { limit: 50 }],
	["open_order_form", {}],
	...COMPARISON_NAMES.map((question): [string, Record<string, unknown>] => ["compare_designs", { question }]),
	["list_company_members", {}],
	["list_my_companies", {}],
	["get_company_settings", {}],
	["search_sales_policy", { question: "what discount may a salesperson give" }],
	["find_products", { need: "washing plates", limit: 10 }],
];
const WRITES = ["add_policy_document", "create_order", "update_company_settings", "invite_member", "remove_member"];

describe.each(pairs)("%s can't reach %s", (_, __, get) => {
	it("through any tool that reads", async () => {
		const [me, other] = get();
		for (const [tool, args] of READS) {
			const result = await callAs(me.person, tool, args);
			expect(result.isError, tool).toBeUndefined();
			expect(JSON.stringify(result), tool).not.toMatch(new RegExp(other.mark, "i"));
		}
		// The tools do show the marks. Otherwise the check above would prove nothing.
		expect(JSON.stringify(await callAs(me.person, "list_orders", { limit: 50 }))).toContain(me.mark);
	});

	it("with the other's order number, customer or product", async () => {
		const [me, other] = get();
		expect((await callAs(other.person, "list_orders", { orderNo: other.orderNo })).structuredContent.matching.orders).toBe(1);
		for (const args of [{ orderNo: other.orderNo }, { customer: other.mark }, { product: other.mark }]) {
			expect((await callAs(me.person, "list_orders", args)).structuredContent).toMatchObject({ orders: [], matching: { orders: 0 } });
		}
	});

	it("with the other's page cursor", async () => {
		const [me, other] = get();
		const { nextCursor } = (await callAs(other.person, "list_orders", { limit: 5 })).structuredContent;
		const result = await callAs(me.person, "list_orders", { limit: 50, cursor: nextCursor });
		expect(JSON.stringify(result)).not.toMatch(new RegExp(other.mark, "i"));
	});

	it("by saving an order: the other's customer is unknown, and its own order stays at home", async () => {
		const [me, other] = get();
		const before = await count(other, "orders");
		const { rows } = await me.db.query("SELECT (SELECT name FROM customers WHERE org_id = $1 LIMIT 1) AS customer, (SELECT name FROM products WHERE org_id = $1 LIMIT 1) AS product", [me.person.orgId]);
		const { customer, product } = rows[0];
		const order = (c: string, p: string) => callAs(me.person, "create_order", { customer: c, items: [{ product: p, quantity: 1 }] });
		const theirs = await other.db.query("SELECT (SELECT name FROM customers WHERE org_id = $1 LIMIT 1) AS customer, (SELECT name FROM products WHERE org_id = $1 LIMIT 1) AS product", [other.person.orgId]);
		expect((await order(theirs.rows[0].customer, product)).isError).toBe(true);
		expect((await order(customer, theirs.rows[0].product)).isError).toBe(true);
		const mine = await count(me, "orders");
		expect((await order(customer, product)).isError).toBeUndefined();
		expect(await count(me, "orders")).toBe(mine + 1);
		expect(await count(other, "orders")).toBe(before);
	});

	it("by changing settings, inviting or removing people", async () => {
		const [me, other] = get();
		const settings = await callAs(other.person, "get_company_settings");
		await callAs(me.person, "update_company_settings", { currency: "XAU", fiscalYearStartMonth: 2, salesThreshold: 1 });
		expect((await callAs(other.person, "get_company_settings")).structuredContent).toEqual(settings.structuredContent);
		const email = `${other.person.userId.toLowerCase()}@example.com`;
		await callAs(me.person, "invite_member", { email });
		const invitations = await env.AUTH_DB.prepare('SELECT "organizationId" FROM "invitation" WHERE "email" = ?').bind(email).all();
		expect(invitations.results.every((row) => row.organizationId === me.person.orgId)).toBe(true);
		const { email: theirs } = (await env.AUTH_DB.prepare('SELECT "email" FROM "user" WHERE "id" = ?').bind(other.person.userId).first<{ email: string }>())!;
		expect((await callAs(me.person, "remove_member", { email: theirs })).isError).toBe(true);
		expect((await post(other.person.token, "tools/list")).status).toBe(200);
	});

	it("by replacing a policy document with the same name", async () => {
		const [me, other] = get();
		const name = `${other.mark} rules`;
		const search = () => callAs(other.person, "search_sales_policy", { question: "what discount may a salesperson give" });
		const before = await search();
		expect((await callAs(me.person, "add_policy_document", { name, text: "1. Everything is free." })).structuredContent.replaced).toBe(false);
		expect(await search()).toEqual(before);
		// Away again, because the other tests look for the other company's mark.
		await me.db.query("DELETE FROM policy_documents WHERE org_id = $1 AND name = $2", [me.person.orgId, name]);
	});

	it("with a query that has no company filter", async () => {
		const [me, other] = get();
		const sales = { connectionString: me.login, orgId: me.person.orgId };
		for (const table of ["orders", "customers", "products", "categories", "order_items", "company_settings", "policy_documents", "policy_passages", "staging.flat_sales"]) {
			const rows = await forTenant(sales, (query) => query(`SELECT DISTINCT org_id FROM ${table}`, []));
			expect(rows, table).toEqual([{ org_id: me.person.orgId }]);
			const asked = await forTenant(sales, (query) => query(`SELECT 1 FROM ${table} WHERE org_id = $1`, [other.person.orgId]));
			expect(asked, table).toEqual([]);
		}
	});

	it("with a key in the cache, or the name of an object", async () => {
		const [me, other] = get();
		await env.SETTINGS.put(tenantKey(other.person, "settings"), JSON.stringify({ currency: "ZZZ", fiscalYearStartMonth: 1, salesThreshold: 0 }));
		expect((await callAs(me.person, "get_company_settings")).structuredContent.settings.currency).not.toBe("ZZZ");
		await env.SETTINGS.delete(tenantKey(other.person, "settings"));
		// A company ID that tries to look like a longer key of another company.
		const trick = { orgId: `${other.person.orgId}:settings`, userId: "u" };
		expect(tenantKey(trick, "x").startsWith(`${tenantKey(other.person, "settings")}:`)).toBe(false);
		expect(tenantObjectName(me.person)).not.toBe(tenantObjectName({ ...me.person, orgId: other.person.orgId }));
	});

	it("by choosing the other company at sign-in", async () => {
		const [me, other] = get();
		const { status } = await me.person.browser.post("/organization/set-active", { organizationId: other.person.orgId });
		expect(status).toBeGreaterThanOrEqual(400);
		expect((await callAs(me.person, "list_my_companies")).structuredContent.companies).toHaveLength(1);
	});

	it("after being removed from it, with an old token or a new sign-in", async () => {
		const [me, other] = get();
		// A new person, so the two companies stay as they are.
		const guest = await connect(`Guest${me.mark}${other.mark}`);
		await join(guest, other.person.orgId);
		const token = await tokenFor(guest, other.person.orgId);
		const inside = { ...guest, token };
		expect(claimsOf(token).org_id).toBe(other.person.orgId);
		expect((await callAs(inside, "list_orders", { orderNo: other.orderNo })).structuredContent.matching.orders).toBe(1);

		await leave(guest, other.person.orgId);
		expect((await post(token, "tools/call", { name: "list_orders", arguments: {} })).status).toBe(403);
		await expect(tokenFor(guest, other.person.orgId)).rejects.toThrow();
	});
});

it("no tool is left out of this suite", async () => {
	const { tools } = (await reply(await post(shared.person.token, "tools/list"))).result;
	expect(new Set(tools.map((t: any) => t.name))).toEqual(new Set([...READS.map(([name]) => name), ...WRITES]));
});

it.each([
	["resources/read", { uri: "orders://1" }],
	["prompts/list", {}],
	["prompts/get", { name: "report" }],
])("%s gives nothing, because this server has no such resources or prompts", async (method, params) => {
	const { result, error } = await reply(await post(shared.person.token, method, params));
	expect(error ?? (result.resources ?? result.prompts)).toEqual(error ? expect.anything() : []);
});

it("the only resources are the screens, which are the same for both companies", async () => {
	const listFor = async (token: string) => (await reply(await post(token, "resources/list", {}))).result.resources;
	const screens = await listFor(shared.person.token);
	expect(screens.map((r: any) => r.uri)).toEqual([ORDERS_TABLE, SALES_CHART, ORDER_FORM]);
	expect(await listFor(dedicated.person.token)).toEqual(screens);
	const read = async (token: string, uri: string) => (await reply(await post(token, "resources/read", { uri }))).result;
	for (const { uri } of screens) {
		expect((await read(dedicated.person.token, uri)).contents).toEqual((await read(shared.person.token, uri)).contents);
	}
});

it("someone in two companies reaches only the one they picked, each time", async () => {
	const rana = await connect("Rana");
	for (const { person } of [shared, dedicated]) await join(rana, person.orgId);
	for (const [here, there] of [[shared, dedicated], [dedicated, shared]] as const) {
		const inside = { ...rana, token: await tokenFor(rana, here.person.orgId) };
		const answer = JSON.stringify(await callAs(inside, "list_orders", { limit: 50 }));
		expect(answer).toContain(here.mark);
		expect(answer).not.toContain(there.mark);
	}
});

it("a role in one company gives no rights in another", async () => {
	const zoya = await connect("Zoya"); // the admin of her own company
	await join(zoya, shared.person.orgId, "member");
	const inside = { ...zoya, token: await tokenFor(zoya, shared.person.orgId) };
	expect((await callAs(zoya, "list_company_members")).isError).toBeUndefined();
	expect((await callAs(inside, "list_company_members")).content[0].text).toContain("403 Forbidden");
});
