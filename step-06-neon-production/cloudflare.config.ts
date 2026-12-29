import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-06",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-29",
		entrypoint,
		env: {
			// People, companies, sessions and approved apps. Sign-in data only, never sales.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-06-auth",
				id: "f101be34-0ed1-466f-8199-b61e8e5ed452",
			}),
			// The public address. Tokens are issued by it and only accepted for its /mcp.
			BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-06.muhammadnadeemjahangir.workers.dev"),
			// Signs cookies and encrypts the token-signing key. Its value is never in this repo.
			BETTER_AUTH_SECRET: bindings.secret(),
			// The way to Neon. Hyperdrive keeps the password and a pool of open connections,
			// so this Worker holds no connection string. "npm run hyperdrive:create" gives the ID.
			// On this computer, .env points it straight at the dev branch instead.
			HYPERDRIVE: bindings.hyperdrive({ id: "b53e3a62ba8b40968bed47ae485e944a" }),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
