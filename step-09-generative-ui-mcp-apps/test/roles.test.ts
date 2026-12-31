import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const BUSINESS_TABLES = ["categories", "company_settings", "customers", "flat_sales", "order_items", "orders", "policy_documents", "policy_passages", "products"];

let owner: Client;
let server: Client; // logs in exactly as the Worker does

beforeAll(async () => {
	owner = new Client({ connectionString: env.TEST_DATABASE_URL });
	server = new Client({ connectionString: env.HYPERDRIVE.connectionString });
	for (const client of [owner, server]) {
		client.on("error", (error) => console.log("Test connection closed:", error.message));
		await client.connect();
	}
});
afterAll(() => Promise.all([owner.end(), server.end()]));

describe("the server's database role", () => {
	it("is the one the Worker logs in with", async () => {
		expect((await server.query("SELECT current_user AS name")).rows).toEqual([{ name: "sales_connector" }]);
	});

	it("can't skip row-level security, make roles or databases, or borrow another role's rights", async () => {
		const { rows } = await owner.query(
			"SELECT rolbypassrls, rolsuper, rolcreaterole, rolcreatedb, (SELECT count(*)::int FROM pg_auth_members WHERE member = r.oid) AS memberships FROM pg_roles AS r WHERE rolname = 'sales_connector'",
		);
		expect(rows).toEqual([
			{ rolbypassrls: false, rolsuper: false, rolcreaterole: false, rolcreatedb: false, memberships: 0 },
		]);
	});

	it("has exactly the rights its tools use", async () => {
		const { rows } = await owner.query(
			"SELECT table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS rights FROM information_schema.role_table_grants WHERE grantee = 'sales_connector' GROUP BY table_name ORDER BY table_name",
		);
		expect(rows).toEqual(
			BUSINESS_TABLES.map((table_name) => ({
				table_name,
				rights: table_name === "company_settings" || table_name === "policy_documents" ? "INSERT, SELECT, UPDATE" : table_name === "policy_passages" ? "DELETE, INSERT, SELECT" : table_name.startsWith("order") ? "INSERT, SELECT" : "SELECT",
			})),
		);
	});

	it.each([
		["make a table", "CREATE TABLE extra (id int)"],
		["make a table in staging", "CREATE TABLE staging.extra (id int)"],
		["change a table", "ALTER TABLE orders ADD COLUMN extra text"],
		["drop a table", "DROP TABLE order_items"],
		["empty a table", "TRUNCATE order_items"],
		["change a price", "UPDATE products SET price = 1"],
		["delete orders", "DELETE FROM orders"],
		["read the list of migrations", "SELECT * FROM schema_migrations"],
		["become the owner", "SET ROLE test"],
	])("can't %s", async (_, sql) => {
		await expect(server.query(sql)).rejects.toThrow(/permission denied|must be owner/);
	});
});
