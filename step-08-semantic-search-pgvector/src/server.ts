import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Auth } from "./auth.ts";
import { registerCompanyTools } from "./company-tools.ts";
import { makeCursor, readCursor } from "./cursor.ts";
import { CommitError, forTenant, type Query, type SalesDatabase, safeError } from "./db.ts";
import type { Embedder } from "./embed.ts";
import { createOrder } from "./orders.ts";
import {
	answerQuestion,
	COMPARISON_NAMES,
	compareDesigns,
	describeTables,
	listOrders,
	QUESTION_NAMES,
	QUESTIONS,
	type Row,
	SUMMARY_NAMES,
	summarizeSales,
} from "./sales.ts";
import { registerSearchTools } from "./search-tools.ts";
import { getSettings } from "./settings.ts";
import type { TenantContext } from "./tenant.ts";

export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

const NO_DATA = "Your company has no sales data yet. Tell the user; trying again won't help.";

const WRONG_ORDER = "from is after to. Swap the two dates and call again.";

const namePart = z.string().trim().min(1).max(100);

// The demo company sells in Pakistan, so its day starts there and not at 00:00 UTC.
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

// A price in the input is refused, not ignored. Otherwise the user would believe
// that the order was saved at the price they said.
const noOtherFields = {
	error: (issue: { code?: string }) =>
		issue.code === "unrecognized_keys"
			? "This field isn't allowed. The tool takes customer, items (product and quantity) and orderDate. The price always comes from the catalog and can't be set here: tell the user."
			: undefined,
};

// In the structured part too: some clients show the model only that.
const CURRENCY = z.string().nullable().describe("Currency code of every amount here. Null when it isn't known: don't guess it");

const day = z.iso.date("Use a real date written as YYYY-MM-DD.");

