import { requireMcpAuth } from "@better-auth/mcp";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { COMPANY_CLAIM, createAuth } from "./auth.ts";
import { consentPage, selectCompanyPage, signInPage } from "./pages.ts";
import { createServer } from "./server.ts";
import { type Caller, findRole } from "./tenant.ts";

// The handler keeps nothing between requests: who is calling comes with each one.
const mcpHandler = createMcpHandler(
	({ authInfo }) =>
		createServer(authInfo?.extra?.caller as Caller, env.AUTH_DB, env.HYPERDRIVE.connectionString),
	// Claude and ChatGPT call from their servers, so no other website needs access.
	{ corsOptions: false },
);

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
					return mcpHandler.fetch(req, { authInfo });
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
