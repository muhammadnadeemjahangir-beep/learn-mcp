// The shape of the answers that a screen shows. The tool checks its answer against the
// schema, and the React page in widgets/ uses the type, so the two can't drift apart.
import { z } from "zod";

// In the structured part too: some clients show the model only that.
export const CURRENCY = z
	.string()
	.nullable()
	.describe("Currency code of every amount here. Null when it isn't known: don't guess it");

export const ordersPage = z.object({
	currency: CURRENCY,
	orders: z.array(
		z.object({
			orderNo: z.string(),
			date: z.string(),
			customer: z.string(),
			city: z.string(),
			products: z.number().int().describe("How many different products are in the order"),
			items: z.array(z.string()).describe("Up to 5 of them, the most valuable first"),
			total: z.number().describe("The value of the whole order, in the company's currency"),
		}),
	),
	matching: z
		.object({ orders: z.number().int(), revenue: z.number() })
		.describe("All orders that fit the filters, on every page"),
	nextCursor: z.string().nullable().describe("Give this to get the next page. Null on the last page"),
});

export type OrdersPage = z.infer<typeof ordersPage>;

export const SUMMARY_NAMES = ["month", "product", "customer"] as const;

export const salesSummary = z.object({
	currency: CURRENCY,
	by: z.enum(SUMMARY_NAMES),
	rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
	more: z.boolean().describe("True when limit cut the list short. The total still counts everything"),
	total: z.object({ revenue: z.number(), orders: z.number().int(), units: z.number().int() }),
	dataFrom: z.string().nullable().describe("The company's first day with an order"),
	dataTo: z.string().nullable().describe("The company's last day with an order"),
});

export type SalesSummary = z.infer<typeof salesSummary>;

export const orderForm = z.object({
	currency: CURRENCY,
	today: z.string().describe("The date the order will get"),
	requestId: z.uuid().describe("For the form only: it sends this ID with every try to save its order"),
	customers: z.array(
		z.object({
			name: z.string(),
			city: z.string(),
			email: z.string().nullable().describe("Only when two customers share a name"),
		}),
	),
	products: z.array(z.object({ product: z.string(), price: z.number().describe("Today's catalog price") })),
	more: z.boolean().describe("True when the company has more customers or products than the form lists"),
	draft: z.object({
		customer: z.string().nullable(),
		items: z.array(z.object({ product: z.string(), quantity: z.number().int() })),
	}),
});

export type OrderFormData = z.infer<typeof orderForm>;

export const savedOrder = z.object({
	currency: CURRENCY,
	orderNo: z.string(),
	date: z.string(),
	customer: z.string(),
	city: z.string(),
	items: z.array(
		z.object({
			product: z.string(),
			quantity: z.number().int(),
			unitPrice: z.number().describe("Today's catalog price in the company's currency, now fixed for this order"),
			amount: z.number(),
		}),
	),
	total: z.number().describe("The value of the order, in the company's currency"),
	alreadySaved: z.boolean().describe("True when an earlier try with the same requestId had saved this order, so nothing new was saved"),
});

export type SavedOrder = z.infer<typeof savedOrder>;
