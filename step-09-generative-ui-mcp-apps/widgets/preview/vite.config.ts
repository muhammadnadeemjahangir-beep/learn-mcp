import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Only for looking at the pages on this computer. It is never deployed.
export default defineConfig({
	root: fileURLToPath(new URL("..", import.meta.url)),
	// Vite does not watch its own output folder, and here widgets/dist must be watched.
	build: { outDir: "preview/dist" },
	server: { port: 5199, strictPort: true, open: false },
});
