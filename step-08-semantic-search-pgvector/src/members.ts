// Inviting and removing people. Better Auth's own addresses for this expect a browser
// session, and a tool call has only an access token. So these write the same rows through
// Better Auth's database adapter. The tool has checked the caller's admin role already.
import type { Auth } from "./auth.ts";
import type { Role, TenantContext } from "./tenant.ts";

const INVITATION_DAYS = 7;

type Found = { user: { id: string; email: string } | null; member: { id: string; role: string } | null };

async function find(auth: Auth, orgId: string, email: string) {
	const { adapter } = await auth.$context;
	const user = await adapter.findOne<{ id: string; email: string }>({
		model: "user",
		where: [{ field: "email", value: email }],
	});
	const member =
		user &&
		(await adapter.findOne<{ id: string; role: string }>({
			model: "member",
			where: [
				{ field: "organizationId", value: orgId },
				{ field: "userId", value: user.id },
			],
		}));
	return { adapter, found: { user, member } satisfies Found };
}

const pendingFor = (orgId: string, email: string) => [
	{ field: "organizationId", value: orgId },
	{ field: "email", value: email },
	{ field: "status", value: "pending" },
];

/** Returns null if the person is a member already. A second invitation replaces the first. */
export async function inviteMember(auth: Auth, ctx: TenantContext, email: string, role: Role) {
	const { adapter, found } = await find(auth, ctx.orgId, email);
	if (found.member) return null;
	await adapter.updateMany({ model: "invitation", where: pendingFor(ctx.orgId, email), update: { status: "canceled" } });
	const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 60 * 60 * 1000);
	await adapter.create({
		model: "invitation",
		data: { organizationId: ctx.orgId, email, role, status: "pending", expiresAt, createdAt: new Date(), inviterId: ctx.userId },
	});
	return { expiresAt: expiresAt.toISOString() };
}

/** Ends the membership and cancels open invitations. Every call checks the membership, so it works at once. */
export async function removeMember(auth: Auth, ctx: TenantContext, email: string) {
	const { adapter, found } = await find(auth, ctx.orgId, email);
	if (found.user?.id === ctx.userId) return "yourself" as const;
	// First, so the person can't come back in with an open invitation.
	const canceled = await adapter.updateMany({
		model: "invitation",
		where: pendingFor(ctx.orgId, email),
		update: { status: "canceled" },
	});
	if (!found.user || !found.member) return canceled ? ("invitation" as const) : ("nobody" as const);
	await adapter.delete({ model: "member", where: [{ field: "id", value: found.member.id }] });
	// These are useless without the membership. Deleted, they also stay useless if the
	// person is invited again later.
	const approvals = [
		{ field: "userId", value: found.user.id },
		{ field: "referenceId", value: ctx.orgId },
	];
	await adapter.deleteMany({ model: "oauthRefreshToken", where: approvals });
	await adapter.deleteMany({ model: "oauthConsent", where: approvals });
	return "member" as const;
}
