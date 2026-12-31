// A small stand-in for Claude or ChatGPT, for looking at a page with made-up data.
// Open /preview/?screen=orders, month, product or form. Add &state=empty, error, loading or lost,
// and &theme=dark for dark mode.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { OrderFormData, OrdersPage, SalesSummary, SavedOrder } from "../../src/results.ts";
import orderForm from "../dist/order-form.html?raw";
import ordersTable from "../dist/orders-table.html?raw";
import salesChart from "../dist/sales-chart.html?raw";

const query = new URLSearchParams(location.search);
const screen = query.get("screen") ?? "orders";
const state = query.get("state") ?? "full";
const theme = query.get("theme") === "dark" ? "dark" : "light";
document.documentElement.style.colorScheme = theme;

const CUSTOMERS = [["Karachi Corner Store", "Karachi"], ["Lahore Fresh Mart", "Lahore"], ["<b>Quetta</b> Traders & Sons", "Quetta"]] as const;

function ordersPage(first: number, nextCursor: string | null): OrdersPage {
	const orders = Array.from({ length: 5 }, (_, i) => {
		const [customer, city] = CUSTOMERS[(first + i) % 3]!;
		const items = ["40 x Basmati Rice 5kg", "12 x Black Tea 500g", "6 x Cooking Oil 3L"].slice(0, 1 + (i % 3));
		return { orderNo: `SO-${first - i}`, date: `2026-12-${20 - i}`, customer, city, products: items.length, items, total: 48250.5 - i * 7120 };
	});
	return { currency: "PKR", orders, matching: { orders: 10, revenue: 340000 }, nextCursor };
}

function summary(by: "month" | "product"): SalesSummary {
	const rows =
		by === "month"
			? [["2026-05", 212000], ["2026-06", 268000], ["2026-07", 241000], ["2026-08", 305000], ["2026-10", 288000], ["2026-11", 342000], ["2026-12", 410000]].map(([month, revenue]) => ({ month: month!, revenue: revenue! }))
			: [["Basmati Rice 5kg", 502000], ["Cooking Oil 3L", 390500], ["Black Tea 500g", 321000], ["Washing Powder 1kg", 180000], ["Dish Soap 750ml", 64000]].map(([product, revenue]) => ({ product: product!, revenue: revenue! }));
	const revenue = rows.reduce((sum, row) => sum + Number(row.revenue), 0);
	return { currency: "PKR", by, rows, more: false, total: { revenue, orders: 123, units: 2400 }, dataFrom: "2026-05-02", dataTo: "2026-12-28" };
}

const PRICES: Record<string, number> = { "Basmati Rice 5kg": 1850, "Black Tea 500g": 920.5, "Cooking Oil 3L": 1640 };
const form: OrderFormData = {
	currency: "PKR",
	today: "2026-12-31",
	requestId: crypto.randomUUID(),
	customers: CUSTOMERS.map(([name, city]) => ({ name, city, email: null })),
	products: Object.entries(PRICES).map(([product, price]) => ({ product, price })),
	more: false,
	draft: { customer: "lahore fresh mart", items: [{ product: "Basmati Rice 5kg", quantity: 10 }] },
};

const answer = (data: OrdersPage | SalesSummary | OrderFormData | SavedOrder) => ({ content: [{ type: "text" as const, text: "Sample data" }], structuredContent: data });

// Orders saved with the form in this preview. They are gone when the page is closed.
const savedOrders: SavedOrder[] = [];
const requests = new Map<string, SavedOrder>();

function save({ customer, items, requestId }: { requestId: string; customer: string; items: { product: string; quantity: number }[] }): SavedOrder {
	const earlier = requests.get(requestId);
	if (earlier) return { ...earlier, alreadySaved: true };
	const lines = items.map((item) => ({ ...item, unitPrice: PRICES[item.product]!, amount: PRICES[item.product]! * item.quantity }));
	const city = CUSTOMERS.find(([name]) => name === customer)![1];
	const order = { currency: "PKR", orderNo: `SO-${1011 + savedOrders.length}`, date: form.today, customer, city, items: lines, total: lines.reduce((sum, line) => sum + line.amount, 0), alreadySaved: false };
	savedOrders.push(order);
	requests.set(requestId, order);
	return order;
}

const sample = (): [string, OrdersPage | SalesSummary | OrderFormData] => {
	if (screen === "form") return [orderForm, form];
	if (screen === "month" || screen === "product") return [salesChart, state === "empty" ? { ...summary(screen), rows: [] } : summary(screen)];
	return [ordersTable, state === "empty" ? { currency: "PKR", orders: [], matching: { orders: 0, revenue: 0 }, nextCursor: null } : ordersPage(1010, "page-2")];
};

const [html, data] = sample();
const frame = document.querySelector("iframe")!;
const bridge = new AppBridge(null, { name: "Widget preview", version: "1.0.0" }, { serverTools: {}, updateModelContext: { text: {} } }, { hostContext: { theme } });
bridge.oncalltool = async ({ name, arguments: args }) => {
	console.log("The page calls", name, JSON.stringify(args));
	if (name === "create_order") {
		// Slow on purpose, to try a second press.
		await new Promise((resolve) => setTimeout(resolve, 2000));
		const order = save(args as Parameters<typeof save>[0]);
		// With &state=lost the first order is saved, but its answer never arrives.
		if (state === "lost" && !order.alreadySaved && savedOrders.length === 1) throw new Error("The connection was lost");
		return answer(order);
	}
	if (screen === "form") {
		const orders = savedOrders.map((o) => ({ orderNo: o.orderNo, date: o.date, customer: o.customer, city: o.city, products: o.items.length, items: o.items.map((i) => `${i.quantity} x ${i.product}`), total: o.total }));
		return answer({ currency: "PKR", orders, matching: { orders: orders.length, revenue: 0 }, nextCursor: null });
	}
	return answer(ordersPage(1005, null));
};
bridge.onupdatemodelcontext = async (update) => {
	console.log("The page tells the model", JSON.stringify(update));
	return {};
};
bridge.onsizechange = ({ height }) => {
	if (height) frame.style.height = `${height}px`;
};
const send = () => bridge.sendToolResult(answer(data));
// The form can be opened again, as when the user asks for a second order.
Object.assign(window, { openAgain: send });
bridge.oninitialized = () => {
	bridge.sendToolInput({ arguments: { limit: 5 } });
	if (state === "error") {
		bridge.sendToolResult({ isError: true, content: [{ type: "text", text: "The sales database could not be read just now. Try once more in a moment." }] });
	} else if (state !== "loading") send();
};
await bridge.connect(new PostMessageTransport(frame.contentWindow!, frame.contentWindow!));
frame.srcdoc = html;
