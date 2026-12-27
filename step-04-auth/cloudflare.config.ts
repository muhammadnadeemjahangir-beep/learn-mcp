import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-04",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-27",
		entrypoint,
		env: {
			// Every copy of the Worker reads the same notes from here.
			NOTES: bindings.kv({ id: "aab00ad655e64f59bde83767b05d5445" }),
			// People, companies, sessions and approved apps. Sign-in data only, never notes.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-04-auth",
				id: "bd8307c1-2e77-4fa1-a2e2-f1ef77efd752",
			}),
			// The public address. Tokens are issued by it and only accepted for its /mcp.
			BETTER_AUTH_URL: bindings.text("https://learn-mcp-step-04.muhammadnadeemjahangir.workers.dev"),
			// Signs cookies and encrypts the token-signing key. Its value is never in this repo.
			BETTER_AUTH_SECRET: bindings.secret(),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
