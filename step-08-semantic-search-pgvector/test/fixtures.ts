import type { Client } from "pg";
import { toVector } from "../src/search.ts";
import { testEmbedder } from "../src/test-embedder.ts";

export const SECRET = /secret|gwadar/i;

/**
 * Gives a company one customer, product and order of its own. They have the same ID
 * numbers as rows of the company `like`, so a join that forgot the company would mix them.
 */
export async function addSecretSales(db: Client, org: string, like: string) {
	const { rows } = await db.query(
		"SELECT order_id, customer_id FROM orders WHERE org_id = $1 ORDER BY order_id LIMIT 1",
		[like],
	);
	const { rows: products } = await db.query(
		"SELECT product_id, category_id FROM products WHERE org_id = $1 ORDER BY product_id LIMIT 1",
		[like],
	);
	const [o, p] = [rows[0], products[0]];
	await db.query("INSERT INTO customers VALUES ($1, $2, 'Sara Secret Shop', 'secret@sara.example', 'Gwadar')", [org, o.customer_id]);
	await db.query("INSERT INTO categories VALUES ($1, $2, 'Secret things')", [org, p.category_id]);
	await db.query("INSERT INTO products VALUES ($1, $2, $3, 'Secret Sauce', 100)", [org, p.product_id, p.category_id]);
	await db.query("INSERT INTO orders VALUES ($1, $2, 'SECRET-1', $3, '2026-06-15')", [org, o.order_id, o.customer_id]);
	await db.query("INSERT INTO order_items VALUES ($1, $2, $3, 7, 100)", [org, o.order_id, p.product_id]);
	await db.query("INSERT INTO company_settings VALUES ($1, 'USD', 1, 777)", [org]);
	await addMarkedMeaning(db, org, "Secret");
	await db.query("INSERT INTO staging.flat_sales VALUES ($1, 1, 'SECRET-1', '2026-06-15', 'Sara Secret Shop', 'secret@sara.example', 'Gwadar', 'Secret Sauce', 'Secret things', '100', '7')", [org]);
}

/**
 * Gives a company one policy document that carries its mark, and marks its product
 * descriptions. All companies get the same rule, so each is as close to a question as the others.
 */
export async function addMarkedMeaning(db: Client, org: string, mark: string) {
	const rule = `${mark} salesperson may give a discount of 10%`;
	const description = `${mark} soap for washing plates`;
	const [ruleVector, productVector] = (await testEmbedder.embed([rule, description])).map(toVector);
	const { rows } = await db.query("INSERT INTO policy_documents (org_id, name) VALUES ($1, $2) RETURNING document_id", [org, `${mark} rules`]);
	await db.query("INSERT INTO policy_passages VALUES ($1, $2, 1, $3, $4)", [org, rows[0].document_id, rule, ruleVector]);
	await db.query("UPDATE products SET description = $2, description_embedding = $3 WHERE org_id = $1", [org, description, productVector]);
}
