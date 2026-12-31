import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSettings, updateSettings } from "../src/settings.ts";
import { Browser, callAs, connect, createTables, exchange, join, makeEnterprise, ORIGIN, type Person, post, setRole, tokenFor } from "./helpers.ts";

const ALL = { currency: "PKR", fiscalYearStartMonth: 7, salesThreshold: 50_000 };

let shared: Client;
let own: Client;
let ali: Person;
let sara: Person; // has a database of her own

beforeAll(async () => {
	await createTables();
	[ali, sara] = [await connect("Ali"), await connect("Sara")];
	await makeEnterprise(sara.orgId);
	[shared, own] = [env.TEST_DATABASE_URL, env.TEST_RETAILER_URL].map((connectionString) => new Client({ connectionString })) as [Client, Client];
	for (const client of [shared, own]) {
		client.on("error", () => {});
		await client.connect();
	}
});
afterAll(() => Promise.all([shared.end(), own.end()]));

const verify = (person: Person) =>
	env.AUTH_DB.prepare('UPDATE "user" SET "emailVerified" = 1 WHERE "id" = ?').bind(person.userId).run();
const invitationId = async (email: string) =>
	(await env.AUTH_DB.prepare('SELECT "id" FROM "invitation" WHERE "email" = ? AND "status" = \'pending\'').bind(email).first<{ id: string }>())?.id;
const accept = async (person: Person, id: string | undefined) =>
	(await person.browser.post("/organization/accept-invitation", { invitationId: id })).status;

describe("company settings", () => {
	it("says there are none, and asks for all three the first time", async () => {
		const none = await callAs(ali, "get_company_settings");
		expect(none.structuredContent).toEqual({ settings: null });
		const part = await callAs(ali, "update_company_settings", { currency: "PKR" });
		expect(part.isError).toBe(true);
		expect(part.content[0].text).toContain("fiscalYearStartMonth, salesThreshold");
	});

	it("saves in the company's own database, and keeps what isn't given", async () => {
		await callAs(ali, "update_company_settings", ALL);
		await callAs(sara, "update_company_settings", { currency: "USD", fiscalYearStartMonth: 1, salesThreshold: 9 });
		const changed = await callAs(ali, "update_company_settings", { salesThreshold: 60_000 });
		expect(changed.structuredContent.settings).toEqual({ ...ALL, salesThreshold: 60_000 });
		const find = async (db: Client, org: string) => (await db.query("SELECT currency FROM company_settings WHERE org_id = $1", [org])).rows[0]?.currency;
		expect([await find(shared, ali.orgId), await find(shared, sara.orgId), await find(own, sara.orgId)]).toEqual(["PKR", undefined, "USD"]);
	});

	it("keeps a copy under the company's own key, and clears it on a change", async () => {
		const key = `org:${ali.orgId}:settings`;
		await callAs(ali, "get_company_settings");
		expect(await env.SETTINGS.get(key, "json")).toMatchObject({ currency: "PKR" });
		await callAs(ali, "update_company_settings", { currency: "AED" });
		expect(await env.SETTINGS.get(key)).toBeNull();
		expect((await callAs(ali, "get_company_settings")).structuredContent.settings.currency).toBe("AED");
		expect((await callAs(sara, "get_company_settings")).structuredContent.settings.currency).toBe("USD");
	});

	it("puts the currency beside the figures, in the text and in the structured part", async () => {
		const { copyDemoSales } = await import("../db/seed.ts");
		const boss = await connect("Tariq");
		await copyDemoSales(shared, boss.orgId);
		for (const [tool, args] of [
			["get_sales_summary", { by: "month" }],
			["answer_business_question", { question: "revenue_by_category" }],
			["list_orders", {}],
			["compare_designs", { question: "monthly_revenue" }],
			["create_order", { customer: "Karachi Foods", items: [{ product: "Basmati Rice 5kg", quantity: 1 }] }],
		] as const) {
			const result = await callAs(boss, tool, args);
			expect(result.structuredContent?.currency, tool).toBe("PKR");
			expect(result.content[0].text, tool).toContain("PKR");
		}
	});

	it("still works when the cache is down or holds something odd", async () => {
		const down = () => Promise.reject(new Error("KV is down"));
		const cache = { get: down, put: down, delete: down } as unknown as KVNamespace;
		const sales = { connectionString: env.HYPERDRIVE.connectionString, orgId: ali.orgId };
		expect(await getSettings(cache, sales)).toMatchObject({ currency: "AED" });
		expect(await updateSettings(cache, sales, { currency: "PKR" })).toMatchObject({ settings: { currency: "PKR" } });
		await env.SETTINGS.put(`org:${ali.orgId}:settings`, '{"currency":"nonsense"}');
		expect(await getSettings(env.SETTINGS, sales)).toMatchObject({ currency: "PKR" });
	});

	it.each([{}, { currency: "rupees" }, { fiscalYearStartMonth: 13 }, { salesThreshold: -1 }, { currency: "PKR", orgId: "x" }])(
		"refuses %j",
		async (args) => {
			const response = await post(ali.token, "tools/call", { name: "update_company_settings", arguments: args });
			expect(await response.text()).toMatch(/"isError":true|"error":/);
		},
	);
});

