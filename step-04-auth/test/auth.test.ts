import { env, exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuth } from "../src/auth.ts";
import { fetchClientMetadata, isMetadataUrlAllowed } from "../src/client-metadata.ts";
import { ensureCompany, findRole } from "../src/tenant.ts";
import {
	approve,
	Browser,
	callAs,
	claimsOf,
	connect,
	createTables,
	exchange,
	join,
	leave,
	ORIGIN,
	type Person,
	post,
	register,
	reply,
	setRole,
	startSignIn,
} from "./helpers.ts";

let ali: Person;
let sara: Person;

beforeAll(async () => {
	await createTables();
	ali = await connect("Ali");
	sara = await connect("Sara");
});

const save = async (person: Person, title: string) =>
	(await callAs(person, "create_note", { title, text: `Secret of ${title}` })).structuredContent;

describe("the door", () => {
	it("answers 401 without a token, and says where to sign in", async () => {
		const response = await post(null, "tools/list");
		expect(response.status).toBe(401);
		const challenge = response.headers.get("www-authenticate")!;
		const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge)![1]!;
		const metadata = (await (await exports.default.fetch(metadataUrl)).json()) as any;
		expect(metadata.resource).toBe(`${ORIGIN}/mcp`);

		const issuer = new URL(metadata.authorization_servers[0]);
		const server = (await (
			await exports.default.fetch(
				`${issuer.origin}/.well-known/oauth-authorization-server${issuer.pathname}`,
			)
		).json()) as any;
		expect(server).toMatchObject({
			client_id_metadata_document_supported: true,
			code_challenge_methods_supported: ["S256"],
			registration_endpoint: expect.any(String),
		});
	});

	it("refuses a token that was changed", async () => {
		const [head, body, signature] = ali.token.split(".");
		const claims = { ...claimsOf(ali.token), org_id: sara.orgId };
		const forged = `${head}.${btoa(JSON.stringify(claims)).replaceAll("=", "")}.${signature}`;
		expect(body).toBeDefined();
		expect((await post(forged, "tools/list")).status).toBe(401);
	});

	it.each([
		["another server", { aud: "https://other.example/mcp" }],
		["the past", { exp: 1_700_000_000 }],
		["another issuer", { iss: "https://other.example" }],
	])("refuses a correctly signed token made for %s", async (_, change) => {
		const auth = createAuth({
			db: env.AUTH_DB,
			secret: env.BETTER_AUTH_SECRET,
			origin: ORIGIN,
		});
		const sign = async (payload: Record<string, unknown>) =>
			(await auth.api.signJWT({ body: { payload } })).token;
		// The same signing with nothing changed is accepted, so the change is what fails.
		expect((await post(await sign(claimsOf(ali.token)), "tools/list")).status).toBe(200);
		const token = await sign({ ...claimsOf(ali.token), ...change });
		expect((await post(token, "tools/list")).status).toBe(401);
	});

	it("doesn't let other websites read replies", async () => {
		const response = await post(ali.token, "tools/list");
		expect(response.headers.get("access-control-allow-origin")).toBeNull();
	});
});

describe("notes stay with their owner", () => {
	it("keeps each note under its company and user", async () => {
		const { id } = await save(ali, "Karachi Foods");
		const key = `org:${ali.orgId}:user:${ali.userId}:note:${id}`;
		expect(await env.NOTES.get(key, "json")).toMatchObject({ title: "Karachi Foods" });
	});

	it("one company can't list, read or delete another's note", async () => {
		const { id } = await save(ali, "Lahore Traders");
		await save(sara, "Sara's own");
		const { notes } = (await callAs(sara, "list_notes")).structuredContent;
		expect(notes.map((n: { title: string }) => n.title)).toEqual(["Sara's own"]);
		// Ali's note and a note that never existed get the same answer.
		for (const tool of ["get_note", "delete_note"]) {
			for (const noteId of [id, "note_000000000000000"]) {
				const answer = await callAs(sara, tool, { id: noteId });
				expect(answer.isError).toBe(true);
				expect(answer.content).toEqual([{ type: "text", text: "Record not found" }]);
			}
		}
		const resource = await reply(await post(sara.token, "resources/read", { uri: `note://${id}` }));
		expect(resource.error.message).toContain("not found");
		const listed = await reply(await post(sara.token, "resources/list"));
		expect(JSON.stringify(listed.result)).not.toContain(id);
		// Still there for its owner.
		expect((await callAs(ali, "get_note", { id })).structuredContent.id).toBe(id);
	});

	it("colleagues in one company can't read each other's notes", async () => {
		const bilal = await connect("Bilal");
		await join(bilal, ali.orgId);
		const { id } = await save(ali, "Private to Ali");
		const token = await tokenFor(bilal, ali.orgId);
		expect(claimsOf(token).org_id).toBe(ali.orgId);
		const inAlis = { ...bilal, token };
		expect((await callAs(inAlis, "get_note", { id })).isError).toBe(true);
		expect((await callAs(inAlis, "list_notes")).structuredContent.notes).toEqual([]);
	});

	it("a page cursor from someone else's list shows none of their notes", async () => {
		await save(ali, "Page one");
		await save(ali, "Page two");
		const { nextCursor } = (await callAs(ali, "list_notes", { limit: 1 })).structuredContent;
		expect(nextCursor).toBeDefined();
		const result = await callAs(sara, "list_notes", { limit: 50, cursor: nextCursor });
		expect(JSON.stringify(result)).not.toContain("Page");
	});

	it("ignores a company or user ID sent as a tool input", async () => {
		await save(ali, "Not for Sara");
		const result = await callAs(sara, "list_notes", { orgId: ali.orgId, userId: ali.userId });
		expect(JSON.stringify(result)).not.toContain("Not for Sara");
	});
});

