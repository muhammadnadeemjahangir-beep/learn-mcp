// The embedder for unit tests and CI: no network, no login, and the same text always gives
// the same numbers. It counts shared words, and a short list tells it which words mean the
// same. The list was written for the question set, so a good score here says that our SQL,
// threshold and splitting work, and NOTHING about how good the real model is.
import { checkVectors, DIMENSIONS, type Embedder } from "./embed.ts";

const IGNORED = new Set(
	"a an and any are as at be before business by can customer do does for from get give he her how i if in is it its just may more much my needs of on or order our she shop some somebody something still than that the their them then they this to us used want was we what when which who will with without you your".split(" "),
);

// Each line is one meaning: the first word stands for all of them.
const SAME: Record<string, string> = {};
for (const line of [
	"discount off cut cheaper",
	"approval yes",
	"first never",
	"opened used once",
	"return back send bring",
	"damaged broken",
	"delivery arrived cartons",
	"report tell",
	"signature signed",
	"purchase po",
	"credit later",
	"alone own asking",
	"most biggest",
	"ramadan fasting",
	"satisfied like",
	"receipt bill",
	"late due",
]) {
	const [meaning, ...others] = line.split(" ");
	for (const word of [meaning!, ...others]) SAME[word] = meaning!;
}

// Small and fast, and the same words always give the same number (FNV-1a).
function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
	return h >>> 0;
}

const meaningOf = (word: string) => {
	if (SAME[word]) return SAME[word];
	// "returns", "returned" and "return" should count as one word.
	const stem = word.length > 4 ? word.replace(/(ing|ed|es|s)$/, "") : word;
	return SAME[stem] ?? stem;
};

export const testEmbedder: Embedder = {
	name: "test",
	async embed(texts) {
		const vectors = texts.map((text) => {
			const vector = new Array<number>(DIMENSIONS).fill(0);
			for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
				if (!IGNORED.has(word)) vector[hash(meaningOf(word)) % DIMENSIONS]! += 1;
			}
			const length = Math.hypot(...vector);
			// Cosine distance needs a direction, so a text with no known words gets a fixed one.
			if (!length) vector[0] = 1;
			return length ? vector.map((n) => n / length) : vector;
		});
		return checkVectors(vectors, texts.length);
	},
	policyThreshold: 0.21,
	productThreshold: 0.2,
};
