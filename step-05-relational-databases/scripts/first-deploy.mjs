// The first publish. Cloudflare won't create the Worker without its secrets, and
// a secret can't be set on a Worker that doesn't exist yet. So this makes a random
// sign-in secret, takes the Neon connection string from .env.step-05, sends both
// with the deploy and deletes the file. Neither is ever shown.
// After this, publish with "npm run deploy", which keeps the secrets.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const address = "https://learn-mcp-step-05.muhammadnadeemjahangir.workers.dev/sign-in";

// A short network failure shouldn't stop the publish, so try a few times.
async function isOnline() {
	for (let attempt = 1; ; attempt++) {
		try {
			return (await fetch(address)).ok;
		} catch {
			if (attempt === 5) {
				console.error("NOT PUBLISHED: this computer can't reach the internet. Run the same command again.");
				process.exit(1);
			}
			console.log("No connection yet. Trying again...");
			await new Promise((resolve) => setTimeout(resolve, 3000));
		}
	}
}

const databaseUrl = process.env.DATABASE_URL ?? "";
if (!databaseUrl.startsWith("postgres")) {
	console.error("NOT PUBLISHED: paste the step-05 connection string into .env.step-05 first.");
	process.exit(1);
}

if (await isOnline()) {
	// A new secret would sign everyone out and make the token-signing key unreadable.
	console.error("The server is already online. Use: npm run deploy");
	process.exit(1);
}

const folder = mkdtempSync(join(tmpdir(), "step-05-"));
try {
	const file = join(folder, "secrets.env");
	writeFileSync(
		file,
		`BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}\nDATABASE_URL="${databaseUrl}"\n`,
	);
	// The shell is needed on Windows, where npx is a .cmd file.
	const { status } = spawnSync(`npx cf deploy --secrets-file "${file}"`, {
		shell: true,
		stdio: "inherit",
	});
	process.exitCode = status ?? 1;
	console.log(status === 0 ? "\nPUBLISHED" : "\nNOT PUBLISHED: copy the lines above into the chat.");
} finally {
	rmSync(folder, { recursive: true, force: true });
}
