import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-26",
		entrypoint,
		env: {
			// Every copy of the Worker reads the same notes from here.
			NOTES: bindings.kv({ id: "1b319eb72b274a8db7f33767b2b4662e" }),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