describe("people", () => {
	it("a member is refused by every admin tool, with a 403 message, and can read the settings", async () => {
		const bilal = await connect("Bilal");
		await setRole(bilal, "member");
		for (const [tool, args] of [
			["update_company_settings", ALL],
			["list_company_members", {}],
			["invite_member", { email: "x@example.com" }],
			["remove_member", { email: "x@example.com" }],
		] as const) {
			const result = await callAs(bilal, tool, args);
			expect(result.isError, tool).toBe(true);
			expect(result.content[0].text).toContain("403 Forbidden");
		}
		expect((await callAs(bilal, "get_company_settings")).isError).toBeUndefined();
	});

	it("an invitation is accepted only by its own address, and only when that is verified", async () => {
		const [hina, omar] = [await connect("Hina"), await connect("Omar")];
		const invited = await callAs(ali, "invite_member", { email: "Hina@Example.com" });
		expect(invited.structuredContent).toMatchObject({ email: "hina@example.com", role: "member", link: `${ORIGIN}/invitations` });
		const id = await invitationId("hina@example.com");

		await verify(omar);
		expect(await accept(omar, id)).toBeGreaterThanOrEqual(400);
		expect(await accept(hina, id)).toBeGreaterThanOrEqual(400);
		const unverified = await hina.browser.request("/invitations");
		expect(unverified.status).toBe(403);
		expect(await unverified.text()).not.toContain("Ali");

		await verify(hina);
		expect(await (await hina.browser.request("/invitations")).text()).toContain(id!);
		expect(await accept(hina, id)).toBe(200);
		// The connection she already has still speaks for her own company only.
		const { companies } = (await callAs(hina, "list_my_companies")).structuredContent;
		expect(companies).toHaveLength(2);
		expect(companies.filter((c: any) => c.current)).toEqual([{ name: "Hina's company", role: "admin", current: true }]);
	});

	it("asks someone who isn't signed in to sign in first", async () => {
		expect(await (await new Browser().request("/invitations")).text()).toContain("/sign-in?invitations");
	});

	it("a second invitation replaces the first, and removing cancels it", async () => {
		const noor = await connect("Noor");
		await verify(noor);
		await callAs(ali, "invite_member", { email: "noor@example.com" });
		const first = await invitationId("noor@example.com");
		await callAs(ali, "invite_member", { email: "noor@example.com", role: "admin" });
		const second = await invitationId("noor@example.com");
		expect(second).not.toBe(first);
		expect(await accept(noor, first)).toBeGreaterThanOrEqual(400);
		expect((await callAs(ali, "remove_member", { email: "noor@example.com" })).structuredContent.removed).toBe("invitation");
		expect(await accept(noor, second)).toBeGreaterThanOrEqual(400);
	});

	it("a removed member loses access on the next call, and their app can't renew", async () => {
		const kamran = await connect("Kamran");
		await join(ali, kamran.orgId, "admin");
		await setRole(kamran, "member");
		// Ali's token speaks for his own company, so from there he can't remove Kamran.
		expect((await callAs(ali, "remove_member", { email: "kamran@example.com" })).isError).toBe(true);
		expect((await post(kamran.token, "tools/list")).status).toBe(200);

		// Ali signs in again and chooses Kamran's company. Now his token speaks for it.
		const token = await tokenFor(ali, kamran.orgId);
		expect((await callAs({ ...ali, token }, "remove_member", { email: "kamran@example.com" })).structuredContent.removed).toBe("member");
		expect((await post(kamran.token, "tools/list")).status).toBe(403);
		const left = await env.AUTH_DB.prepare('SELECT count(*) AS n FROM "oauthRefreshToken" WHERE "userId" = ?').bind(kamran.userId).first<{ n: number }>();
		expect(left!.n).toBe(0);
		const refreshed = await exchange({ grant_type: "refresh_token", client_id: kamran.clientId, refresh_token: kamran.refreshToken, resource: `${ORIGIN}/mcp` });
		expect(refreshed.status).toBe(400);
	});

	it("an admin can't remove themselves, or someone who isn't there", async () => {
		expect((await callAs(ali, "remove_member", { email: "ali@example.com" })).content[0].text).toContain("can't remove yourself");
		expect((await callAs(ali, "remove_member", { email: "sara@example.com" })).content[0].text).toContain("Nobody in your company");
	});

	it("a member can't read the open invitations from the sign-in addresses", async () => {
		expect((await ali.browser.request(`/api/auth/organization/list-invitations?organizationId=${ali.orgId}`)).status).toBe(404);
	});
});
