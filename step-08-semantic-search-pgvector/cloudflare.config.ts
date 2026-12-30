import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-08",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-30",
		entrypoint,
		env: {
			// People, companies, sessions and approved apps. Sign-in data only, never sales.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-08-auth",
				id: "76c567ed-fdff-45ca-9a51-fbb99a7cd469",
			}),
			// The public address. Tokens are issued by it and only accepted for its /mcp.
			BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-08.muhammadnadeemjahangir.workers.dev"),
			// Signs cookies and encrypts the token-signing key. Its value is never in this repo.
			BETTER_AUTH_SECRET: bindings.secret(),
			// The way to Neon. Hyperdrive keeps the password and a pool of open connections,
			// so this Worker holds no connection string. "npm run hyperdrive:create" gives the ID.
			// On this computer, .env points it straight at the dev branch instead.
			HYPERDRIVE: bindings.hyperdrive({ id: "a2cf45721dec4d7ca051521310d4a180" }),
			// The way to one enterprise customer's own database. src/router.ts picks it when the
			// customer's row in the tenant table names it.
			HYPERDRIVE_RETAILER: bindings.hyperdrive({ id: "91355f95534547baa2dd9c03d2b08a1f" }),
			// A copy of each company's settings, so most calls need no database read. Every key
			// starts with the company. Neon holds the real ones.
			SETTINGS: bindings.kv({ id: "6e4c0cfe8265456298be1a23b009edf6" }),
			// Workers AI, which turns questions and rules into embeddings.
			AI: bindings.ai(),
			// Which embedder to use: "bge-m3" is the real model. Tests set "test", which needs no network.
			EMBEDDER: bindings.text("bge-m3"),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
