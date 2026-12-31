import { randomBytes } from "node:crypto";
import { builtinModules } from "node:module";
import { createServer } from "node:net";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { esmExternalRequirePlugin } from "vite";
import { defineConfig } from "vitest/config";

// A port nothing else is using, for the test run's own Postgres.
const freePort = () =>
	new Promise<number>((resolve, reject) => {
		const server = createServer().on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
		});
	});

// test/postgres.ts reads these two, starts the database and runs the migrations.
if (!process.env.TEST_DATABASE_URL) {
	process.env.TEST_POSTGRES_PORT = String(await freePort());
	process.env.TEST_DATABASE_URL = `postgresql://test@127.0.0.1:${process.env.TEST_POSTGRES_PORT}/postgres`;
}

// The Worker logs in to the same database as the server's own role, with a password
// made for this run. This wins over .env, so a test can never reach Neon by mistake.
const connector = new URL(process.env.TEST_DATABASE_URL);
connector.username = "sales_connector";
connector.password = process.env.TEST_CONNECTOR_PASSWORD = randomBytes(32).toString("base64url");
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = connector.href;
// The enterprise customer's own database: a second one, with the same tables and logins.
const inRetailer = (url: string) => Object.assign(new URL(url), { pathname: "/retailer" }).href;
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_RETAILER = inRetailer(connector.href);
// The login that owns the tables. It can't skip row-level security, so FORCE is tested too.
const owner = new URL(connector);
owner.username = "test_owner";

export default defineConfig({
	// config: true reads cloudflare.config.ts, so tests run the same Worker we deploy.
	plugins: [
		cloudflareTest({
			config: true,
			// The AI binding always runs at Cloudflare. Off, so tests need no network and no login.
			remoteBindings: false,
			// Tests bring their own secrets, so they never need or read a real one.
			miniflare: {
				bindings: {
					EMBEDDER: "test",
					BETTER_AUTH_SECRET: "a-test-only-secret-that-protects-nothing",
					// A login that skips row-level security, so a test can prepare rows, look behind
					// the tools and check the queries without the policies.
					TEST_DATABASE_URL: process.env.TEST_DATABASE_URL!,
					TEST_OWNER_URL: owner.href,
					TEST_RETAILER_URL: inRetailer(process.env.TEST_DATABASE_URL!),
				},
			},
		}),
	],
	test: {
		globalSetup: "./test/postgres.ts",
		// pg is written in an older module style, so Vite bundles it for the Workers
		// runtime. Modules the runtime has already, such as net, stay outside the bundle.
		deps: {
			optimizer: {
				ssr: {
					enabled: true,
					include: ["pg"],
					rolldownOptions: {
						resolve: {
							conditionNames: ["workerd", "import", "require", "default"],
							// An optional extra of pg that we don't install or use.
							alias: { "pg-native": "pg-cloudflare/package.json" },
						},
						plugins: [
							esmExternalRequirePlugin({
								external: [...builtinModules, /^node:/, /^cloudflare:/],
							}),
						],
					},
				},
			},
		},
		// The first request loads the whole Worker, which can take over 5 seconds.
		testTimeout: 30_000,
		hookTimeout: 60_000,
	},
});
