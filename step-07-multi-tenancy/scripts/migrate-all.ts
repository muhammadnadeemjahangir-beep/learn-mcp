// Runs the missing migrations on every customer database: the shared one, and each
// enterprise customer's own, which has a git-ignored file .env.tenant-<name>.
//   npm run db:migrate:all:dev   the dev branches
//   npm run db:migrate:all       the ones the online server uses
// One failure doesn't stop the others, and the end says which database is behind.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const dev = process.argv[2] === "dev";
const files = [
	dev ? ".env.step-07-dev" : ".env.step-07",
	...readdirSync(".")
		.filter((name) => /^\.env\.tenant-[a-z0-9]+(-dev)?$/.test(name) && name.endsWith("-dev") === dev)
		.sort(),
];

const failed = files.filter((file) => {
	console.log(`\n== ${file}`);
	const { status } = spawnSync(process.execPath, [`--env-file=${file}`, "scripts/db.ts", "migrate"], { stdio: "inherit" });
	return status !== 0;
});

console.log(`\n${files.length - failed.length} of ${files.length} databases are up to date.`);
if (failed.length) {
	console.error(`NOT up to date: ${failed.join(", ")}. Fix these before you publish.`);
	process.exitCode = 1;
}
