import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// config: true reads cloudflare.config.ts, so tests run the same Worker we deploy.
	plugins: [cloudflareTest({ config: true })],
	// The first request loads the whole Worker, which can take over 5 seconds.
	test: { testTimeout: 30_000 },
});
