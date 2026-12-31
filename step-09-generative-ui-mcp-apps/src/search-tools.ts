// The tools that search by meaning, and the one that adds a document to search.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CommitError, forTenant, safeError } from "./db.ts";
import { MAX_CHARACTERS, readDocument, saveDocument } from "./documents.ts";
import { withName } from "./embed.ts";
import { searchPolicies, searchProducts } from "./search.ts";
import { READ_ONLY, type Services, toolError } from "./server.ts";
import { getSettings } from "./settings.ts";
import type { TenantContext } from "./tenant.ts";

const NOT_COVERED =
	"Nothing in the company's policies is close enough to this question. Tell the user that the policies don't cover it and that they should ask their manager. Don't answer from general knowledge, and don't guess a rule.";

const similarity = z.number().describe("How close in meaning, up to 1. It ranks results and isn't a chance of being right");

const question = z.string().trim().min(3).max(500);

export function registerSearchTools(server: McpServer, ctx: TenantContext, { sales, settings, embedder }: Services) {
	// Before the transaction, so no database connection waits for the model.
	const embedOne = async (text: string) => (await embedder.embed([text]))[0]!;

	server.registerTool(
		"search_sales_policy",
		{
			title: "Search the company's policies",
			description:
				'Find the rules in the user\'s own company\'s policy documents that answer a question, by meaning, so the words don\'t have to match. Use it for any question about what is allowed or how the company does things: discounts, returns, refunds, credit, payment terms. Ask it in the user\'s own words, one question at a time. It returns up to three rules, the closest first, each with its document and line. Read them all, answer only from the ones that really answer the question, and always cite them, such as "Returns policy, line 3". When abstained is true, or when no rule returned answers the question, say that the policies don\'t cover it.',
			inputSchema: z.object({ question: question.describe("The question in the user's own words, such as: can I give 15% off to a new customer?") }),
			outputSchema: z.object({
				abstained: z.boolean().describe("True when no rule is close enough. Then say that the policies don't cover it"),
				message: z.string(),
				passages: z.array(
					z.object({ document: z.string(), line: z.number().int(), text: z.string(), similarity }),
				),
			}),
			annotations: READ_ONLY,
		},
		async ({ question }) => {
			try {
				const vector = await embedOne(question);
				const passages = await forTenant(sales, (query) => searchPolicies(query, ctx.orgId, vector, embedder.policyThreshold));
				const abstained = passages.length === 0;
				const message = abstained ? NOT_COVERED : "Answer only from these rules, and cite the document and line of each one you use.";
				const text = [message, ...passages.map((p) => `- ${p.document}, line ${p.line} (similarity ${p.similarity}): ${p.text}`)];
				return { content: [{ type: "text", text: text.join("\n") }], structuredContent: { abstained, message, passages } };
			} catch (error) {
				console.error("search_sales_policy failed:", safeError(error));
				return toolError("The policies could not be searched just now. This doesn't mean that they don't cover the question. Try once more in a moment.");
			}
		},
	);

	server.registerTool(
		"find_products",
		{
			title: "Find products by meaning",
			description:
				'Find products in the user\'s own company\'s catalog by what they are for, from their descriptions. Use it when the user describes a need and not a name, such as "something to clean greasy plates". The closest come first. A close match isn\'t always a right one: read each description, offer only the products that fit, and name them exactly. If none fits, or the list is empty, say that the catalog has no such product. For sales figures of a product, use get_sales_summary.',
			inputSchema: z.object({
				need: question.describe("What the product is for or like, in the user's own words"),
				limit: z.number().int().min(1).max(10).default(3).describe("The most products to return, from 1 to 10"),
			}),
			outputSchema: z.object({
				currency: z.string().nullable().describe("Currency code of the prices. Null when it isn't known: don't guess it"),
				products: z.array(
					z.object({ product: z.string(), category: z.string(), description: z.string(), price: z.number().describe("Today's catalog price"), similarity }),
				),
			}),
			annotations: READ_ONLY,
		},
		async ({ need, limit }) => {
			try {
				const vector = await embedOne(need);
				const products = await forTenant(sales, (query) => searchProducts(query, ctx.orgId, vector, embedder.productThreshold, limit));
				// Only a label. The products are still right without it.
				const currency = await getSettings(settings, sales).then((s) => s?.currency ?? null, () => null);
				const text = products.length
					? products.map((p) => `- ${p.product} (${p.category}), ${p.price.toLocaleString("en-US")} ${currency ?? "(currency not known)"}, similarity ${p.similarity}: ${p.description}`)
					: ["No product in the company's catalog is close enough to this. Tell the user so, and don't invent one."];
				return { content: [{ type: "text", text: text.join("\n") }], structuredContent: { currency, products } };
			} catch (error) {
				console.error("find_products failed:", safeError(error));
				return toolError("The catalog could not be searched just now. Try once more in a moment.");
			}
		},
	);

	server.registerTool(
		"add_policy_document",
		{
			title: "Add or replace a policy document",
			description:
				"Save a document of company rules, so that everybody in the user's own company can search it with search_sales_policy. Only company admins may use it. A document with the same name is replaced completely, and its old rules are gone: tell the user that before you replace one. Call it only when the user asks for it, and pass their text word for word: don't shorten, correct or add rules. Each numbered line becomes one rule.",
			inputSchema: z.strictObject({
				name: z.string().trim().min(1).max(100).describe("The document's name, as it is cited, such as Returns policy"),
				// The size is checked below, so that the answer can say how to fix it.
				text: z.string().min(1).describe(`The whole document, one numbered rule on each line, up to ${MAX_CHARACTERS} characters`),
			}),
			outputSchema: z.object({ document: z.string(), rules: z.number().int(), replaced: z.boolean().describe("True when it replaced an older document with this name") }),
			// It can remove the older version, and the same call twice changes nothing more.
			annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
		},
		async ({ name, text }) => {
			if (ctx.role !== "admin") {
				return toolError("403 Forbidden: only an admin of your company can add policy documents. Your role is member. Ask a company admin. Trying again won't help.");
			}
			const read = readDocument(text);
			if ("problem" in read) return toolError(`${read.problem} Nothing was saved.`);
			const { rules } = read;
			try {
				const embeddings = await embedder.embed(rules.map((rule) => withName(name, rule.text)));
				const { replaced } = await forTenant(sales, (query) => saveDocument(query, ctx.orgId, name, rules, embeddings), "READ WRITE");
				return {
					content: [{ type: "text", text: `${replaced ? "Replaced" : "Saved"} "${name}" with ${rules.length} rule(s). Everybody in the company can search it now.` }],
					structuredContent: { document: name, rules: rules.length, replaced },
				};
			} catch (error) {
				console.error("add_policy_document failed:", safeError(error));
				return toolError(
					error instanceof CommitError
						? "The connection was lost while saving, so the document may or may not be saved. It is safe to send the same document again."
						: "The document could not be saved just now. Nothing was changed, and an older version is still there. Try once more in a moment.",
				);
			}
		},
	);
}