// Signs in again and picks a company on the company page.
async function tokenFor(person: Person, orgId: string) {
	const { verifier, url } = await startSignIn(person.browser, person.clientId);
	expect(url.pathname).toBe("/select-company");
	const picked = await person.browser.post("/organization/set-active", { organizationId: orgId });
	expect(picked.status).toBe(200);
	const { data } = await person.browser.post("/oauth2/continue", {
		postLogin: true,
		oauth_query: url.search.slice(1),
	});
	const next = new URL(data.url, ORIGIN);
	expect(next.pathname).toBe("/consent");
	return (
		await approve(person.browser, person.clientId, verifier, next.search.slice(1))
	).token;
}

describe("companies and roles", () => {
	it("a new person is the admin of their own company", async () => {
		const result = await callAs(ali, "list_company_members");
		expect(result.structuredContent.members).toContainEqual({
			name: "Ali",
			email: "ali@example.com",
			role: "admin",
		});
		expect(JSON.stringify(result)).not.toContain("sara@example.com");
	});

	it("refuses a member, from the next call after a demotion", async () => {
		const hina = await connect("Hina");
		expect((await callAs(hina, "list_company_members")).isError).toBeUndefined();
		await setRole(hina, "member");
		const result = await callAs(hina, "list_company_members");
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("403 Forbidden");
	});

	it("shuts out a removed person at once, and refuses their refresh", async () => {
		const omar = await connect("Omar");
		await leave(omar, omar.orgId);
		expect((await post(omar.token, "tools/list")).status).toBe(403);
		const refreshed = await exchange({
			grant_type: "refresh_token",
			client_id: omar.clientId,
			refresh_token: omar.refreshToken,
			resource: `${ORIGIN}/mcp`,
		});
		expect(refreshed.status).toBe(400);
		expect(refreshed.data.access_token).toBeUndefined();
	});

	it("doesn't give a removed person their old company back when they sign in again", async () => {
		const nida = await connect("Nida");
		await leave(nida, nida.orgId);
		// A new browser, so this is a new sign-in and not the old one carrying on.
		const browser = new Browser();
		const { url } = await startSignIn(browser, nida.clientId);
		const { data } = await browser.post("/sign-in/email", {
			email: "nida@example.com",
			password: "a long test password",
			oauth_query: url.search.slice(1),
		});
		expect(await findRole(env.AUTH_DB, nida.userId, nida.orgId)).toBeNull();

		const next = new URL(data.url, ORIGIN);
		expect(next.pathname).toBe("/select-company");
		const response = await browser.request(next.pathname + next.search);
		expect(response.status).toBe(403);
		expect(await response.text()).toContain("don't belong to a company");
		// Skipping the page doesn't help: no company, so no code for a token.
		const skipped = await browser.post("/oauth2/continue", {
			postLogin: true,
			oauth_query: next.search.slice(1),
		});
		expect(JSON.stringify(skipped.data)).not.toContain("code=");
	});

	it("two sign-ins at the same moment make one company, with its admin", async () => {
		const now = new Date().toISOString();
		await env.AUTH_DB.prepare(
			'INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 0, ?, ?)',
		)
			.bind("twice", "Twice", "twice@example.com", now, now)
			.run();
		const both = await Promise.all([1, 2].map(() => ensureCompany(env.AUTH_DB, "twice")));
		expect(both).toEqual(["personal_twice", "personal_twice"]);
		expect(await findRole(env.AUTH_DB, "twice", "personal_twice")).toBe("admin");
	});

	it("a member can't get the member list from the sign-in addresses either", async () => {
		const kamran = await connect("Kamran");
		await join(kamran, ali.orgId);
		await tokenFor(kamran, ali.orgId);
		for (const path of ["list-members", "get-full-organization"]) {
			const response = await kamran.browser.request(
				`/api/auth/organization/${path}?organizationId=${ali.orgId}`,
			);
			expect(response.status).toBe(404);
			expect(await response.text()).not.toContain("ali@example.com");
		}
	});

	it("refuses to pick a company the person doesn't belong to", async () => {
		const outsider = await connect("Usman");
		const { status } = await outsider.browser.post("/organization/set-active", {
			organizationId: ali.orgId,
		});
		expect(status).toBeGreaterThanOrEqual(400);
	});

	it("a refreshed token keeps the company, and the old refresh token stops working", async () => {
		const zara = await connect("Zara");
		const refresh = () =>
			exchange({
				grant_type: "refresh_token",
				client_id: zara.clientId,
				refresh_token: zara.refreshToken,
				resource: `${ORIGIN}/mcp`,
			});
		const first = await refresh();
		expect(claimsOf(first.data.access_token).org_id).toBe(zara.orgId);
		expect((await refresh()).status).toBe(400);
	});
});

