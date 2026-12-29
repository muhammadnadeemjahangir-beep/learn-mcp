import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { APIError, type BetterAuthOptions, betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { adminAc, memberAc } from "better-auth/plugins/organization/access";
import { fetchClientMetadata, isMetadataUrlAllowed } from "./client-metadata.ts";
import { ensureCompany, findRole, listCompanies } from "./tenant.ts";

// The token claim that holds the company the user chose when they connected.
export const COMPANY_CLAIM = "org_id";

export type AuthSettings = {
	db: D1Database;
	secret: string;
	/** The server's public address, without a path. */
	origin: string;
	/** Only the schema generator changes this. */
	database?: BetterAuthOptions["database"];
};

// Built for each request: on Workers, a database connection belongs to the
// request that opened it.
export function createAuth({ db, secret, origin, database = db }: AuthSettings) {
	// Without this check, a missing secret would mean guessable cookies.
	if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET is missing or too short");

	return betterAuth({
		appName: "Stockroom Sales",
		baseURL: origin,
		secret,
		database,
		emailAndPassword: { enabled: true, minPasswordLength: 10 },
		// The jwt() plugin's own token route is off: it would sign a second kind of
		// token with the same key as our access tokens.
		// The three organization routes show the members and the invited people to any
		// member. Only admins may see them, through the list_company_members tool.
		disabledPaths: [
			"/token",
			"/organization/list-members",
			"/organization/get-full-organization",
			"/organization/list-invitations",
		],
		// Slows down password guessing. Kept in D1, because each copy of the Worker
		// has its own memory. cf-connecting-ip is set by Cloudflare, not the caller.
		rateLimit: { enabled: true, storage: "database" },
		advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
		databaseHooks: {
			session: {
				create: {
					// Runs at every sign-in, so a new person always has a company. Someone who
					// was removed from every company gets none, and can't connect an app.
					before: async (session) => ({
						data: { ...session, activeOrganizationId: await ensureCompany(db, session.userId) },
					}),
				},
			},
		},
		plugins: [
			// Signs access tokens, and publishes the public half of the key.
			jwt({ disableSettingJwtHeader: true }),
			organization({
				roles: { admin: adminAc, member: memberAc },
				creatorRole: "admin",
				allowUserToCreateOrganization: false,
				disableOrganizationDeletion: true,
				// We don't verify emails yet, so an invitation could be accepted by
				// anyone who signs up with that address. This refuses it.
				requireEmailVerificationOnInvitation: true,
			}),
			// The OAuth server for Claude and ChatGPT.
			mcp({
				resource: `${origin}/mcp`,
				loginPage: "/sign-in",
				consentPage: "/consent",
				// No machine-only tokens: every token belongs to a person.
				grantTypes: ["authorization_code", "refresh_token"],
				accessTokenExpiresIn: 15 * 60,
				// A refresh token works once. A second use looks like theft.
				refreshTokenReuseInterval: 0,
				resourceSeedScope: "process",
				// Nobody may edit apps or addresses through the API.
				resourcePrivileges: () => false,
				// Dynamic Client Registration, only for apps without a metadata document.
				allowDynamicClientRegistration: true,
				allowUnauthenticatedClientRegistration: true,
				clientRegistrationDefaultApplicationType: "infer",
				postLogin: {
					page: "/select-company",
					shouldRedirect: async ({ user, session, isContinuation }) => {
						const companies = await listCompanies(db, user.id);
						const active = companies.some((c) => c.id === session.activeOrganizationId);
						return !active || (!isContinuation && companies.length > 1);
					},
					// Saved with the approval, and carried into every token made from it.
					consentReferenceId: async ({ user, session }) => {
						const orgId = session.activeOrganizationId;
						if (typeof orgId !== "string" || !(await findRole(db, user.id, orgId))) {
							throw new APIError("FORBIDDEN", { message: "Choose a company you belong to." });
						}
						return orgId;
					},
				},
				// Runs for new tokens and for refreshed ones, so someone who was removed
				// from the company can't refresh.
				customAccessTokenClaims: async ({ user, referenceId }) => {
					if (!user || !referenceId || !(await findRole(db, user.id, referenceId))) {
						throw new APIError("BAD_REQUEST", {
							error: "invalid_grant",
							error_description: "You are no longer a member of this company.",
						});
					}
					return { [COMPANY_CLAIM]: referenceId };
				},
			}),
			// The preferred way for an app to identify itself.
			cimd({
				metadataProfile: "mcp-2026-07-28",
				fetchClientMetadataResource: fetchClientMetadata,
				isMetadataDocumentUrlAllowed: isMetadataUrlAllowed,
			}),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;
