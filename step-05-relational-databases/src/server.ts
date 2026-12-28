import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type Query, readDatabase } from "./db.ts";
import {
	answerQuestion,
	COMPARISON_NAMES,
	compareDesigns,
	describeTables,
	QUESTION_NAMES,
	QUESTIONS,
	type Row,
} from "./sales.ts";
import { type Caller, listMembers } from "./tenant.ts";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

const NO_DATA = "Your company has no sales data yet. Tell the user; trying again won't help.";

const day = z.iso.date("Use a real date written as YYYY-MM-DD.");

// isError tells the model the call failed, and the text tells it what to do next.
function toolError(text: string) {
	return { isError: true, content: [{ type: "text" as const, text }] };
}

const cell = (value: unknown) => (typeof value === "number" ? value.toLocaleString("en-US") : (value ?? "none"));

// Some clients show the model only the text, so the numbers are there too.
const lines = (rows: Row[]) =>
	rows.map((row) =>
		`- ${Object.entries(row)
			.map(([name, value]) => `${name}: ${cell(value)}`)
			.join(", ")}`,
	);

// The handler calls this for every request, so no two requests share a server.
export function createServer(caller: Caller, authDb: D1Database, databaseUrl: string): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-05", version: "1.0.0" });

	// Runs a tool's queries. If the database can't be reached, the details go to the
	// log and the model gets words it can act on.
	async function withSales<T>(tool: string, work: (query: Query) => Promise<T>) {
		try {
			return await readDatabase(databaseUrl, work);
		} catch (error) {
			console.error(`${tool} failed:`, (error as Error).message);
			return null;
		}
	}
	const unavailable = () =>
		toolError("The sales database could not be read just now. Try once more in a moment.");

	server.registerTool(
		"describe_schema",
		{
			title: "Describe the sales database",
			description:
				"Show how the company's sales database is designed: each table, why it exists, its columns, its keys and rules, and how many rows the user's company has. Use it when the user asks how the data is organized, how tables connect, or what the database holds. For sales figures, use answer_business_question.",
			inputSchema: z.object({}),
			outputSchema: z.object({
				tables: z.array(
					z.object({
						table: z.string(),
						purpose: z.string(),
						yourRows: z.number().int().describe("Rows that belong to the user's company"),
						columns: z.array(
							z.object({
								name: z.string(),
								type: z.string(),
								nullable: z.boolean(),
								note: z.string().optional(),
							}),
						),
						rules: z.array(z.string()).describe("Primary key, foreign keys, unique rules and checks"),
					}),
				),
			}),
			annotations: READ_ONLY,
		},
		async () => {
			const tables = await withSales("describe_schema", (query) => describeTables(query, caller.orgId));
			if (!tables) return unavailable();
			const text = tables.map((t) =>
				[
					`${t.table} (${t.yourRows} rows): ${t.purpose}`,
					...t.columns.map((c) => `  ${c.name} ${c.type}${c.nullable ? ", may be empty" : ""}${c.note ? ` - ${c.note}` : ""}`),
					...t.rules.map((rule) => `  ${rule}`),
				].join("\n"),
			);
			return {
				content: [{ type: "text", text: text.join("\n\n") }],
				structuredContent: { tables },
			};
		},
	);

	server.registerTool(
		"answer_business_question",
		{
			title: "Answer a sales question",
			description: `Get exact sales figures for the user's own company, in PKR. Pick the question that fits what the user asks:\n${QUESTION_NAMES.map((name) => `- ${name}: ${QUESTIONS[name].meaning}`).join("\n")}\nFor "last month" or "this quarter", work out the dates and give from and to. Without dates it covers all sales. If no question fits, say so instead of guessing a figure.`,
			inputSchema: z.object({
				question: z.enum(QUESTION_NAMES).describe("The name of the question"),
				from: day.optional().describe("First day to include, as YYYY-MM-DD"),
				to: day.optional().describe("Last day to include, as YYYY-MM-DD"),
				limit: z.number().int().min(1).max(50).default(12).describe("The most rows to return, from 1 to 50"),
			}),
			outputSchema: z.object({
				question: z.enum(QUESTION_NAMES),
				rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
				more: z.boolean().describe("True when limit cut the list short"),
				dataFrom: z.string().nullable().describe("The company's first day with an order"),
				dataTo: z.string().nullable().describe("The company's last day with an order"),
			}),
			annotations: READ_ONLY,
		},
		async ({ question, from, to, limit }) => {
			if (from && to && from > to) return toolError("from is after to. Swap the two dates and call again.");
			const answer = await withSales("answer_business_question", (query) =>
				answerQuestion(query, caller.orgId, question, { from, to, limit }),
			);
			if (!answer) return unavailable();
			if (!answer.dataFrom) return toolError(NO_DATA);
			const period = from || to ? `${from ?? answer.dataFrom} to ${to ?? answer.dataTo}` : "all sales";
			const text = [
				`${QUESTIONS[question].meaning}, ${period}. Money is in PKR.`,
				...(answer.rows.length ? lines(answer.rows) : ["Nothing matches in this period."]),
				...(answer.more ? ["There are more rows: raise limit to see them."] : []),
				`The company's sales data runs from ${answer.dataFrom} to ${answer.dataTo}.`,
			];
			return {
				content: [{ type: "text", text: text.join("\n") }],
				structuredContent: { question, ...answer },
			};
		},
	);

	server.registerTool(
		"compare_designs",
		{
			title: "Compare the spreadsheet with the database",
			description:
				"Answer one question twice, from the company's old flat spreadsheet and from the normalized tables, and show where they differ and why: customers with two cities or two spellings, cells that hold several products, and products that one deleted order would erase. Use it when the user asks why the old spreadsheet was wrong or contradicts itself, or why the tables were split. For normal sales figures, use answer_business_question.",
			inputSchema: z.object({
				question: z
					.enum(COMPARISON_NAMES)
					.describe("The question to run on both designs. Use revenue_by_city for a question about cities"),
			}),
			outputSchema: z.object({
				question: z.enum(COMPARISON_NAMES),
				rows: z.array(
					z.object({
						label: z.string(),
						flat: z.number().nullable().describe("Revenue from the spreadsheet, or null if it has no such group"),
						normalized: z.number().nullable().describe("Revenue from the normalized tables"),
						difference: z.number().describe("flat minus normalized"),
					}),
				),
				anomalies: z.object({
					packedRows: z.number().int().describe("Spreadsheet rows with several products in one cell, which can't be added up"),
					customerConflicts: z.array(
						z.object({
							email: z.string(),
							namesInSpreadsheet: z.array(z.string()),
							citiesInSpreadsheet: z.array(z.string()),
							nameNow: z.string().nullable(),
							cityNow: z.string().nullable(),
						}),
					),
					productsLostIfOneOrderIsDeleted: z.array(z.string()),
				}),
			}),
			annotations: READ_ONLY,
		},
		async ({ question }) => {
			const result = await withSales("compare_designs", (query) =>
				compareDesigns(query, caller.orgId, question),
			);
			if (!result) return unavailable();
			if (!result.rows.length) return toolError(NO_DATA);
			const { rows, anomalies } = result;
			const text = [
				`${question}, in PKR: spreadsheet against normalized tables.`,
				...lines(rows),
				"",
				`Spreadsheet rows that pack several products into one cell, so they are missing from its totals: ${anomalies.packedRows}.`,
				...anomalies.customerConflicts.map(
					(c) =>
						`${c.email} appears with names ${c.namesInSpreadsheet.join(" / ")} and cities ${c.citiesInSpreadsheet.join(" / ")}. The spreadsheet repeats both on every row, so a change reached only some rows. The customers table stores them once: ${c.nameNow}, ${c.cityNow}, from the newest order.`,
				),
				...(anomalies.productsLostIfOneOrderIsDeleted.length
					? [
							`Sold in one order only, so deleting that order from the spreadsheet would erase the product: ${anomalies.productsLostIfOneOrderIsDeleted.join(", ")}.`,
						]
					: []),
			];
			return {
				content: [{ type: "text", text: text.join("\n") }],
				structuredContent: { question, rows, anomalies },
			};
		},
	);

	server.registerTool(
		"list_company_members",
		{
			title: "List company members",
			description:
				"List the people in the user's own company: name, email and role. Only company admins may use it. Use it when an admin asks who is in their company or who has which role. These are the user's colleagues, not customers: for customers, use answer_business_question.",
			inputSchema: z.object({}),
			outputSchema: z.object({
				members: z.array(z.object({ name: z.string(), email: z.string(), role: z.string() })),
			}),
			annotations: READ_ONLY,
		},
		async () => {
			// Checked here on every call. Hiding the tool would not stop a direct call.
			if (caller.role !== "admin") {
				return toolError(
					"403 Forbidden: only an admin of your company can list its members. Your role is member. Ask a company admin for the list. Trying again won't help.",
				);
			}
			const members = await listMembers(authDb, caller.orgId);
			const list = members.map((m) => `- ${m.name} <${m.email}>, ${m.role}`);
			return {
				content: [{ type: "text", text: [`${members.length} member(s):`, ...list].join("\n") }],
				structuredContent: { members },
			};
		},
	);

	return server;
}
