import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyDemoSales } from "../db/seed.ts";
import { forTenant } from "../src/db.ts";
import { MAX_CHARACTERS, readDocument, splitRules } from "../src/documents.ts";
import { checkVectors, DIMENSIONS, embedderFor, modelEmbedder } from "../src/embed.ts";
import { searchPolicies, toVector } from "../src/search.ts";
import { testEmbedder } from "../src/test-embedder.ts";
import { callAs, connect, createTables, join, makeEnterprise, type Person, setRole, tokenFor } from "./helpers.ts";

const RULES = "1. A salesperson may give a discount of up to 10%.\n2. Unopened goods can be returned within 14 days.\n3. Saffron is never discounted.";

let db: Client; // skips row-level security, to prepare rows and look behind the tools
let ali: Person; // a distributor in the shared tables
let sara: Person; // its neighbour in the same tables
let rida: Person; // a retailer with its own database

beforeAll(async () => {
	await createTables();
	[ali, sara, rida] = [await connect("Ali"), await connect("Sara"), await connect("Rida")];
	await makeEnterprise(rida.orgId);
	db = new Client({ connectionString: env.TEST_DATABASE_URL });
	db.on("error", () => {});
	await db.connect();
	await copyDemoSales(db, ali.orgId);
	const { rows } = await db.query("SELECT product_id, description FROM products WHERE org_id = $1", [ali.orgId]);
	const vectors = await testEmbedder.embed(rows.map((r) => r.description));
	for (const [i, row] of rows.entries()) {
		await db.query("UPDATE products SET description_embedding = $3::vector WHERE org_id = $1 AND product_id = $2", [ali.orgId, row.product_id, toVector(vectors[i]!)]);
	}
	await add(ali, "Sales rules", RULES);
});
afterAll(() => db.end());

const add = (person: Person, name: string, text: string) => callAs(person, "add_policy_document", { name, text });
const ask = async (person: Person, question: string) => (await callAs(person, "search_sales_policy", { question })).structuredContent;

describe("embeddings", () => {
	it("are refused unless there is one for each text, with 1,024 real numbers", () => {
		const good = new Array(DIMENSIONS).fill(0.5);
		expect(checkVectors([good], 1)).toEqual([good]);
		for (const bad of [undefined, [], [good, good], [good.slice(1)], [[...good.slice(1), Number.NaN]], [[...good.slice(1), "1"]]]) {
			expect(() => checkVectors(bad, 1)).toThrow(/Expected 1|1024 numbers/);
		}
	});

	it("come from the real model in groups of 100, in the same order", async () => {
		const sizes: number[] = [];
		const { embed } = modelEmbedder(async (texts) => {
			sizes.push(texts.length);
			return { data: texts.map((t) => new Array(DIMENSIONS).fill(Number(t))) };
		});
		const vectors = await embed(Array.from({ length: 250 }, (_, i) => String(i)));
		expect(sizes).toEqual([100, 100, 50]);
		expect(vectors.map((v) => v[0])).toEqual(Array.from({ length: 250 }, (_, i) => i));
		await expect(modelEmbedder(async () => ({ data: [[1, 2]] })).embed(["x"])).rejects.toThrow("1024 numbers");
	});

	it("come from the test embedder here, and an unknown name is an error", () => {
		expect(embedderFor(env).name).toBe("test");
		const AI = { run: async () => ({}) } as never;
		expect(embedderFor({ EMBEDDER: "bge-m3", AI }).name).toBe("bge-m3");
		expect(() => embedderFor({ EMBEDDER: "", AI })).toThrow("EMBEDDER");
	});
});

describe("splitting a document", () => {
	it("makes one passage for each rule and keeps its line", () => {
		expect(splitRules("# Returns\n\n1. First rule\n   goes on here.\n2) Second rule.\n\nA note about nothing.\n- Third.")).toEqual([
			{ line: 3, text: "First rule goes on here." },
			{ line: 5, text: "Second rule." },
			{ line: 8, text: "Third." },
		]);
		expect(splitRules("No numbers here.\r\nOnly lines.")).toEqual([
			{ line: 1, text: "No numbers here." },
			{ line: 2, text: "Only lines." },
		]);
	});

	it("says what to do about a document that is empty or too large", () => {
		expect(readDocument("# Only a heading\n\n")).toMatchObject({ problem: expect.stringContaining("No rules") });
		expect(readDocument("x".repeat(MAX_CHARACTERS + 1))).toMatchObject({ problem: expect.stringContaining("too large") });
		expect(readDocument("1. a\n".repeat(101))).toMatchObject({ problem: expect.stringContaining("101 rules") });
		expect(readDocument(`1. fine\n2. ${"x".repeat(1001)}`)).toMatchObject({ problem: expect.stringContaining("line 2") });
	});
});

describe("search_sales_policy", () => {
	it("returns the rule with its document and line", async () => {
		const answer = await ask(ali, "How much discount may a salesperson give?");
		expect(answer.abstained).toBe(false);
		expect(answer.passages[0]).toMatchObject({ document: "Sales rules", line: 1, text: "A salesperson may give a discount of up to 10%." });
		expect(answer.passages.length).toBeLessThanOrEqual(3);
	});

	it("abstains when nothing is close, and tells the model to say so", async () => {
		const result = await callAs(ali, "search_sales_policy", { question: "Where is the office parking?" });
		expect(result.isError).toBeFalsy();
		expect(result.structuredContent).toMatchObject({ abstained: true, passages: [] });
		expect(result.content[0].text).toContain("policies don't cover it");
	});

	it("abstains for a company without documents", async () => {
		expect(await ask(await connect("Nobody"), "How much discount may a salesperson give?")).toMatchObject({ abstained: true });
	});
});

