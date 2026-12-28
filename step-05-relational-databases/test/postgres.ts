// Starts an empty Postgres for the test run and throws it away afterwards, so the
// tests run real SQL and never touch Neon. It needs Postgres installed on this
// computer. Without it, set TEST_DATABASE_URL to an empty Neon branch made for the run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { migrate } from "../db/migrate.ts";

function program(name: string): string {
	if (process.env.PG_BIN) return join(process.env.PG_BIN, name);
	const windows = "C:/Program Files/PostgreSQL";
	if (process.platform === "win32" && existsSync(windows)) {
		const versions = readdirSync(windows)
			.filter((v) => existsSync(join(windows, v, "bin", "initdb.exe")))
			.sort((a, b) => Number(b) - Number(a));
		if (versions[0]) return join(windows, versions[0], "bin", name);
	}
	return name;
}

export default async function setup() {
	const url = process.env.TEST_DATABASE_URL!;
	const port = process.env.TEST_POSTGRES_PORT;
	let stop = () => {};
	if (port) {
		const folder = mkdtempSync(join(tmpdir(), "step-05-postgres-"));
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
	const client = new Client({ connectionString: url });
	try {
		await client.connect();
		await migrate(client);
	} catch (error) {
		stop();
		throw error;
	} finally {
		await client.end();
	}
	return stop;
}
