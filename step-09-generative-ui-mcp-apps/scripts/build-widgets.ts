// Builds each page in widgets/ into one HTML file with its code and styles inside.
// The chat app shows a page in a closed frame that can't fetch other files.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const root = join(import.meta.dirname, "../widgets");

// One build for each page, because a single file can hold only one.
for (const page of readdirSync(root).filter((name) => name.endsWith(".html"))) {
	await build({
		configFile: false,
		root,
		logLevel: "warn",
		plugins: [react(), viteSingleFile()],
		// The styles stay as written. For older browsers Vite would rewrite light-dark() to follow
		// the computer's dark mode, but a page must follow the chat app's.
		build: { cssTarget: "esnext", outDir: "dist", emptyOutDir: false, rolldownOptions: { input: join(root, page) } },
	});
	console.log(`Built widgets/dist/${page}`);
}
