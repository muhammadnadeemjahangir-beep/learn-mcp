import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { copyDemoSales } from "../db/seed.ts";
import { makeEnvelope, TenantEnvelope, tenantKey, tenantObjectName } from "../src/names.ts";
import { databaseFor } from "../src/router.ts";
import { resolveTenant } from "../src/tenant.ts";
import { addSecretSales } from "./fixtures.ts";
import { callAs, connect, createTables, join, leave, makeEnterprise, type Person, post, reply, setRole } from "./helpers.ts";

let shared: Client; // both skip row-level security, to look behind the tools
let own: Client;
let ali: Person; // a small distributor, in the shared tables
let sara: Person; // the retailer, with a database of its own

beforeAll(async () => {
	await createTables();
	[ali, sara] = [await connect("Ali"), await connect("Sara")];
	await makeEnterprise(sara.orgId);
	[shared, own] = [env.TEST_DATABASE_URL, env.TEST_RETAILER_URL].map((connectionString) => new Client({ connectionString })) as [Client, Client];
	for (const client of [shared, own]) {
		client.on("error", (error) => console.log("Test connection closed:", error.message));
		await client.connect();
	}
	await copyDemoSales(shared, ali.orgId);
	await copyDemoSales(own, "just_for_ids");
	await addSecretSales(own, sara.orgId, "just_for_ids");
});
afterAll(() => Promise.all([shared.end(), own.end()]));

describe("one tenant context for each request", () => {
	it("has the company, person, role and tier", async () => {
		expect(await resolveTenant(env.AUTH_DB, ali)).toEqual({
			ctx: { orgId: ali.orgId, userId: ali.userId, role: "admin", tier: "shared" },
			database: null,
		});
		expect((await resolveTenant(env.AUTH_DB, sara))!.ctx.tier).toBe("enterprise");
	});

	it("is null for a company the person doesn't belong to", async () => {
		expect(await resolveTenant(env.AUTH_DB, { orgId: sara.orgId, userId: ali.userId })).toBeNull();
	});

	it("a removed member's token, still valid, is refused on the next call", async () => {
		const omar = await connect("Omar");
		expect((await post(omar.token, "tools/list")).status).toBe(200);
		await leave(omar, omar.orgId);
		expect((await post(omar.token, "tools/call", { name: "list_orders", arguments: {} })).status).toBe(403);
	});

	it("a demoted admin can't use an admin tool on the next call, and still reads sales", async () => {
		const hina = await connect("Hina");
		expect((await callAs(hina, "list_company_members")).isError).toBeUndefined();
		await setRole(hina, "member");
		expect((await callAs(hina, "list_company_members")).content[0].text).toContain("403 Forbidden");
		expect((await callAs(hina, "describe_schema")).isError).toBeUndefined();
	});

	it("a tool argument that names another company changes nothing", async () => {
		const normal = await callAs(ali, "list_orders", { limit: 5 });
		const args = { limit: 5, org_id: sara.orgId, orgId: sara.orgId, user_id: sara.userId, tier: "enterprise" };
		const { result, error } = await reply(await post(ali.token, "tools/call", { name: "list_orders", arguments: args }));
		// Ignored or refused are both fine. An answer from the other company isn't.
		if (!error && !result.isError) expect(result.structuredContent).toEqual(normal.structuredContent);
	});

	it("no tool has an input for a company or a user", async () => {
		const { tools } = (await reply(await post(ali.token, "tools/list"))).result;
		const names = (schema: any): string[] =>
			schema && typeof schema === "object"
				? [...Object.keys(schema.properties ?? {}), ...Object.values(schema).flatMap(names)]
				: [];
		expect(tools.length).toBeGreaterThan(6);
		for (const tool of tools) {
			expect(names(tool.inputSchema).filter((n) => /org|compan|tenant|user|tier/i.test(n)), tool.name).toEqual([]);
		}
	});
});

