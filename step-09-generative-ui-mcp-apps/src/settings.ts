// Each company's settings. Neon holds the real ones, and Workers KV keeps a copy under a
// key that starts with the company.
import { z } from "zod";
import { forTenant, type Query, type SalesDatabase, safeError } from "./db.ts";
import { tenantKey } from "./names.ts";

export const Settings = z.object({
	currency: z
		.string()
		.regex(/^[A-Z]{3}$/, "Use a currency code of three capital letters, such as PKR.")
		.describe("Currency code, such as PKR. Changing it relabels amounts and doesn't convert them"),
	fiscalYearStartMonth: z.number().int().min(1).max(12).describe("Month the financial year starts in, 1 to 12. 7 is July"),
	salesThreshold: z
		.number()
		.min(0)
		.max(999_999_999_999)
		.multipleOf(0.01)
		.describe("An order with this total or more counts as a large order"),
});
export type Settings = z.infer<typeof Settings>;

const SELECT = `SELECT currency, fiscal_year_start_month AS "fiscalYearStartMonth", sales_threshold::float8 AS "salesThreshold"
FROM company_settings WHERE org_id = $1`;

// A copy that somebody failed to clear is wrong for five minutes at most.
const CACHE_SECONDS = 300;

/** Returns null when the company has none yet. */
export async function getSettings(cache: KVNamespace, sales: SalesDatabase): Promise<Settings | null> {
	const key = tenantKey(sales, "settings");
	// The cache only saves time. If it fails or holds something odd, ask the database.
	const copy = Settings.safeParse(await cache.get(key, "json").catch(() => null));
	if (copy.success) return copy.data;
	const [row] = await forTenant(sales, (query) => query<Settings>(SELECT, [sales.orgId]));
	if (!row) return null;
	await cache
		.put(key, JSON.stringify(row), { expirationTtl: CACHE_SECONDS })
		.catch((error) => console.error("Settings not cached:", safeError(error)));
	return row;
}

/** Changes the given settings and keeps the others. Returns the names still missing for a company with none yet. */
export async function updateSettings(
	cache: KVNamespace,
	sales: SalesDatabase,
	changes: Partial<Settings>,
): Promise<{ settings: Settings } | { missing: string[] }> {
	const result = await forTenant(sales, (query) => save(query, sales.orgId, changes), "READ WRITE");
	if ("settings" in result) {
		// After the commit. Before it, another call could put the old values back.
		await cache
			.delete(tenantKey(sales, "settings"))
			.catch((error) => console.error("Settings copy not cleared:", safeError(error)));
	}
	return result;
}

async function save(query: Query, orgId: string, changes: Partial<Settings>) {
	// The lock makes a second admin wait, so neither change is lost.
	const [now] = await query<Settings>(`${SELECT} FOR UPDATE`, [orgId]);
	const next = Settings.partial().parse({ ...now, ...changes });
	const missing = Object.keys(Settings.shape).filter((name) => next[name as keyof Settings] === undefined);
	if (missing.length) return { missing };
	await query(
		`INSERT INTO company_settings (org_id, currency, fiscal_year_start_month, sales_threshold) VALUES ($1, $2, $3, $4)
ON CONFLICT (org_id) DO UPDATE SET currency = $2, fiscal_year_start_month = $3, sales_threshold = $4, updated_at = now()`,
		[orgId, next.currency, next.fiscalYearStartMonth, next.salesThreshold],
	);
	return { settings: next as Settings };
}
