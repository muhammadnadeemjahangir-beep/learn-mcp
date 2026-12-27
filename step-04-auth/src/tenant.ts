// Who is calling, worked out once per request. Tools never take a company or
// user ID as input: they get this object.
export type Role = "admin" | "member";
export type Caller = { userId: string; orgId: string; role: Role };

// Read on every request, so removing or demoting someone works on their next call.
export async function findRole(
	db: D1Database,
	userId: string,
	orgId: string,
): Promise<Role | null> {
	const row = await db
		.prepare('SELECT role FROM "member" WHERE "userId" = ? AND "organizationId" = ?')
		.bind(userId, orgId)
		.first<{ role: string }>();
	if (!row) return null;
	// Better Auth stores several roles as "admin,member". Anything that isn't
	// clearly admin gets the smaller set of rights.
	return row.role.split(",").includes("admin") ? "admin" : "member";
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
// can't make two companies, and the batch saves both rows or neither.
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
	]);
	return (await findRole(db, userId, orgId)) ? orgId : null;
}
