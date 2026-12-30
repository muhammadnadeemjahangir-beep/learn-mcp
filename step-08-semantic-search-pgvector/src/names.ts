// Names for everything the server stores or sends outside Postgres. Each one starts with
// the company, so two companies can never share an entry. Build them only here.
import { z } from "zod";
import type { TenantContext } from "./tenant.ts";

// Encoded, so a ":" inside a value can't make one company's name look like another's.
function name(...parts: string[]): string {
	if (parts.some((part) => !part)) throw new Error("A tenant name has an empty part");
	return parts.map(encodeURIComponent).join(":");
}

/** A key in Workers KV, such as org:<orgId>:settings. */
export const tenantKey = (ctx: Pick<TenantContext, "orgId">, ...parts: [string, ...string[]]) =>
	name("org", ctx.orgId, ...parts);

/** The name of a Durable Object: one for each person in a company, or one for the whole company. */
export const tenantObjectName = (
	ctx: Pick<TenantContext, "orgId" | "userId">,
	scope: "user" | "company" = "user",
) => (scope === "user" ? name("org", ctx.orgId, "user", ctx.userId) : name("org", ctx.orgId));

/**
 * Travels with every queue message, Workflow run, task and event. It says who started the
 * work, and gives no rights: whoever handles it calls resolveTenant() again right before
 * each change, because the person may have been removed since. So it carries no role.
 */
export const TenantEnvelope = z.strictObject({
	orgId: z.string().min(1),
	userId: z.string().min(1),
	requestId: z.string().min(1),
});
export type TenantEnvelope = z.infer<typeof TenantEnvelope>;

export const makeEnvelope = (
	{ orgId, userId }: Pick<TenantContext, "orgId" | "userId">,
	requestId: string = crypto.randomUUID(),
): TenantEnvelope => ({ orgId, userId, requestId });
