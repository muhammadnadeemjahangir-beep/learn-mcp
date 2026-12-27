import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// config: true reads cloudflare.config.ts, so tests run the same Worker we deploy.
	plugins: [
		cloudflareTest({
			config: true,
			// Tests bring their own secret, so they never need or read a real one.
			miniflare: { bindings: { BETTER_AUTH_SECRET: "a-test-only-secret-that-protects-nothing" } },
		}),
	],
	// The first request loads the whole Worker, which can take over 5 seconds.
	test: { testTimeout: 30_000, hookTimeout: 60_000 },
});