// isError tells the model the call failed, and the text tells it what to do next.
export function toolError(text: string) {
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

/** What the tools work with. The router has already picked the database. */
export type Services = {
	auth: Auth;
	authDb: D1Database;
	sales: SalesDatabase;
	/** Copies of company settings. */
	settings: KVNamespace;
	/** Turns text into numbers for the search by meaning. */
	embedder: Embedder;
	/** The server's public address, without a path. */
	origin: string;
};

// The handler calls this for every request, so no two requests share a server.
export function createServer(ctx: TenantContext, services: Services): McpServer {
	const { sales, settings } = services;
	const server = new McpServer({ name: "learn-mcp-step-08", version: "1.0.0" });

	// Runs a tool's queries. If the database can't be reached, the details go to the
	// log and the model gets words it can act on.
	async function withSales<T>(tool: string, work: (query: Query) => Promise<T>) {
		try {
			return await forTenant(sales, work);
		} catch (error) {
			console.error(`${tool} failed:`, safeError(error));
			return null;
		}
	}
	// The company's own currency, only as a label. An answer is still right without it.
	async function companyCurrency(tool: string) {
		try {
			return (await getSettings(settings, sales))?.currency ?? null;
		} catch (error) {
			console.error(`${tool}: no currency:`, safeError(error));
			return null;
		}
	}
	const moneyIn = (currency: string | null) => currency ?? "the company's currency (not known, so don't guess it)";
	const unavailable = () =>
		toolError("The sales database could not be read just now. Try once more in a moment.");

	server.registerTool(
		"describe_schema",
		{
			title: "Describe the sales database",
			description:
				"Show how the company's sales database is designed: each table, why it exists, its columns, its keys and rules, and how many rows the user's company has. Use it when the user asks how the data is organized, how tables connect, or what the database holds. For sales figures, use get_sales_summary.",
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
			const tables = await withSales("describe_schema", (query) => describeTables(query, ctx.orgId));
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
			description: `Get exact sales figures for the user's own company, in its own currency. Pick the question that fits what the user asks:\n${QUESTION_NAMES.map((name) => `- ${name}: ${QUESTIONS[name].meaning}`).join("\n")}\nFor "last month" or "this quarter", work out the dates and give from and to. Without dates it covers all sales. For totals by month, product or customer, use get_sales_summary. For single orders, use list_orders. If no question fits, say so instead of guessing a figure.`,
			inputSchema: z.object({
				question: z.enum(QUESTION_NAMES).describe("The name of the question"),
				from: day.optional().describe("First day to include, as YYYY-MM-DD"),
				to: day.optional().describe("Last day to include, as YYYY-MM-DD"),
				limit: z.number().int().min(1).max(50).default(12).describe("The most rows to return, from 1 to 50"),
			}),
			outputSchema: z.object({
				currency: CURRENCY,
				question: z.enum(QUESTION_NAMES),
				rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
				more: z.boolean().describe("True when limit cut the list short"),
				dataFrom: z.string().nullable().describe("The company's first day with an order"),
				dataTo: z.string().nullable().describe("The company's last day with an order"),
			}),
			annotations: READ_ONLY,
		},
		async ({ question, from, to, limit }) => {
			if (from && to && from > to) return toolError(WRONG_ORDER);
			const answer = await withSales("answer_business_question", (query) =>
				answerQuestion(query, ctx.orgId, question, { from, to, limit }),
			);
			if (!answer) return unavailable();
			if (!answer.dataFrom) return toolError(NO_DATA);
			const period = from || to ? `${from ?? answer.dataFrom} to ${to ?? answer.dataTo}` : "all sales";
			const currency = await companyCurrency("answer_business_question");
			const text = [
				`${QUESTIONS[question].meaning}, ${period}. Money is in ${moneyIn(currency)}.`,
				...(answer.rows.length ? lines(answer.rows) : ["Nothing matches in this period."]),
				...(answer.more ? ["There are more rows: raise limit to see them."] : []),
				`The company's sales data runs from ${answer.dataFrom} to ${answer.dataTo}.`,
			];
			return {
				content: [{ type: "text", text: text.join("\n") }],
				structuredContent: { question, currency, ...answer },
			};
		},
	);

	server.registerTool(
		"get_sales_summary",
		{
			title: "Summarize sales",
			description:
				'Get the user\'s own company\'s sales totals in its own currency, grouped by month, product or customer, with one exact total for the whole period. Months come in date order, products and customers with the most revenue first. Use it for "how much did we sell", "sales by month", "best products" and "best customers". For "last month" or "this quarter", work out the dates and give from and to. For single orders, use list_orders. For categories, cities, quiet customers and other questions, use answer_business_question.',
			inputSchema: z.object({
				by: z.enum(SUMMARY_NAMES).describe("What each row stands for"),
				from: day.optional().describe("First day to include, as YYYY-MM-DD"),
				to: day.optional().describe("Last day to include, as YYYY-MM-DD"),
				limit: z.number().int().min(1).max(50).default(20).describe("The most rows to return, from 1 to 50"),
			}),
			outputSchema: z.object({
				currency: CURRENCY,
				by: z.enum(SUMMARY_NAMES),
				rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
				more: z.boolean().describe("True when limit cut the list short. The total still counts everything"),
				total: z.object({ revenue: z.number(), orders: z.number().int(), units: z.number().int() }),
				dataFrom: z.string().nullable().describe("The company's first day with an order"),
				dataTo: z.string().nullable().describe("The company's last day with an order"),
			}),
			annotations: READ_ONLY,
		},
		async ({ by, from, to, limit }) => {
			if (from && to && from > to) return toolError(WRONG_ORDER);
			const summary = await withSales("get_sales_summary", (query) =>
				summarizeSales(query, ctx.orgId, by, { from, to, limit }),
			);
			if (!summary) return unavailable();
			if (!summary.dataFrom) return toolError(NO_DATA);
			const { total } = summary;
			const period = from || to ? `${from ?? summary.dataFrom} to ${to ?? summary.dataTo}` : "all sales";
			const currency = await companyCurrency("get_sales_summary");
			const text = [
				`Sales by ${by}, ${period}. Money is in ${moneyIn(currency)}.`,
				`Total: ${cell(total.revenue)} from ${cell(total.orders)} orders and ${cell(total.units)} units.`,
				...lines(summary.rows),
				...(summary.more ? ["There are more rows: raise limit to see them. The total counts all of them."] : []),
				`The company's sales data runs from ${summary.dataFrom} to ${summary.dataTo}.`,
			];
			return {
				content: [{ type: "text", text: text.join("\n") }],
				structuredContent: { by, currency, ...summary },
			};
		},
	);

	server.registerTool(
		"list_orders",
		{
			title: "List orders",
			description:
				"List the user's own company's orders, newest first, one page at a time, with the customer, the products and the total. Filter by dates, customer, product or order number. If an order number gives nothing, the user's company has no such order: say so, and don't guess why. The answer also gives the number and value of all matching orders, so you don't need every page to answer \"how many\" or \"how much\". For the next page, call again with the same filters and the nextCursor you got. For totals by month, product or customer, use get_sales_summary.",
			inputSchema: z.object({
				from: day.optional().describe("First order date to include, as YYYY-MM-DD"),
				to: day.optional().describe("Last order date to include, as YYYY-MM-DD"),
				customer: namePart.optional().describe("Part of a customer's name, such as karachi"),
				product: namePart.optional().describe("Part of a product's name. Finds orders that contain it"),
				orderNo: z.string().trim().min(1).max(50).optional().describe("One whole order number, such as SO-1001"),
				cursor: z.string().max(1000).optional().describe("nextCursor from the page before. Leave it out for the first page"),
				limit: z.number().int().min(1).max(50).default(20).describe("Orders on each page, from 1 to 50"),
			}),
			outputSchema: z.object({
				currency: CURRENCY,
				orders: z.array(
					z.object({
						orderNo: z.string(),
						date: z.string(),
						customer: z.string(),
						city: z.string(),
						products: z.number().int().describe("How many different products are in the order"),
						items: z.array(z.string()).describe("Up to 5 of them, the most valuable first"),
						total: z.number().describe("The value of the whole order, in the company's currency"),
					}),
				),
				matching: z
					.object({ orders: z.number().int(), revenue: z.number() })
					.describe("All orders that fit the filters, on every page"),
				nextCursor: z.string().nullable().describe("Give this to get the next page. Null on the last page"),
			}),
			annotations: READ_ONLY,
		},
		async ({ cursor, limit, ...filters }) => {
			if (filters.from && filters.to && filters.from > filters.to) return toolError(WRONG_ORDER);
			const after = cursor === undefined ? null : readCursor(cursor, filters);
			if (cursor !== undefined && !after) {
				return toolError(
					"This cursor doesn't fit. Use nextCursor exactly as you got it, with the same filters, or leave cursor out to start from the first page.",
				);
			}
			const page = await withSales("list_orders", (query) => listOrders(query, ctx.orgId, filters, after, limit));
			if (!page) return unavailable();
			const { orders, matching, next } = page;
			const nextCursor = next && makeCursor(next, filters);
			const currency = await companyCurrency("list_orders");
			const text = [
				`${cell(matching.orders)} matching orders, worth ${cell(matching.revenue)}. Money is in ${moneyIn(currency)}. This page has ${orders.length}, newest first.`,
				...orders.map(
					(o) =>
						`- ${o.orderNo}, ${o.date}, ${o.customer} (${o.city}): ${cell(o.total)}. ${o.items.join("; ")}${o.products > o.items.length ? `; and ${o.products - o.items.length} more` : ""}`,
				),
				nextCursor ? `For the next page, use the same filters and cursor: ${nextCursor}` : "This is the last page.",
			];
			return {
				content: [{ type: "text", text: text.join("\n") }],
				structuredContent: { currency, orders, matching, nextCursor },
			};
		},
	);

	server.registerTool(
		"create_order",
		{
			title: "Create an order",
			description:
				"Save a new order for one of the user's own company's customers. This changes the company's records, so call it only when the user asks to add an order, and with the customer, products and quantities they gave: ask for anything missing. The price of each product is always today's catalog price. If the user names another price, don't call this: tell them it can't be set here and ask how to go on. Afterwards, tell the user the order number, the prices used and the total. Each call saves another order, so never repeat a call that worked.",
			inputSchema: z.strictObject(
				{
					customer: namePart.describe("The customer's full name, or their email if two share a name"),
					items: z
						.array(
							z.strictObject(
								{
									product: namePart.describe("The product's full name, such as Basmati Rice 5kg"),
									quantity: z.number().int().min(1).max(10_000).describe("How many, a whole number from 1"),
								},
								noOtherFields,
							),
						)
						.min(1)
						.max(20)
						.describe("Each product once, 1 to 20 products"),
					orderDate: day.optional().describe("The day of the order, as YYYY-MM-DD. Leave it out for today. Not in the future"),
				},
				noOtherFields,
			),
			outputSchema: z.object({
				currency: CURRENCY,
				orderNo: z.string(),
				date: z.string(),
				customer: z.string(),
				city: z.string(),
				items: z.array(
					z.object({
						product: z.string(),
						quantity: z.number().int(),
						unitPrice: z.number().describe("Today's catalog price in the company's currency, now fixed for this order"),
						amount: z.number(),
					}),
				),
				total: z.number().describe("The value of the order, in the company's currency"),
			}),
			// It adds a row and never changes or removes one, but two calls make two orders.
			annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
		},
		async ({ customer, items, orderDate = today() }) => {
			if (orderDate > today()) {
				return toolError(`The order date ${orderDate} is in the future. Today is ${today()}. Nothing was saved. Ask the user for the right date.`);
			}
			try {
				const result = await forTenant(
					sales,
					(query) => createOrder(query, ctx.orgId, { customer, items, orderDate }),
					"READ WRITE",
				);
				if ("problem" in result) return toolError(`${result.problem} Nothing was saved.`);
				const { order } = result;
				const currency = await companyCurrency("create_order");
				const text = [
					`Saved order ${order.orderNo} for ${order.customer} (${order.city}), dated ${order.date}.`,
					...order.items.map((i) => `- ${cell(i.quantity)} x ${i.product} at ${cell(i.unitPrice)} = ${cell(i.amount)}`),
					`Total: ${cell(order.total)}. Money is in ${moneyIn(currency)}.`,
				];
				return { content: [{ type: "text", text: text.join("\n") }], structuredContent: { ...order, currency } };
			} catch (error) {
				console.error("create_order failed:", safeError(error));
				return toolError(
					error instanceof CommitError
						? "The connection was lost while saving, so the order may or may not exist. Look for it with list_orders before you try again."
						: "The order could not be saved just now. Nothing was saved, not even a part of it. Try once more in a moment.",
				);
			}
		},
	);

	server.registerTool(
		"compare_designs",
		{
			title: "Compare the spreadsheet with the database",
			description:
				"Answer one question twice, from the company's old flat spreadsheet and from the normalized tables, and show where they differ and why: customers with two cities or two spellings, cells that hold several products, and products that one deleted order would erase. Use it when the user asks why the old spreadsheet was wrong or contradicts itself, or why the tables were split. For normal sales figures, use get_sales_summary.",
			inputSchema: z.object({
				question: z
					.enum(COMPARISON_NAMES)
					.describe("The question to run on both designs. Use revenue_by_city for a question about cities"),
			}),
			outputSchema: z.object({
				currency: CURRENCY,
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
				compareDesigns(query, ctx.orgId, question),
			);
			if (!result) return unavailable();
			if (!result.rows.length) return toolError(NO_DATA);
			const { rows, anomalies } = result;
			const currency = await companyCurrency("compare_designs");
			const text = [
				`${question}, in ${moneyIn(currency)}: spreadsheet against normalized tables.`,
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
				structuredContent: { question, currency, rows, anomalies },
			};
		},
	);

	registerCompanyTools(server, ctx, services);
	registerSearchTools(server, ctx, services);

	return server;
}
