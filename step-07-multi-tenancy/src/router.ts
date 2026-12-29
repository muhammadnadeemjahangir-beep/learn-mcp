// THE TENANT ROUTER: the one place that knows which database holds a company's data.
// Tools get the answer and never learn whether it is the shared one.
import type { SalesDatabase } from "./db.ts";
import type { Tenant } from "./tenant.ts";

export function databaseFor({ ctx, database }: Tenant, env: Env): SalesDatabase {
	if (ctx.tier === "shared") {
		return { connectionString: env.HYPERDRIVE.connectionString, orgId: ctx.orgId };
	}
	// Never falls back to the shared database: an enterprise customer's order must not be
	// saved there because of a typing mistake in the tenant table.
	const binding = /^HYPERDRIVE_[A-Z0-9_]+$/.test(database ?? "")
		? (env as unknown as Record<string, Hyperdrive | undefined>)[database!]
		: undefined;
	if (!binding?.connectionString) throw new Error("This enterprise company has no working database binding");
	return { connectionString: binding.connectionString, orgId: ctx.orgId };
}
