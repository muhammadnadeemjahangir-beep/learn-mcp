import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-01",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-26",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
