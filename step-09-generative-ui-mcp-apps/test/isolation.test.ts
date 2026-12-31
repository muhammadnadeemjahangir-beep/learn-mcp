import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyDemoSales } from "../db/seed.ts";
import { forTenant } from "../src/db.ts";
import { COMPARISON_NAMES, QUESTION_NAMES, SUMMARY_NAMES } from "../src/sales.ts";
import { createServer } from "../src/server.ts";
import { addMarkedMeaning, addSecretSales } from "./fixtures.ts";
import { callAs, connect, createTables, type Person, post, reply, services } from "./helpers.ts";
import { queryProblems, tableProblems, type ToolCall, toolProblems } from "./matrix.ts";

const SERVER = env.HYPERDRIVE.connectionString; // sales_connector, as the Worker logs in
const BYPASS = env.TEST_DATABASE_URL; // skips row-level security

let admin: Client; // skips row-level security, to prepare rows and plant bugs
let owner: Client; // owns the tables, and FORCE makes it obey the policies
let server: Client;
let ali: Person;
let sara: Person;

beforeAll(async () => {
	await createTables();
	[ali, sara] = [await connect("Ali"), await connect("Sara")];
	[admin, owner, server] = [BYPASS, env.TEST_OWNER_URL, SERVER].map((connectionString) => new Client({ connectionString })) as [Client, Client, Client];
	for (const client of [admin, owner, server]) {
		client.on("error", (error) => console.log("Test connection closed:", error.message));
		await client.connect();
	}
	await copyDemoSales(admin, ali.orgId);
	await addMarkedMeaning(admin, ali.orgId, "Own");
	await addSecretSales(admin, sara.orgId, ali.orgId);
});
afterAll(() => Promise.all([admin.end(), owner.end(), server.end()]));

// Runs a real tool as Ali, with whichever database login the check asks for.
const tool = (name: string, args: Record<string, unknown> = {}): ToolCall => ({
	name: `${name} ${JSON.stringify(args)}`,
	run: async (connectionString) => {
		const handler = createMcpHandler(() =>
			createServer({ userId: ali.userId, orgId: ali.orgId, role: "admin", tier: "shared" }, services({ connectionString, orgId: ali.orgId })),
		);
		const response = await post(null, "tools/call", { name, arguments: args }, (request) => handler.fetch(request));
		const { result } = await reply(response);
		// The order form gets a new random ID each time. It is the one part of an answer that
		// may differ between two logins, so it is taken out before the answers are compared.
		if (result.structuredContent?.requestId) result.structuredContent.requestId = "(random)";
		return { text: JSON.stringify(result), failed: Boolean(result.isError) };
	},
});

const calls: ToolCall[] = [
	tool("describe_schema"),
	...QUESTION_NAMES.map((question) => tool("answer_business_question", { question, limit: 50 })),
	...SUMMARY_NAMES.map((by) => tool("get_sales_summary", { by, limit: 50 })),
	tool("list_orders", { limit: 50 }),
	tool("list_orders", { customer: "karachi", product: "rice" }),
	tool("open_order_form"),
	...COMPARISON_NAMES.map((question) => tool("compare_designs", { question })),
	tool("list_company_members"),
	tool("list_my_companies"),
	tool("get_company_settings"),
	tool("search_sales_policy", { question: "what discount may a salesperson give" }),
	tool("find_products", { need: "washing plates", limit: 10 }),
];

describe("one company never reaches another's data", () => {
	it("through any table, as the server's role", async () => {
		expect(await tableProblems(server, ali.orgId, sara.orgId)).toEqual([]);
	});

	it("through any table, as the owner, who may change and delete rows", async () => {
		expect(await tableProblems(owner, ali.orgId, sara.orgId)).toEqual([]);
	});

	it("while the owner, who obeys the policies too, copies the demo sales into a new company", async () => {
		expect(await copyDemoSales(owner, "a_new_company")).toBe(123);
		const { rows } = await admin.query("SELECT sum(quantity * unit_price)::float8 AS amount, count(*)::int AS lines FROM order_items WHERE org_id = ANY($1) GROUP BY org_id", [["a_new_company", "demo_company"]]);
		expect(rows).toHaveLength(2);
		expect(rows[0]).toEqual(rows[1]);
	});

	it("through any tool (the data matrix)", async () => {
		expect(await toolProblems(calls, SERVER)).toEqual([]);
	});

	it("through any query, even without row-level security (the query check)", async () => {
		expect(await queryProblems(calls, SERVER, BYPASS)).toEqual([]);
	});

	it("tries every tool: a new one must be added to the matrix", async () => {
		const { tools } = (await reply(await post(ali.token, "tools/list"))).result;
		const tried = new Set([...calls.map((c) => c.name.split(" ")[0]), "add_policy_document", "create_order", "update_company_settings", "invite_member", "remove_member"]);
		expect(new Set(tools.map((t: any) => t.name))).toEqual(tried);
	});

	it.each([["the server's login", SERVER], ["a login that skips row-level security", BYPASS]])(
		"when create_order is asked for its customer or product, with %s: the same words as for one that doesn't exist",
		async (_, login) => {
			const create = async (customer: string, product: string) =>
				(await tool("create_order", { customer, items: [{ product, quantity: 1 }] }).run(login)).text
					.replaceAll(customer, "CUSTOMER")
					.replaceAll(product, "PRODUCT");
			expect(await create("Sara Secret Shop", "Basmati Rice 5kg")).toBe(await create("Nobody At All", "Basmati Rice 5kg"));
			expect(await create("Karachi Foods", "Secret Sauce")).toBe(await create("Karachi Foods", "No Such Thing"));
		},
	);

	it("on a connection that another company just used", async () => {
		await server.query("BEGIN");
		await server.query("SELECT set_config('app.tenant_id', $1, true)", [ali.orgId]);
		expect((await server.query("SELECT 1 FROM orders")).rowCount).toBe(123);
		await server.query("COMMIT");
		expect((await server.query("SELECT 1 FROM orders")).rowCount).toBe(0);
	});
});

