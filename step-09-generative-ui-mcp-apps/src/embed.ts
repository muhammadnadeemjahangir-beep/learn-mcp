// Turns text into embeddings: 1,024 numbers that place a text by its meaning.
//
// The question and the stored passages must go through the SAME model. Each model has its
// own map of meanings, so numbers from two models can't be compared, even at equal length.
import { testEmbedder } from "./test-embedder.ts";

export const MODEL = "@cf/baai/bge-m3";
export const DIMENSIONS = 1024;
/** The most texts the model takes in one call. */
export const BATCH = 100;

/**
 * What a rule or a product is embedded as: its name goes in front. "Returns policy: Without a
 * receipt..." is easier to find than the rule alone, and a product can be found by its size,
 * which only its name has. The question set showed that both help. Questions go in as they are.
 */
export const withName = (name: string, text: string) => `${name}: ${text}`;

export type Embed = (texts: string[]) => Promise<number[][]>;

/**
 * An embedder, with the lowest similarity its search accepts. The two belong together:
 * each embedder has its own idea of "close", so a threshold tuned for one is wrong for another.
 */
export type Embedder = { name: "bge-m3" | "test"; embed: Embed; policyThreshold: number; productThreshold: number };

/** Fails loudly on anything but one good vector for each text. A wrong one would be saved and spoil every search. */
export function checkVectors(vectors: unknown, count: number): number[][] {
	if (!Array.isArray(vectors) || vectors.length !== count) {
		throw new Error(`Expected ${count} embeddings, got ${Array.isArray(vectors) ? vectors.length : "none"}`);
	}
	for (const vector of vectors) {
		if (!Array.isArray(vector) || vector.length !== DIMENSIONS || !vector.every(Number.isFinite)) {
			throw new Error(`An embedding doesn't have ${DIMENSIONS} numbers`);
		}
	}
	return vectors;
}

/** The real model. `run` is the Worker's AI binding, or the same call over HTTPS in a script. */
export const modelEmbedder = (run: (texts: string[]) => Promise<unknown>): Embedder => ({
	name: "bge-m3",
	async embed(texts) {
		const all: number[][] = [];
		for (let i = 0; i < texts.length; i += BATCH) {
			const batch = texts.slice(i, i + BATCH);
			const answer = (await run(batch)) as { data?: unknown } | null;
			all.push(...checkVectors(answer?.data, batch.length));
		}
		return all;
	},
	// Tuned with "npm run eval:retrieval". NOTES.md has the numbers.
	policyThreshold: 0.54,
	// Lower, because here the scores of right and wrong products overlap. So this only drops
	// what is far away, and the model decides from the descriptions which products fit.
	productThreshold: 0.47,
});

/** Picks the embedder from the EMBEDDER variable. Anything unknown is an error, never a guess. */
export function embedderFor(env: { EMBEDDER: string; AI: Pick<Ai, "run"> }): Embedder {
	if (env.EMBEDDER === "test") return testEmbedder;
	if (env.EMBEDDER === "bge-m3") return modelEmbedder((text) => env.AI.run(MODEL, { text }));
	throw new Error("EMBEDDER must be bge-m3 or test");
}
