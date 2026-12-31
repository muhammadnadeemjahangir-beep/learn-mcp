import { requireMcpAuth } from "@better-auth/mcp";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { type Auth, COMPANY_CLAIM, createAuth } from "./auth.ts";
import { type SalesDatabase, safeError } from "./db.ts";
import { embedderFor } from "./embed.ts";
import { consentPage, invitationsPage, selectCompanyPage, signInPage } from "./pages.ts";
import { databaseFor } from "./router.ts";
import { createServer } from "./server.ts";
import { resolveTenant, type TenantContext } from "./tenant.ts";

type Signed = { ctx: TenantContext; sales: SalesDatabase; auth: Auth; origin: string };

// The handler keeps nothing between requests: who is calling comes with each one.
const mcpHandler = createMcpHandler(
	({ authInfo }) => {
		const { ctx, sales, auth, origin } = authInfo?.extra as Signed;
		return createServer(ctx, { auth, origin, sales, authDb: env.AUTH_DB, settings: env.SETTINGS, embedder: embedderFor(env) });
	},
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
					// The company is the one in the token. Membership, role and tier are looked up now.
					let signed: Signed | null = null;
					try {
						const tenant =
							userId && typeof orgId === "string"
								? await resolveTenant(env.AUTH_DB, { orgId, userId })
								: null;
						if (tenant) signed = { ctx: tenant.ctx, sales: databaseFor(tenant, env), auth, origin };
					} catch (error) {
						// A company that isn't set up right gets no answer, never another database.
						console.error("No database for company", orgId, safeError(error), (error as Error).message);
						return Response.json(
							{ error: "Your company's data can't be reached. Tell Stockroom's support." },
							{ status: 503 },
						);
					}
					if (!signed) {
						return Response.json(
							{ error: "You are no longer a member of this company. Connect again." },
							{ status: 403 },
						);
					}
					const authInfo: AuthInfo = {
						// Tools don't need the token, so they don't get it.
						token: "",
						clientId: String(claims.azp),
						scopes: String(claims.scope ?? "").split(" "),
						expiresAt: claims.exp,
						extra: signed,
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
			if (url.pathname === "/invitations") return invitationsPage(request, auth, env.AUTH_DB);
			if (url.pathname === "/consent") return consentPage(request, auth, env.AUTH_DB);
		}
		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