describe("nothing goes around the policies", () => {
	it("no function, view or materialized view does that the server's role can use", async () => {
		const { rows } = await admin.query(`SELECT 'function ' || p.oid::regprocedure AS name
			FROM pg_proc AS p WHERE p.prosecdef AND p.pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
				AND has_function_privilege('sales_connector', p.oid, 'EXECUTE')
			UNION ALL
			SELECT 'view ' || t.oid::regclass FROM pg_class AS t
			WHERE t.relkind IN ('v', 'm') AND t.relnamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
				AND has_table_privilege('sales_connector', t.oid, 'SELECT')
				AND (t.relkind = 'm' OR NOT coalesce('security_invoker=true' = ANY(t.reloptions), false))`);
		expect(rows).toEqual([]);
	});

	it.each(["customers", "categories", "products", "orders", "order_items", "company_settings", "policy_documents", "policy_passages", "staging.flat_sales"])(
		"neither role can TRUNCATE %s",
		async (table) => {
			for (const client of [server, owner]) {
				await expect(client.query(`TRUNCATE ${table} CASCADE`)).rejects.toThrow("permission denied");
			}
		},
	);

	it("keeps rows out of the log when a query fails", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			await admin.query("ALTER TABLE order_items ADD CONSTRAINT planted CHECK (quantity <> 777)");
			const result = await callAs(ali, "create_order", { customer: "Karachi Foods", items: [{ product: "Basmati Rice 5kg", quantity: 777 }] });
			expect(result.isError).toBe(true);
			expect(JSON.stringify(result)).not.toMatch(/planted|777/);
			expect(log.mock.calls.flat().join(" ")).toContain("23514 planted");
			expect(log.mock.calls.flat().join(" ")).not.toMatch(/777|Karachi|Basmati/);
		} finally {
			log.mockRestore();
			await admin.query("ALTER TABLE order_items DROP CONSTRAINT planted");
		}
	});
});

// A check that never fails proves nothing. So each bug is planted here on purpose,
// and the test says which check must notice it.
describe("planted bugs", () => {
	it("1. a policy that lets anybody write: the matrix catches it", async () => {
		await admin.query("ALTER POLICY same_company ON orders WITH CHECK (true)");
		try {
			for (const client of [server, owner]) {
				expect(await tableProblems(client, ali.orgId, sara.orgId)).toEqual([
					"public.orders: INSERT for another company isn't refused by row-level security",
				]);
			}
		} finally {
			await admin.query("ALTER POLICY same_company ON orders WITH CHECK (org_id = current_setting('app.tenant_id', true))");
		}
	});

	it("2. a query outside forTenant: the matrix catches it, because the tool finds nothing", async () => {
		const outside: ToolCall = {
			name: "planted",
			run: async (connectionString) => {
				const client = new Client({ connectionString });
				client.on("error", () => {});
				await client.connect();
				const { rows } = await client.query("SELECT order_no FROM orders WHERE org_id = $1", [ali.orgId]);
				await client.end();
				return { text: JSON.stringify(rows), failed: rows.length === 0 };
			},
		};
		expect(await toolProblems([outside], SERVER)).toEqual(["planted: doesn't get its own company's data"]);
	});

	it("3. a query with no company filter: the matrix can't catch it, and the query check does", async () => {
		const noFilter: ToolCall = {
			name: "planted",
			run: async (connectionString) => {
				const rows = await forTenant({ connectionString, orgId: ali.orgId }, (query) =>
					query("SELECT order_no FROM orders ORDER BY org_id, order_id", []),
				);
				return { text: JSON.stringify(rows), failed: rows.length === 0 };
			},
		};
		expect(await toolProblems([noFilter], SERVER)).toEqual([]);
		expect(await queryProblems([noFilter], SERVER, BYPASS)).toEqual(["planted: a query has no filter for the company"]);
	});

	it("4. a search that shows every company's passages: the matrix catches it", async () => {
		await admin.query("ALTER POLICY same_company ON policy_passages USING (true)");
		try {
			expect(await tableProblems(server, ali.orgId, sara.orgId)).toContain("public.policy_passages: reads another company's rows");
		} finally {
			await admin.query("ALTER POLICY same_company ON policy_passages USING (org_id = current_setting('app.tenant_id', true))");
		}
	});
});