describe("signing in", () => {
	it("refuses a return address the app didn't register", async () => {
		const { url } = await startSignIn(new Browser(), await register(), "https://evil.example/cb");
		expect(url.host).not.toBe("evil.example");
		expect(url.pathname).not.toBe("/sign-in");
	});

	it("shows the consent page with the app's name escaped, and refuses a changed link", async () => {
		const { url } = await startSignIn(sara.browser, await register());
		expect(url.pathname).toBe("/consent");
		const response = await sara.browser.request(url.pathname + url.search);
		const html = await response.text();
		expect(html).toContain("app.example");
		expect(html).not.toContain("<b>app</b>");
		expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");

		url.searchParams.set("redirect_uri", "https://evil.example/cb");
		expect((await sara.browser.request(url.pathname + url.search)).status).toBe(400);
	});

	it("slows down password guessing", async () => {
		const guesser = new Browser();
		const statuses = [];
		for (let i = 0; i < 5; i++) {
			const guess = { email: "ali@example.com", password: `wrong password ${i}` };
			statuses.push((await guesser.post("/sign-in/email", guess)).status);
		}
		expect(statuses[0]).toBe(401);
		expect(statuses.at(-1)).toBe(429);
	});

	it("won't start without a real secret", () => {
		expect(() => createAuth({ db: env.AUTH_DB, secret: "", origin: ORIGIN })).toThrow("SECRET");
	});
});

describe("client metadata documents", () => {
	const DOCUMENT = "https://chatgpt.com/oauth/client.json";
	afterEach(() => vi.unstubAllGlobals());

	it.each([301, 302, 303, 307, 308])("refuses a %i redirect", async (status) => {
		const headers = { Location: "https://evil.example/" };
		vi.stubGlobal("fetch", async () => new Response(null, { status, headers }));
		await expect(fetchClientMetadata(DOCUMENT, {})).rejects.toThrow("redirect");
	});

	it("lets 304 Not Modified through, and passes If-None-Match on", async () => {
		const fetcher = vi.fn(async (_: Request) => new Response(null, { status: 304 }));
		vi.stubGlobal("fetch", fetcher);
		const init = { headers: { "If-None-Match": '"v1"' } };
		expect((await fetchClientMetadata(DOCUMENT, init)).status).toBe(304);
		expect(fetcher.mock.calls[0]![0].headers.get("if-none-match")).toBe('"v1"');
		expect(fetcher.mock.calls[0]![0].redirect).toBe("manual");
	});

	it.each([
		["https://chatgpt.com/oauth/client.json", true],
		["https://claude.ai/oauth/client", true],
		["http://claude.ai/oauth/client", false],
		["https://claude.ai:8443/oauth/client", false],
		["https://claude.ai.evil.example/client", false],
		["https://127.0.0.1/client", false],
		["not an address", false],
	])("%s allowed: %s", (address, allowed) => {
		expect(isMetadataUrlAllowed(address)).toBe(allowed);
	});
});
