// Starts an empty Postgres for the test run and throws it away afterwards, so the
// tests run real SQL and never touch Neon. It needs Postgres installed on this
// computer. Without it, set TEST_DATABASE_URL to an empty Neon branch made for the run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { migrate } from "../db/migrate.ts";

function program(name: string): string {
	if (process.env.PG_BIN) return join(process.env.PG_BIN, name);
	// The tests need pgvector too. On Windows, conda-forge has Postgres with it:
	// conda create -p %USERPROFILE%/pg16-pgvector -c conda-forge --override-channels postgresql=16 pgvector
	const withVector = join(homedir(), "pg16-pgvector", "Library", "bin");
	if (process.platform === "win32" && existsSync(join(withVector, "initdb.exe"))) return join(withVector, name);
	const windows = "C:/Program Files/PostgreSQL";
	if (process.platform === "win32" && existsSync(windows)) {
		const versions = readdirSync(windows)
			.filter((v) => existsSync(join(windows, v, "bin", "initdb.exe")))
			.sort((a, b) => Number(b) - Number(a));
		if (versions[0]) return join(windows, versions[0], "bin", name);
	}
	return name;
}

// Makes the tables and the two logins. Logins belong to the whole server, so the second
// database finds them there already.
async function prepare(url: string) {
	const client = new Client({ connectionString: url });
	await client.connect();
	try {
		await migrate(client);
		const password = client.escapeLiteral(process.env.TEST_CONNECTOR_PASSWORD!);
		await client.query(`ALTER ROLE sales_connector PASSWORD ${password}`);
		// Whoever ran the migrations may skip row-level security. So the tables get an
		// owner who can't.
		const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'test_owner'");
		if (!rowCount) await client.query(`CREATE ROLE test_owner LOGIN PASSWORD ${password}`);
		await client.query("GRANT test_owner TO CURRENT_USER");
		await client.query("GRANT USAGE, CREATE ON SCHEMA public, staging TO test_owner");
		for (const table of ["customers", "categories", "products", "orders", "order_items", "company_settings", "policy_documents", "policy_passages", "staging.flat_sales"]) {
			await client.query(`ALTER TABLE ${table} OWNER TO test_owner`);
		}
	} finally {
		await client.end();
	}
}

export default async function setup() {
	const url = process.env.TEST_DATABASE_URL!;
	const port = process.env.TEST_POSTGRES_PORT;
	let stop = () => {};
	if (port) {
		const folder = mkdtempSync(join(tmpdir(), "step-09-postgres-"));
		const data = join(folder, "data");
		// Output is ignored: on Windows, a server that inherits it would keep this waiting.
		const run = (name: string, ...args: string[]) =>
			execFileSync(program(name), args, { stdio: "ignore" });
		stop = () => {
			try {
				run("pg_ctl", "-D", data, "-m", "immediate", "-w", "stop");
			} catch {
				// It never started, so there is nothing to stop.
			}
			rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
		};
		try {
			run("initdb", "-D", data, "-U", "test", "-A", "trust", "-E", "UTF8", "--locale=C");
			// Only this computer can connect, and only while the tests run.
			run("pg_ctl", "-D", data, "-l", join(folder, "log"), "-w", "-o", `-p ${port} -c listen_addresses=127.0.0.1`, "start");
		} catch (error) {
			stop();
			throw new Error("Could not start a test Postgres. Install Postgres, or set TEST_DATABASE_URL to an empty Neon branch made for this run.", { cause: error });
		}
	}
	try {
		await prepare(url);
		// The enterprise customer's own database, with the same migrations and logins.
		const retailer = new URL(url);
		retailer.pathname = "/retailer";
		const client = new Client({ connectionString: url });
		await client.connect();
		try {
			await client.query("CREATE DATABASE retailer");
		} finally {
			await client.end();
		}
		await prepare(retailer.href);
	} catch (error) {
		stop();
		throw error;
	}
	return stop;
}
