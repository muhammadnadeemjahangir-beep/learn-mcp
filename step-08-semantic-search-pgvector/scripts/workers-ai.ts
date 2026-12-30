// The real model for scripts on this computer. The Worker uses its AI binding instead, so
// only these scripts need a token. It comes from the git-ignored file .env.workers-ai. It
// isn't called CLOUDFLARE_API_TOKEN, because cf would then use it for deploys too.
import { existsSync } from "node:fs";
import { type Embedder, MODEL, modelEmbedder } from "../src/embed.ts";

export function modelOverHttps(): Embedder {
	if (existsSync(".env.workers-ai")) process.loadEnvFile(".env.workers-ai");
	const { WORKERS_AI_API_TOKEN: token, WORKERS_AI_ACCOUNT_ID: account } = process.env;
	if (!token || !account) throw new Error("Put WORKERS_AI_API_TOKEN and WORKERS_AI_ACCOUNT_ID in .env.workers-ai first");
	return modelEmbedder(async (text) => {
		const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ text }),
		});
		const answer = (await response.json().catch(() => null)) as { result?: unknown; errors?: { message: string }[] } | null;
		if (!response.ok) throw new Error(`Workers AI answered ${response.status}: ${answer?.errors?.[0]?.message ?? "no details"}`);
		return answer?.result;
	});
}
