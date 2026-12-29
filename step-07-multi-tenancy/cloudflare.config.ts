import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-07",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-29",
		entrypoint,
		env: {
			// People, companies, sessions and approved apps. Sign-in data only, never sales.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-07-auth",
				id: "1aaf34b3-a190-4a97-a8a7-16f174dfbade",
			}),
			// The public address. Tokens are issued by it and only accepted for its /mcp.
			BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-07.muhammadnadeemjahangir.workers.dev"),
			// Signs cookies and encrypts the token-signing key. Its value is never in this repo.
			BETTER_AUTH_SECRET: bindings.secret(),
			// The way to Neon. Hyperdrive keeps the password and a pool of open connections,
			// so this Worker holds no connection string. "npm run hyperdrive:create" gives the ID.
			// On this computer, .env points it straight at the dev branch instead.
			HYPERDRIVE: bindings.hyperdrive({ id: "79aba667bda94a2993255e13d2e8c97a" }),
			// The way to one enterprise customer's own database. src/router.ts picks it when the
			// customer's row in the tenant table names it.
			HYPERDRIVE_RETAILER: bindings.hyperdrive({ id: "5a3cf9fb7d174810984b75d21cb28b5a" }),
			// A copy of each company's settings, so most calls need no database read. Every key
			// starts with the company. Neon holds the real ones.
			SETTINGS: bindings.kv({ id: "bfc0cefc98ee432f9616da6c34e262bd" }),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
