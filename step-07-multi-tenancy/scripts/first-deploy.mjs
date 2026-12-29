// The first publish. Cloudflare won't create the Worker without its secrets, and
// a secret can't be set on a Worker that doesn't exist yet. So this makes a random
// sign-in secret, sends it with the deploy and deletes the file. It is never shown.
// The way to Neon isn't a secret here: Hyperdrive keeps that password.
// After this, publish with "npm run deploy", which keeps the secrets.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const address = "https://learn-mcp-step-07.muhammadnadeemjahangir.workers.dev/sign-in";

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

if (/id: "0{32}"/.test(readFileSync("cloudflare.config.ts", "utf8"))) {
	console.error("NOT PUBLISHED: cloudflare.config.ts has no Hyperdrive ID yet. Run: npm run hyperdrive:create");
	process.exit(1);
}

if (await isOnline()) {
	// A new secret would sign everyone out and make the token-signing key unreadable.
	console.error("The server is already online. Use: npm run deploy");
	process.exit(1);
}

const folder = mkdtempSync(join(tmpdir(), "step-07-"));
try {
	const file = join(folder, "secrets.env");
	writeFileSync(
		file,
		`BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}\n`,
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