describe("find_products", () => {
	it("finds a product by what it is for, with its price", async () => {
		const { products } = (await callAs(ali, "find_products", { need: "washing greasy plates and pots" })).structuredContent;
		expect(products[0]).toMatchObject({ product: "Dish Soap 500ml", category: "Cleaning", price: expect.any(Number) });
	});

	it("returns nothing when nothing fits, and respects the limit", async () => {
		const none = await callAs(ali, "find_products", { need: "laptop computer" });
		expect(none.structuredContent.products).toEqual([]);
		expect(none.content[0].text).toContain("don't invent one");
		expect((await callAs(ali, "find_products", { need: "hot tea drink", limit: 1 })).structuredContent.products).toHaveLength(1);
	});
});

describe("add_policy_document", () => {
	it("replaces the older version completely", async () => {
		expect((await add(ali, "Delivery", "1. Lorries leave on Monday.\n2. Karachi gets lorries twice.")).structuredContent).toEqual({ document: "Delivery", rules: 2, replaced: false });
		expect((await add(ali, "Delivery", "1. Lorries leave on Friday.")).structuredContent).toEqual({ document: "Delivery", rules: 1, replaced: true });
		const { rows } = await db.query("SELECT p.line, p.content FROM policy_passages p JOIN policy_documents d USING (org_id, document_id) WHERE d.org_id = $1 AND d.name = 'Delivery'", [ali.orgId]);
		expect(rows).toEqual([{ line: 1, content: "Lorries leave on Friday." }]);
	});

	it("keeps the old version when saving the new one fails", async () => {
		const sales = { connectionString: env.HYPERDRIVE.connectionString, orgId: ali.orgId };
		const { saveDocument } = await import("../src/documents.ts");
		await expect(forTenant(sales, (query) => saveDocument(query, ali.orgId, "Sales rules", [{ line: 1, text: "Broken" }], [[1, 2, 3]]), "READ WRITE")).rejects.toThrow("dimensions");
		expect((await ask(ali, "How much discount may a salesperson give?")).passages[0].line).toBe(1);
	});

	it("is only for admins, and refuses what is too large", async () => {
		await setRole(ali, "member");
		try {
			const refused = await add(ali, "Mine", "1. Everything is free.");
			expect(refused.isError).toBe(true);
			expect(refused.content[0].text).toContain("403 Forbidden");
			// A member can still search.
			expect((await ask(ali, "How much discount may a salesperson give?")).abstained).toBe(false);
		} finally {
			await setRole(ali, "admin");
		}
		const large = await add(ali, "Large", "1. x\n".repeat(200));
		expect(large.isError).toBe(true);
		expect(large.content[0].text).toMatch(/too large.*Nothing was saved/);
	});
});

describe("one company's search never returns another's passage", () => {
	const SECRET = "A salesperson may give a discount of 44% in Gwadar.";
	const QUESTION = "What discount may a salesperson give in Gwadar?";

	it("in the shared tables and in a database of its own, in both directions", async () => {
		await add(sara, "Sales rules", `1. ${SECRET}`);
		await add(rida, "Sales rules", "1. A salesperson may give a discount of 5%.");
		// The same question. Sara's rule is by far the closest, and only Sara gets it.
		expect((await ask(sara, QUESTION)).passages.map((p: any) => p.text)).toEqual([SECRET]);
		expect(JSON.stringify(await ask(ali, QUESTION))).toContain("10%");
		expect(JSON.stringify(await ask(rida, QUESTION))).toContain("5%");
		for (const other of [ali, rida]) expect(JSON.stringify(await ask(other, QUESTION))).not.toContain("44%");
		// Replacing a document with the same name changed nobody else's.
		expect((await ask(ali, "How long can goods be returned?")).passages[0].line).toBe(2);
	});

	it("even from a query that forgot its company filter", async () => {
		const [vector] = await testEmbedder.embed([QUESTION]);
		const { rows } = await forTenant({ connectionString: env.HYPERDRIVE.connectionString, orgId: ali.orgId }, async (query) => ({
			rows: await query<{ org_id: string }>("SELECT org_id FROM policy_passages ORDER BY embedding <=> $1::vector", [toVector(vector!)]),
		}));
		expect(rows.length).toBeGreaterThan(0);
		expect(new Set(rows.map((r) => r.org_id))).toEqual(new Set([ali.orgId]));
		// And the filter alone is enough too, for a login that skips the policies.
		const passages = await forTenant({ connectionString: env.TEST_DATABASE_URL, orgId: ali.orgId }, (query) => searchPolicies(query, ali.orgId, vector!, 0));
		expect(JSON.stringify(passages)).not.toContain("44%");
	});

	it("for one person in two companies, each connection sees its own", async () => {
		await join(sara, ali.orgId);
		const asAli = { ...sara, token: await tokenFor(sara, ali.orgId) };
		expect(JSON.stringify(await ask(asAli, QUESTION))).not.toContain("44%");
		expect(JSON.stringify(await ask(sara, QUESTION))).toContain("44%");
	});
});
