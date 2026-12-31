import { env, exports } from "cloudflare:workers";
import { createAuth } from "../src/auth.ts";
import type { SalesDatabase } from "../src/db.ts";
import type { Services } from "../src/server.ts";
import { testEmbedder } from "../src/test-embedder.ts";

export const ORIGIN = "http://localhost";
const REDIRECT_URI = "https://app.example/callback";

type Send = (request: Request) => Promise<Response>;

export async function createTables() {
	const files = import.meta.glob<string>("../migrations/*.sql", {
		query: "?raw",
		import: "default",
		eager: true,
	});
	for (const [, sql] of Object.entries(files).sort()) {
		const statements = sql.split(";").filter((s) => s.trim());
		await env.AUTH_DB.batch(statements.map((s) => env.AUTH_DB.prepare(s)));
	}
}

const base64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

let ip = 0;

// Plays the browser: keeps cookies, and has its own address for the rate limit.
export class Browser {
	#cookies = new Map<string, string>();
	#ip = `203.0.113.${++ip}`;

	async request(path: string, body?: unknown): Promise<Response> {
		const response = await exports.default.fetch(
			new Request(new URL(path, ORIGIN), {
				method: body === undefined ? "GET" : "POST",
				headers: {
					Accept: "application/json",
					"Content-Type": "application/json",
					Origin: ORIGIN,
					"cf-connecting-ip": this.#ip,
					Cookie: [...this.#cookies].map(([k, v]) => `${k}=${v}`).join("; "),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
				redirect: "manual",
			}),
		);
		for (const cookie of response.headers.getSetCookie()) {
			const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
			if (value) this.#cookies.set(name!, value);
			else this.#cookies.delete(name!);
		}
		return response;
	}

	async post(path: string, body: unknown) {
		const response = await this.request(`/api/auth${path}`, body);
		return { status: response.status, data: (await response.json()) as any };
	}
}

export async function register() {
	const { data } = await new Browser().post("/oauth2/register", {
		client_name: "Test <b>app</b>",
		redirect_uris: [REDIRECT_URI],
		token_endpoint_auth_method: "none",
	});
	return data.client_id as string;
}

export async function startSignIn(browser: Browser, clientId: string, redirectUri = REDIRECT_URI) {
	const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	const query = new URLSearchParams({
		response_type: "code",
		client_id: clientId,
		redirect_uri: redirectUri,
		scope: "openid offline_access",
		state: "test-state",
		resource: `${ORIGIN}/mcp`,
		code_challenge: base64url(new Uint8Array(digest)),
		code_challenge_method: "S256",
	});
	const response = await browser.request(`/api/auth/oauth2/authorize?${query}`);
	// Better Auth answers a script with JSON, and a real browser with a redirect.
	const location =
		response.headers.get("location") ??
		((await response.json().catch(() => ({}))) as { url?: string }).url ??
		"";
	return { verifier, url: URL.parse(location, ORIGIN)!, status: response.status };
}

export async function exchange(body: Record<string, string>) {
	const response = await exports.default.fetch(`${ORIGIN}/api/auth/oauth2/token`, {
		method: "POST",
		headers: { "cf-connecting-ip": `198.51.100.${++ip}` },
		body: new URLSearchParams(body),
	});
	return { status: response.status, data: (await response.json()) as any };
}

export type Person = {
	browser: Browser;
	userId: string;
	orgId: string;
	clientId: string;
	token: string;
	refreshToken: string;
};

// Finishes a sign-in from the consent page to the token.
export async function approve(browser: Browser, clientId: string, verifier: string, query: string) {
	const { data } = await browser.post("/oauth2/consent", { accept: true, oauth_query: query });
	const code = URL.parse(data.url)?.searchParams.get("code");
	if (!code) throw new Error(`No code: ${JSON.stringify(data)}`);
	const { data: tokens } = await exchange({
		grant_type: "authorization_code",
		client_id: clientId,
		redirect_uri: REDIRECT_URI,
		resource: `${ORIGIN}/mcp`,
		code_verifier: verifier,
		code,
	});
	if (!tokens.access_token) throw new Error(`No token: ${JSON.stringify(tokens)}`);
	return { token: tokens.access_token as string, refreshToken: tokens.refresh_token as string };
}

export const claimsOf = (token: string) =>
	JSON.parse(atob(token.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/")));

// The whole first connection, as Claude or ChatGPT does it with a new person.
export async function connect(name: string): Promise<Person> {
	const browser = new Browser();
	const clientId = await register();
	const { verifier, url } = await startSignIn(browser, clientId);
	const { data } = await browser.post("/sign-up/email", {
		name,
		email: `${name.toLowerCase()}@example.com`,
		password: "a long test password",
		oauth_query: url.search.slice(1),
	});
	const consent = new URL(data.url, ORIGIN);
	const tokens = await approve(browser, clientId, verifier, consent.search.slice(1));
	const claims = claimsOf(tokens.token);
	return { browser, clientId, ...tokens, userId: claims.sub, orgId: claims.org_id };
}

// One request in the 2026-07-28 format: no handshake and no session, so
// everything the server needs travels with the request.
export function post(
	token: string | null,
	method: string,
	params: Record<string, unknown> = {},
	target: Send = (request) => exports.default.fetch(request),
): Promise<Response> {
	const headers: Record<string, string> = {
		// The handler checks Host, which a real client always sends.
		Host: "localhost",
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		"MCP-Protocol-Version": "2026-07-28",
		"Mcp-Method": method,
	};
	if (token) headers.Authorization = `Bearer ${token}`;
	const name = params.name ?? params.uri;
	if (typeof name === "string") headers["Mcp-Name"] = name;
	return target(
		new Request(`${ORIGIN}/mcp`, {
			method: "POST",
			headers,
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method,
				params: {
					...params,
					_meta: {
						"io.modelcontextprotocol/protocolVersion": "2026-07-28",
						"io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
						"io.modelcontextprotocol/clientCapabilities": {},
					},
				},
			}),
		}),
	);
}

export async function reply(response: Response) {
	const text = await response.text();
	// The reply is plain JSON, or one server-sent event with JSON on its data line.
	const data = text.split("\n").find((line) => line.startsWith("data: {"));
	return JSON.parse(data ? data.slice("data: ".length) : text);
}

export async function callAs(person: Person, name: string, args: Record<string, unknown> = {}) {
	return (await reply(await post(person.token, "tools/call", { name, arguments: args }))).result;
}

export const setRole = (person: Person, role: string) =>
	env.AUTH_DB.prepare('UPDATE "member" SET "role" = ? WHERE "userId" = ?')
		.bind(role, person.userId)
		.run();

export const join = (person: Person, orgId: string, role = "member") =>
	env.AUTH_DB.prepare(
		'INSERT INTO "member" ("id", "organizationId", "userId", "role", "createdAt") VALUES (?, ?, ?, ?, ?)',
	)
		.bind(crypto.randomUUID(), orgId, person.userId, role, new Date().toISOString())
		.run();

export const leave = (person: Person, orgId: string) =>
	env.AUTH_DB.prepare('DELETE FROM "member" WHERE "userId" = ? AND "organizationId" = ?')
		.bind(person.userId, orgId)
		.run();

/** Moves a company to a database of its own, as Stockroom's staff would. */
export const makeEnterprise = (orgId: string, database = "HYPERDRIVE_RETAILER") =>
	env.AUTH_DB.prepare('UPDATE "tenant" SET "tier" = \'enterprise\', "database" = ? WHERE "orgId" = ?')
		.bind(database, orgId)
		.run();

/**
 * What a tool gets, with the database login a test chooses. Its cache is always empty.
 * Otherwise an answer from the cache would hide a query that forgot its company.
 */
export const services = (sales: SalesDatabase): Services => ({
	sales,
	origin: ORIGIN,
	embedder: testEmbedder,
	authDb: env.AUTH_DB,
	auth: createAuth({ db: env.AUTH_DB, secret: env.BETTER_AUTH_SECRET, origin: ORIGIN }),
	settings: { get: async () => null, put: async () => {}, delete: async () => {} } as unknown as KVNamespace,
});

// Signs in again and picks a company on the company page.
export async function tokenFor(person: Person, orgId: string) {
	const { verifier, url } = await startSignIn(person.browser, person.clientId);
	if (url.pathname !== "/select-company") throw new Error(`Went to ${url.pathname}`);
	const picked = await person.browser.post("/organization/set-active", { organizationId: orgId });
	if (picked.status !== 200) throw new Error("Not a member of this company");
	const { data } = await person.browser.post("/oauth2/continue", {
		postLogin: true,
		oauth_query: url.search.slice(1),
	});
	const next = new URL(data.url, ORIGIN);
	if (next.pathname !== "/consent") throw new Error(`Went to ${next.pathname}`);
	return (
		await approve(person.browser, person.clientId, verifier, next.search.slice(1))
	).token;
}
