// The screens. Each one is a React page from widgets/, built into a single HTML file and
// served at its own ui:// address. A tool names that address, and the chat app shows the page.
import type { McpServer } from "@modelcontextprotocol/server";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
// Made by "npm run build:widgets".
import orderForm from "../widgets/dist/order-form.html?raw";
import ordersTable from "../widgets/dist/orders-table.html?raw";
import salesChart from "../widgets/dist/sales-chart.html?raw";

export const ORDERS_TABLE = "ui://stockroom/orders-table.html";
export const SALES_CHART = "ui://stockroom/sales-chart.html";
export const ORDER_FORM = "ui://stockroom/order-form.html";

const SCREENS = [
	["Orders table", ORDERS_TABLE, ordersTable, "A table for looking through orders and opening each one. Shown with the answer of list_orders."],
	["Sales chart", SALES_CHART, salesChart, "A line of sales by month, or bars by product or customer. Shown with the answer of get_sales_summary."],
	["Order form", ORDER_FORM, orderForm, "A form for picking a customer, products and quantities and saving a new order. Shown with the answer of open_order_form."],
] as const;

// A page is the same for every company and holds no data. The data comes from the tool,
// which has already checked who is asking.
export function registerScreens(server: McpServer) {
	for (const [name, uri, text, description] of SCREENS) {
		registerAppResource(server, name, uri, { description }, async () => ({
			// No outside addresses are listed, so the page can't load or send anything itself.
			contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text, _meta: { ui: { prefersBorder: true } } }],
		}));
	}
}
