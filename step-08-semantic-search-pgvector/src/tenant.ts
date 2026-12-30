// Who is calling, worked out once per request. Tools never take a company or
// user ID as input: they get this object.
export type Role = "admin" | "member";
export type Tier = "shared" | "enterprise";
export type TenantContext = { orgId: string; userId: string; role: Role; tier: Tier };

/** The context, and the name of the company's own database binding. Only the router needs that name. */
export type Tenant = { ctx: TenantContext; database: string | null };

// Better Auth stores several roles as "admin,member". Anything that isn't clearly
// admin gets the smaller set of rights.
const roleOf = (stored: string): Role => (stored.split(",").includes("admin") ? "admin" : "member");

/**
 * Membership, role and tier in one read, on every request. The IDs come from the verified
 * token (or, in later steps, a TenantEnvelope). Returns null for someone who isn't a member now.
 */
export async function resolveTenant(
	db: D1Database,
	{ orgId, userId }: { orgId: string; userId: string },
): Promise<Tenant | null> {
	const row = await db
		.prepare(
			'SELECT m."role", t."tier", t."database" FROM "member" m LEFT JOIN "tenant" t ON t."orgId" = m."organizationId" WHERE m."userId" = ? AND m."organizationId" = ?',
		)
		.bind(userId, orgId)
		.first<{ role: string; tier: Tier | null; database: string | null }>();
	if (!row) return null;
	// Guessing "shared" here could send an enterprise company's data to the wrong place.
	if (!row.tier) throw new Error("This company has no row in the tenant table");
	return { ctx: { orgId, userId, role: roleOf(row.role), tier: row.tier }, database: row.database };
}

// For the sign-in pages, which need no tier.
export async function findRole(
	db: D1Database,
	userId: string,
	orgId: string,
): Promise<Role | null> {
	const row = await db
		.prepare('SELECT role FROM "member" WHERE "userId" = ? AND "organizationId" = ?')
		.bind(userId, orgId)
		.first<{ role: string }>();
	return row ? roleOf(row.role) : null;
}

export async function listCompanies(db: D1Database, userId: string) {
	const { results } = await db
		.prepare(
			'SELECT o."id", o."name" FROM "member" m JOIN "organization" o ON o."id" = m."organizationId" WHERE m."userId" = ? ORDER BY m."createdAt", o."id"',
		)
		.bind(userId)
		.all<{ id: string; name: string }>();
	return results;
}

/** The person's own companies, for list_my_companies. No IDs, because the model has no use for them. */
export async function listCompaniesWithRole(db: D1Database, { userId, orgId }: TenantContext) {
	const { results } = await db
		.prepare(
			'SELECT o."id", o."name", m."role" FROM "member" m JOIN "organization" o ON o."id" = m."organizationId" WHERE m."userId" = ? ORDER BY o."name", o."id"',
		)
		.bind(userId)
		.all<{ id: string; name: string; role: string }>();
	return results.map(({ id, name, role }) => ({ name, role: roleOf(role), current: id === orgId }));
}

/** Open invitations for this address. The page calls it only for a verified one. */
export async function listInvitations(db: D1Database, email: string) {
	const { results } = await db
		.prepare(
			'SELECT i."id", o."name", i."role" FROM "invitation" i JOIN "organization" o ON o."id" = i."organizationId" WHERE i."email" = ? AND i."status" = \'pending\' AND i."expiresAt" > ? ORDER BY i."createdAt"',
		)
		.bind(email.toLowerCase(), new Date().toISOString())
		.all<{ id: string; name: string; role: string }>();
	return results;
}

export async function listMembers(db: D1Database, orgId: string) {
	const { results } = await db
		.prepare(
			'SELECT u."name", u."email", m."role" FROM "member" m JOIN "user" u ON u."id" = m."userId" WHERE m."organizationId" = ? ORDER BY u."name", u."id" LIMIT 100',
		)
		.bind(orgId)
		.all<{ name: string; email: string; role: string }>();
	return results;
}

// Gives a new person a company of their own, as its admin, and returns the company
// to start with. Returns null for someone who was removed from every company: their
// first company still exists, so they aren't new, and signing in again must not let
// them back in. The IDs come from the user ID, so two sign-ins at the same moment
// can't make two companies, and the batch saves every row or none.
export async function ensureCompany(db: D1Database, userId: string): Promise<string | null> {
	const [existing] = await listCompanies(db, userId);
	if (existing) return existing.id;
	const orgId = `personal_${userId}`;
	const now = new Date().toISOString();
	await db.batch([
		db
			.prepare(
				'INSERT OR IGNORE INTO "organization" ("id", "name", "slug", "createdAt") SELECT ?, "name" || \'\'\'s company\', ?, ? FROM "user" WHERE "id" = ?',
			)
			.bind(orgId, orgId, now, userId),
		// Only if the line above made the company just now: an older one has an older time.
		db
			.prepare(
				'INSERT OR IGNORE INTO "member" ("id", "organizationId", "userId", "role", "createdAt") SELECT ?, ?, ?, \'admin\', ? FROM "organization" WHERE "id" = ? AND "createdAt" = ?',
			)
			.bind(orgId, orgId, userId, now, orgId, now),
		db.prepare('INSERT OR IGNORE INTO "tenant" ("orgId") SELECT "id" FROM "organization" WHERE "id" = ?').bind(orgId),
	]);
	return (await findRole(db, userId, orgId)) ? orgId : null;
}
