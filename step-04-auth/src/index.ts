import { requireMcpAuth } from "@better-auth/mcp";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { COMPANY_CLAIM, createAuth } from "./auth.ts";
import { noteStore } from "./notes.ts";
import { consentPage, selectCompanyPage, signInPage } from "./pages.ts";
import { createServer } from "./server.ts";
import { type Caller, findRole } from "./tenant.ts";

type McpHandler = ReturnType<typeof createMcpHandler>;

// A handler holds the open "tell me when the list changes" streams. Each user in
// each company gets their own, so one company never learns that another saved a
// note. It holds no notes and no roles: those are read again on every request.
const handlers = new Map<string, McpHandler>();

function handlerFor({ orgId, userId }: Caller): McpHandler {
	const key = `org:${orgId}:user:${userId}`;
	let handler = handlers.get(key);
	if (!handler) {
		const created: McpHandler = createMcpHandler(
			({ authInfo }) => {
				// The role can change between requests, so it comes with each one.
				const caller = authInfo?.extra?.caller as Caller;
				return createServer(caller, noteStore(env.NOTES, caller), env.AUTH_DB, () =>
					created.notify.resourcesChanged(),
				);
			},
			// Claude and ChatGPT call from their servers, so no other website needs access.
			{ corsOptions: false },
		);
		handler = created;
		handlers.set(key, handler);
	}
	return handler;
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		// On this computer the address is localhost. Online it is always the configured one.
		const origin = url.hostname === "localhost" ? url.origin : env.BETTER_AUTH_URL;
		const auth = createAuth({ db: env.AUTH_DB, secret: env.BETTER_AUTH_SECRET, origin });

		if (url.pathname === "/mcp") {
			// Checks the token's signature, issuer, audience and expiry. Without a good
			// token it answers 401 and says where to sign in.
			const protectedMcp = requireMcpAuth(
				auth,
				async (req, claims) => {
					const userId = claims.sub;
					const orgId = claims[COMPANY_CLAIM];
					const role =
						userId && typeof orgId === "string"
							? await findRole(env.AUTH_DB, userId, orgId)
							: null;
					if (!userId || typeof orgId !== "string" || !role) {
						return Response.json(
							{ error: "You are no longer a member of this company. Connect again." },
							{ status: 403 },
						);
					}
					const caller: Caller = { userId, orgId, role };
					const authInfo: AuthInfo = {
						// Tools don't need the token, so they don't get it.
						token: "",
						clientId: String(claims.azp),
						scopes: String(claims.scope ?? "").split(" "),
						expiresAt: claims.exp,
						extra: { caller },
					};
					return handlerFor(caller).fetch(req, { authInfo });
				},
				{ resource: `${origin}/mcp`, challengeScopes: ["openid", "offline_access"] },
			);
			return protectedMcp(request);
		}
		if (url.pathname.startsWith("/api/auth/") || url.pathname.startsWith("/.well-known/")) {
			return auth.handler(request);
		}
		if (request.method === "GET") {
			if (url.pathname === "/sign-in") return signInPage();
			if (url.pathname === "/select-company") return selectCompanyPage(request, auth, env.AUTH_DB);
			if (url.pathname === "/consent") return consentPage(request, auth, env.AUTH_DB);
		}
		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
