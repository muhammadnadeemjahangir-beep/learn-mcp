import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-05",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-28",
		entrypoint,
		env: {
			// People, companies, sessions and approved apps. Sign-in data only, never sales.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-05-auth",
				id: "db535981-796e-407c-81ea-4305aae14aa1",
			}),
			// The public address. Tokens are issued by it and only accepted for its /mcp.
			BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-05.muhammadnadeemjahangir.workers.dev"),
			// Signs cookies and encrypts the token-signing key. Its value is never in this repo.
			BETTER_AUTH_SECRET: bindings.secret(),
			// The Neon connection string. It holds a password, so it is a secret too.
			DATABASE_URL: bindings.secret(),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
