import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		// Today's date in UTC. A date ahead of UTC is rejected on deploy.
		compatibilityDate: "2026-12-26",
		entrypoint,
		env: {
			// Every copy of the Worker reads the same notes from here.
			NOTES: bindings.kv({ id: "bf820660cbc34cf181d889cccd1d55b2" }),
		},
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
	},
});
