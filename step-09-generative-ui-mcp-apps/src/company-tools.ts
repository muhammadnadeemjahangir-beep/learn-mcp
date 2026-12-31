// The tools about the company itself: its settings and its people.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CommitError, safeError } from "./db.ts";
import { inviteMember, removeMember } from "./members.ts";
import { READ_ONLY, type Services, toolError } from "./server.ts";
import { getSettings, Settings, updateSettings } from "./settings.ts";
import { listCompaniesWithRole, listMembers, type TenantContext } from "./tenant.ts";

const MONTHS = "January February March April May June July August September October November December".split(" ");

const describe = (s: Settings) =>
	`Currency: ${s.currency}. Financial year starts in ${MONTHS[s.fiscalYearStartMonth - 1]}. An order of ${s.salesThreshold.toLocaleString("en-US")} or more counts as large.`;

const email = z.email("Use a full email address.").max(254).toLowerCase();

const unavailable = (what: string) => toolError(`${what} Nothing was changed. Try once more in a moment.`);

export function registerCompanyTools(server: McpServer, ctx: TenantContext, { auth, authDb, sales, settings, origin }: Services) {
	// Checked on every call. Hiding a tool would not stop a direct call.
	const forbidden = (action: string) =>
		ctx.role === "admin"
			? null
			: toolError(
					`403 Forbidden: only an admin of your company can ${action}. Your role is member. Ask a company admin. Trying again won't help.`,
				);

	server.registerTool(
		"list_my_companies",
		{
			title: "List my companies",
			description:
				"List the companies the user belongs to, with their role in each, and show which one this connection is for. Use it when the user asks which company they are in, or wants to work in another one. No tool can switch the company: the user must connect the app again and choose the other company.",
			inputSchema: z.object({}),
			outputSchema: z.object({
				companies: z.array(z.object({ name: z.string(), role: z.enum(["admin", "member"]), current: z.boolean() })),
			}),
			annotations: READ_ONLY,
		},
		async () => {
			const companies = await listCompaniesWithRole(authDb, ctx);
			const text = [
				...companies.map((c) => `- ${c.name}, ${c.role}${c.current ? " (this connection)" : ""}`),
				"This connection works for one company only. To work in another, disconnect this app, connect it again and choose that company.",
			];
			return { content: [{ type: "text", text: text.join("\n") }], structuredContent: { companies } };
		},
	);

	server.registerTool(
		"get_company_settings",
		{
			title: "Get company settings",
			description:
				"Get the settings of the user's own company: its currency, the month its financial year starts, and the order total that counts as a large order. Use it when the user asks about these, and before you work out dates for \"this financial year\" or decide which orders are large.",
			inputSchema: z.object({}),
			outputSchema: z.object({ settings: Settings.nullable().describe("Null when an admin hasn't set them yet") }),
			annotations: READ_ONLY,
		},
		async () => {
			try {
				const found = await getSettings(settings, sales);
				const text = found
					? describe(found)
					: "This company has no settings yet. Don't guess them: tell the user that a company admin can set them.";
				return { content: [{ type: "text", text }], structuredContent: { settings: found } };
			} catch (error) {
				console.error("get_company_settings failed:", safeError(error));
				return unavailable("The settings could not be read just now.");
			}
		},
	);

	server.registerTool(
		"update_company_settings",
		{
			title: "Change company settings",
			description:
				"Change the settings of the user's own company, for everybody in it. Only company admins may use it. Call it only when the user asks for the change, with the values they gave. Settings you leave out stay as they are. The first time, all three are needed: ask for any that are missing. A new currency only changes the label on amounts and converts nothing, so tell the user that first.",
			inputSchema: z.strictObject(Settings.partial().shape),
			outputSchema: z.object({ settings: Settings }),
			// It replaces the old values, and the same call twice changes nothing more.
			annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
		},
		async (changes) => {
			const refusal = forbidden("change its settings");
			if (refusal) return refusal;
			if (!Object.values(changes).some((value) => value !== undefined)) {
				return toolError("Give at least one setting to change. Nothing was changed.");
			}
			try {
				const result = await updateSettings(settings, sales, changes);
				if ("missing" in result) {
					return toolError(
						`This company has no settings yet, so the first time all three are needed. Ask the user for: ${result.missing.join(", ")}. Nothing was changed.`,
					);
				}
				return {
					content: [{ type: "text", text: `Saved. ${describe(result.settings)} Colleagues may see the old settings for up to 5 minutes.` }],
					structuredContent: result,
				};
			} catch (error) {
				console.error("update_company_settings failed:", safeError(error));
				return error instanceof CommitError
					? toolError("The connection was lost while saving, so the change may or may not be saved. It is safe to send the same change again.")
					: unavailable("The settings could not be saved just now.");
			}
		},
	);

	server.registerTool(
		"list_company_members",
		{
			title: "List company members",
			description:
				"List the people in the user's own company: name, email and role. Only company admins may use it. Use it when an admin asks who is in their company or who has which role. These are the user's colleagues, not customers: for customers, use get_sales_summary.",
			inputSchema: z.object({}),
			outputSchema: z.object({
				members: z.array(z.object({ name: z.string(), email: z.string(), role: z.string() })),
			}),
			annotations: READ_ONLY,
		},
		async () => {
			const refusal = forbidden("list its members");
			if (refusal) return refusal;
			const members = await listMembers(authDb, ctx.orgId);
			const list = members.map((m) => `- ${m.name} <${m.email}>, ${m.role}`);
			return {
				content: [{ type: "text", text: [`${members.length} member(s):`, ...list].join("\n") }],
				structuredContent: { members },
			};
		},
	);

	server.registerTool(
		"invite_member",
		{
			title: "Invite a person to the company",
			description:
				"Invite a person to the user's own company by email. Only company admins may use it. Call it only when the user asks to invite someone and gave the address. No email is sent: afterwards, tell the user to send the person the link you get. A new invitation replaces an open one. Use the role admin only when the user says so.",
			inputSchema: z.strictObject({
				email: email.describe("The person's email address, the one they sign in with"),
				role: z.enum(["member", "admin"]).default("member").describe("What they may do. An admin can also change settings and people"),
			}),
			outputSchema: z.object({ email: z.string(), role: z.string(), expiresAt: z.string(), link: z.string() }),
			annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
		},
		async ({ email, role }) => {
			const refusal = forbidden("invite people");
			if (refusal) return refusal;
			try {
				const invited = await inviteMember(auth, ctx, email, role);
				if (!invited) return toolError(`${email} is already a member of your company. Nothing was changed.`);
				const link = `${origin}/invitations`;
				return {
					content: [
						{
							type: "text",
							text: `Invited ${email} as ${role}, until ${invited.expiresAt.slice(0, 10)}. No email was sent. Ask the user to send this link to the person, who signs in with ${email} and accepts: ${link}. Accepting works only once that address has been verified.`,
						},
					],
					structuredContent: { email, role, expiresAt: invited.expiresAt, link },
				};
			} catch (error) {
				console.error("invite_member failed:", safeError(error));
				return toolError("The invitation could not be saved just now. Try once more in a moment: a second invitation replaces the first.");
			}
		},
	);

	server.registerTool(
		"remove_member",
		{
			title: "Remove a person from the company",
			description:
				"Remove a person from the user's own company by email, and cancel any open invitation for that address. They lose access on their next call. Only company admins may use it. Call it only when the user clearly asks to remove this person: if the name could mean two people, check with list_company_members and ask. To undo it, the person must be invited again.",
			inputSchema: z.strictObject({ email: email.describe("The email address of the person to remove") }),
			outputSchema: z.object({ email: z.string(), removed: z.enum(["member", "invitation"]) }),
			annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
		},
		async ({ email }) => {
			const refusal = forbidden("remove people");
			if (refusal) return refusal;
			try {
				const removed = await removeMember(auth, ctx, email);
				if (removed === "yourself") {
					return toolError("You can't remove yourself, so a company always keeps an admin. Ask another admin. Nothing was changed.");
				}
				if (removed === "nobody") {
					return toolError(`Nobody in your company has the address ${email}, and it has no open invitation. Check it with list_company_members.`);
				}
				const text =
					removed === "member"
						? `Removed ${email} from your company. Their next call is refused.`
						: `Canceled the invitation for ${email}. They were not a member yet.`;
				return { content: [{ type: "text", text }], structuredContent: { email, removed } };
			} catch (error) {
				console.error("remove_member failed:", safeError(error));
				return toolError("Something failed while removing this person. Check with list_company_members, and call again if they are still there.");
			}
		},
	);
}
