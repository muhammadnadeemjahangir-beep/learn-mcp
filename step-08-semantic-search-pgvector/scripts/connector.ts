// Gives the server's database role a new random password, and puts it only where it
// is needed. It is never printed.
//   dev:  writes .env, so "npm run dev" logs in to the dev branch as this role
//   step: creates the Hyperdrive config for the online server and prints its ID
// A second word names an enterprise customer, such as "retailer": the same work for
// that customer's own database and its own binding, HYPERDRIVE_RETAILER.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Client } from "pg";

const ROLE = "sales_connector";

const [target, customer] = process.argv.slice(2);
const CONFIG = ["learn-mcp-step-08", customer].filter(Boolean).join("-");
const BINDING = ["HYPERDRIVE", customer?.toUpperCase()].filter(Boolean).join("_");
const url = URL.parse(process.env.DATABASE_URL ?? "");
const branch = process.env.NEON_BRANCH_ID;

// Runs cf without a shell, so nothing in the request needs quoting on any system.
const cf = (...args: string[]) =>
	spawnSync(process.execPath, ["node_modules/cf/bin/cf", ...args], { encoding: "utf8" });

async function setPassword(password: string) {
	const client = new Client({ connectionString: url!.href, connectionTimeoutMillis: 15_000 });
	await client.connect();
	try {
		const { rows } = await client.query("SELECT current_setting('neon.branch_id', true) AS branch");
		if (!branch || rows[0].branch !== branch) {
			throw new Error(`This is the wrong branch: ${rows[0].branch}. Expected ${branch}. Nothing was changed.`);
		}
		// ALTER ROLE takes no $1, so the value is escaped instead. It is our own random text.
		await client.query(`ALTER ROLE ${ROLE} PASSWORD ${client.escapeLiteral(password)}`);
	} finally {
		await client.end();
	}
}

try {
	if (target !== "dev" && target !== "step") throw new Error("Use dev or step");
	if (customer && !/^[a-z0-9]+$/.test(customer)) throw new Error("Use small letters and numbers for the customer");
	if (!url?.protocol.startsWith("postgres")) throw new Error("DATABASE_URL is empty. Paste it into the file first.");
	const password = randomBytes(32).toString("base64url");
	console.log(`Database: ${url.hostname}`);

	if (target === "dev") {
		await setPassword(password);
		url.username = ROLE;
		url.password = password;
		// Only this binding's line changes. The other databases keep theirs.
		const name = `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_${BINDING}=`;
		const others = (existsSync(".env") ? readFileSync(".env", "utf8") : "")
			.split(/\r?\n/)
			.filter((line) => line && !line.startsWith("#") && !line.startsWith(name));
		writeFileSync(
			".env",
			`# Made by "npm run connector:dev". Git ignores it. The dev branches, as the server's own role.\n${[...others, name + url.href].join("\n")}\n`,
		);
		console.log(`DONE: ${ROLE} has a new password, and .env holds it.`);
	} else {
		// A new password would lock out a config that already works, so look first.
		const list = cf("hyperdrive", "list");
		if (list.status !== 0) {
			throw new Error(`Cloudflare didn't answer. Sign in with "npx cf auth login" and try again.\n${list.stderr}`);
		}
		if (list.stdout.includes(`"${CONFIG}"`)) throw new Error(`Hyperdrive already has ${CONFIG}. Nothing was changed.`);
		await setPassword(password);
		const request = {
			name: CONFIG,
			origin: {
				scheme: "postgres",
				host: url.hostname,
				port: 5432,
				database: url.pathname.slice(1),
				user: ROLE,
				password,
			},
			// A cache doesn't see which company is asking, so it could give one company's
			// rows to another. Off, always.
			caching: { disabled: true },
		};
		const made = cf("hyperdrive", "create", "--body", JSON.stringify(request));
		const output = `${made.stdout}\n${made.stderr}`.replaceAll(password, "(hidden)");
		const id = /"id":\s*"([0-9a-f]{32})"/.exec(output)?.[1];
		if (made.status !== 0 || !id) throw new Error(`Hyperdrive wasn't created.\n${output}`);
		console.log(`\nDONE. Copy this ID into the chat (it isn't a secret): ${id}`);
	}
} catch (error) {
	console.error("NOT DONE:", (error as Error).message);
	process.exitCode = 1;
}
