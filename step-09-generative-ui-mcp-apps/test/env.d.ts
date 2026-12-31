// Set in vitest.config.ts. The real Worker has no such binding.
declare namespace Cloudflare {
	interface Env {
		TEST_DATABASE_URL: string;
		TEST_OWNER_URL: string;
		TEST_RETAILER_URL: string;
	}
}
