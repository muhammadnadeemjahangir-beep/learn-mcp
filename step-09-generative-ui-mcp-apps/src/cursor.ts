// The cursor that list_orders gives with a page: where the next page starts, and
// which filters it belongs to. It isn't a secret and gives no rights: the company
// always comes from the token, so another company's cursor still finds only your rows.
import { z } from "zod";
import type { OrderFilters, Position } from "./sales.ts";

const Contents = z.object({
	date: z.iso.date(),
	id: z.string().regex(/^\d{1,18}$/),
	filters: z.string(),
});

const nameOf = ({ from, to, customer, product, orderNo }: OrderFilters) =>
	JSON.stringify([from, to, customer?.toLowerCase(), product?.toLowerCase(), orderNo?.toUpperCase()].map((value) => value ?? null));

export function makeCursor(position: Position, filters: OrderFilters): string {
	const bytes = new TextEncoder().encode(JSON.stringify({ ...position, filters: nameOf(filters) }));
	return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Returns null for a cursor that is damaged, or that was made with other filters. */
export function readCursor(cursor: string, filters: OrderFilters): Position | null {
	try {
		const text = atob(cursor.replaceAll("-", "+").replaceAll("_", "/"));
		const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
		const contents = Contents.parse(JSON.parse(new TextDecoder().decode(bytes)));
		return contents.filters === nameOf(filters) ? { date: contents.date, id: contents.id } : null;
	} catch {
		return null;
	}
}