describe("the tenant router", () => {
	it("sends each company to its own database", async () => {
		expect((await callAs(ali, "list_orders")).structuredContent.matching.orders).toBe(123);
		const result = await callAs(sara, "list_orders");
		expect(result.structuredContent.orders.map((o: any) => o.orderNo)).toEqual(["SECRET-1"]);
		// Sara's order isn't in the shared database at all.
		expect((await shared.query("SELECT 1 FROM orders WHERE org_id = $1", [sara.orgId])).rowCount).toBe(0);
	});

	it("saves an enterprise company's order in its own database only", async () => {
		const result = await callAs(sara, "create_order", { customer: "Sara Secret Shop", items: [{ product: "Secret Sauce", quantity: 2 }] });
		expect(result.isError).toBeUndefined();
		const find = async (db: Client) =>
			(await db.query("SELECT org_id FROM orders WHERE order_no = $1 AND org_id = $2", [result.structuredContent.orderNo, sara.orgId])).rowCount;
		expect([await find(own), await find(shared)]).toEqual([1, 0]);
	});

	it("keeps row-level security on in the dedicated database too", async () => {
		const client = new Client({ connectionString: env.HYPERDRIVE_RETAILER.connectionString });
		client.on("error", () => {});
		await client.connect();
		try {
			expect((await client.query("SELECT 1 FROM orders")).rowCount).toBe(0);
		} finally {
			await client.end();
		}
	});

	it.each(["HYPERDRIVE_NOT_THERE", "HYPERDRIVE", "AUTH_DB", "BETTER_AUTH_SECRET"])(
		"refuses the wrong binding name %s, and never uses the shared database instead",
		(database) => {
			const ctx = { orgId: "o", userId: "u", role: "admin", tier: "enterprise" } as const;
			expect(() => databaseFor({ ctx, database }, env)).toThrow("no working database");
		},
	);

	it("answers 503 when a company isn't set up right, without details", async () => {
		const zain = await connect("Zain");
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			await makeEnterprise(zain.orgId, "HYPERDRIVE_NOT_THERE");
			const wrong = await post(zain.token, "tools/list");
			expect(wrong.status).toBe(503);
			expect(await wrong.text()).not.toContain("HYPERDRIVE");
			await env.AUTH_DB.prepare('DELETE FROM "tenant" WHERE "orgId" = ?').bind(zain.orgId).run();
			expect((await post(zain.token, "tools/list")).status).toBe(503);
		} finally {
			log.mockRestore();
		}
	});

	it("the table refuses an enterprise company with no database", async () => {
		await expect(
			env.AUTH_DB.prepare('UPDATE "tenant" SET "tier" = \'enterprise\' WHERE "orgId" = ?').bind(ali.orgId).run(),
		).rejects.toThrow("CHECK");
	});

	it("someone in both kinds of company reaches only the one in the token", async () => {
		await join(ali, sara.orgId);
		try {
			expect(JSON.stringify(await callAs(ali, "list_orders", { limit: 50 }))).not.toMatch(/secret/i);
		} finally {
			await leave(ali, sara.orgId);
		}
	});
});

describe("tenant names", () => {
	const a = { orgId: "acme", userId: "u1" };

	it("start with the company", () => {
		expect(tenantKey(a, "settings")).toBe("org:acme:settings");
		expect(tenantObjectName(a)).toBe("org:acme:user:u1");
		expect(tenantObjectName(a, "company")).toBe("org:acme");
	});

	it("can't be made to look like another company's", () => {
		expect(tenantKey({ orgId: "acme:user" }, "x")).not.toBe(tenantKey({ orgId: "acme" }, "user", "x"));
		expect(tenantKey(a, "a:b")).not.toBe(tenantKey(a, "a", "b"));
		expect(() => tenantKey({ orgId: "" }, "settings")).toThrow("empty");
		expect(() => tenantObjectName({ orgId: "acme", userId: "" })).toThrow("empty");
	});

	it("an envelope carries who and which company, and no role", () => {
		const envelope = makeEnvelope({ ...a, role: "admin", tier: "shared" } as typeof a, "r1");
		expect(envelope).toEqual({ ...a, requestId: "r1" });
		expect(TenantEnvelope.safeParse(envelope).success).toBe(true);
		expect(TenantEnvelope.safeParse({ ...envelope, orgId: "" }).success).toBe(false);
		expect(TenantEnvelope.safeParse({ ...envelope, role: "admin" }).success).toBe(false);
	});
});
