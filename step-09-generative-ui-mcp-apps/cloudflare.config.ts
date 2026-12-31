import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-09",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-31",
		entrypoint,
		env: {
			// People, companies, sessions and approved apps. Sign-in data only, never sales.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-09-auth",
				id: "b0efd342-969f-4c82-b77f-aac732b41362",
			}),
			// The public address. Tokens are issued by it and only accepted for its /mcp.
			BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-09.muhammadnadeemjahangir.workers.dev"),
			// Signs cookies and encrypts the token-signing key. Its value is never in this repo.
			BETTER_AUTH_SECRET: bindings.secret(),
			// The way to Neon. Hyperdrive keeps the password and a pool of open connections,
			// so this Worker holds no connection string. "npm run hyperdrive:create" gives the ID.
			// On this computer, .env points it straight at the dev branch instead.
			HYPERDRIVE: bindings.hyperdrive({ id: "7e1c10574e104cf98af4073c91de4d46" }),
			// The way to one enterprise customer's own database. src/router.ts picks it when the
			// customer's row in the tenant table names it.
			HYPERDRIVE_RETAILER: bindings.hyperdrive({ id: "8a3778b1319d4d908d90040c79510103" }),
			// A copy of each company's settings, so most calls need no database read. Every key
			// starts with the company. Neon holds the real ones.
			SETTINGS: bindings.kv({ id: "b16bfa88825d4e728c72c28e86a7efc5" }),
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
