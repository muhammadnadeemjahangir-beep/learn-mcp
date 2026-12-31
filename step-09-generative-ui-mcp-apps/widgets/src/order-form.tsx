import type { App } from "@modelcontextprotocol/ext-apps";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { OrderFormData, OrdersPage, SavedOrder } from "../../src/results.ts";
import { money, readAnswer, shortDate, useToolAnswer } from "./host.ts";
import "./styles.css";

type Line = { id: number; product: string; quantity: string };
type Customer = OrderFormData["customers"][number];

const LOST = "No answer came back, so the order may or may not be saved. It is safe to try again: it can't be saved twice.";
// How long to wait for an answer, in milliseconds.
const WAIT = { timeout: 20_000 };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** What create_order needs: the name, or the email when two customers share the name. */
const idOf = (customer: Customer) => customer.email ?? customer.name;

/**
 * An order from today for the same customer, with the same products and quantities. The same
 * total isn't enough: two different orders can cost the same.
 */
async function findTwin(app: App, today: string, customer: Customer, items: { product: string; quantity: number }[]) {
	const result = await app.callServerTool({
		name: "list_orders",
		arguments: { customer: customer.name, from: today, limit: 50 },
	}, WAIT);
	const answer = readAnswer<OrdersPage>(result);
	if ("problem" in answer) throw new Error(answer.problem);
	const wanted = new Set(items.map((item) => `${item.quantity} x ${item.product}`));
	return answer.data.orders.find(
		(order) =>
			order.customer === customer.name &&
			order.city === customer.city &&
			order.products === wanted.size &&
			order.items.every((item) => wanted.has(item)),
	);
}

function Form({ app, data }: { app: App; data: OrderFormData }) {
	const { customers, products, draft, currency, today } = data;
	const nextId = useRef(1);
	const newLine = (product = "", quantity = "1"): Line => ({ id: nextId.current++, product, quantity });

	const [customerId, setCustomerId] = useState(() => {
		const named = customers.filter((c) => draft.customer && (same(c.name, draft.customer) || same(c.email ?? "", draft.customer)));
		return named.length === 1 ? idOf(named[0]!) : "";
	});
	const [lines, setLines] = useState<Line[]>(() => {
		const known = draft.items.map((item) => newLine(products.find((p) => same(p.product, item.product))?.product, String(item.quantity)));
		return known.length ? known : [newLine()];
	});
	const [saving, setSaving] = useState(false);
	const [problem, setProblem] = useState("");
	const [twin, setTwin] = useState("");
	const [declined, setDeclined] = useState(false);
	const [saved, setSaved] = useState<SavedOrder | null>(null);
	// State changes only at the next drawing. This changes at once, so even two very quick
	// presses start one save.
	const busy = useRef(false);
	// Every try to save this order carries the same ID, so the server can tell a second try
	// from a second order. The server made the ID, so it is the same if the chat is reopened.
	const requestId = useRef(data.requestId);
	const [tried, setTried] = useState(false);
	const form = useRef<HTMLFormElement>(null);

	const change = (id: number, part: Partial<Line>) => {
		setTwin("");
		setLines((now) => now.map((line) => (line.id === id ? { ...line, ...part } : line)));
	};
	const priceOf = (product: string) => products.find((p) => p.product === product)?.price ?? 0;
	// In hundredths while adding, because decimal fractions don't add up exactly.
	const total = lines.reduce((sum, line) => sum + Math.round(priceOf(line.product) * 100) * (Number(line.quantity) || 0), 0) / 100;

	async function save(sure = false) {
		if (busy.current || !form.current?.reportValidity()) return;
		const customer = customers.find((c) => idOf(c) === customerId);
		if (!customer) return;
		const items = lines.map((line) => ({ product: line.product, quantity: Number(line.quantity) }));
		busy.current = true;
		setSaving(true);
		setDeclined(false);
		setProblem("");
		setTwin("");
		try {
			// "Yes, save another" really is one more order, so it needs an ID of its own.
			if (sure) requestId.current = crypto.randomUUID();
			// After a try with no answer, the search could find this very order. The ID settles it.
			else if (!tried) {
				let found: Awaited<ReturnType<typeof findTwin>>;
				try {
					found = await findTwin(app, today, customer, items);
				} catch {
					return setProblem("Today's orders could not be checked, so nothing was saved. Try again in a moment.");
				}
				if (found) return setTwin(found.orderNo);
			}
			// The chat app passes this on to our server. It checks the person and the company
			// again, and takes the prices from the catalog, not from this page.
			setTried(true);
			const answer = readAnswer<SavedOrder>(
				await app.callServerTool({ name: "create_order", arguments: { customer: customerId, items, requestId: requestId.current } }, WAIT),
			);
			if ("problem" in answer) return setProblem(answer.problem);
			const order = answer.data;
			setSaved(order);
			// So the model knows it too, without a message in the chat. Not every app can do it.
			app.updateModelContext({
				content: [{ type: "text", text: `The user saved order ${order.orderNo} for ${order.customer} with the form. Total: ${money(order.total, order.currency)}. Don't save it again.` }],
			}).catch(() => {});
		} catch {
			setProblem(LOST);
		} finally {
			busy.current = false;
			setSaving(false);
		}
	}

	if (saved) {
		return (
			<div role="status">
				<p><strong>Order {saved.orderNo} is saved.</strong>{saved.alreadySaved && " The first try had worked, so no second order was made."}</p>
				<p className="muted">{saved.customer}, {saved.city}. {shortDate(saved.date)}.</p>
				<ul>
					{saved.items.map((item) => <li key={item.product}>{item.quantity} x {item.product}: {money(item.amount, saved.currency)}</li>)}
				</ul>
				<p>Total: <strong>{money(saved.total, saved.currency)}</strong></p>
			</div>
		);
	}

	return (
		// The frame around the page may block a real form submit, so the button only runs save().
		// The form element is here for its checks: every field filled in, with a whole number.
		<form ref={form} onSubmit={(event) => event.preventDefault()}>
			{/* While an order is being saved, nothing in the form can be changed or pressed. */}
			<fieldset disabled={saving}>
				<label>
					Customer
					<select required value={customerId} onChange={(event) => { setTwin(""); setCustomerId(event.target.value); }}>
						<option value="">Choose a customer</option>
						{customers.map((c) => <option key={`${idOf(c)} ${c.city}`} value={idOf(c)}>{c.name}, {c.city}{c.email && ` (${c.email})`}</option>)}
					</select>
				</label>
				{lines.map((line, i) => (
					<div className="line-item" key={line.id}>
						<label>
							Product {i + 1}
							<select required value={line.product} onChange={(event) => change(line.id, { product: event.target.value })}>
								<option value="">Choose a product</option>
								{products.map((p) => (
									// Each product may be in an order only once.
									<option key={p.product} value={p.product} disabled={lines.some((other) => other.id !== line.id && other.product === p.product)}>
										{p.product}, {money(p.price, currency)}
									</option>
								))}
							</select>
						</label>
						<label>
							Quantity
							<input required type="number" inputMode="numeric" min={1} max={10000} step={1} value={line.quantity} onChange={(event) => change(line.id, { quantity: event.target.value })} />
						</label>
						<button type="button" aria-label={`Remove product ${i + 1}`} disabled={lines.length === 1} onClick={() => { setTwin(""); setLines((now) => now.filter((l) => l.id !== line.id)); }}>✕</button>
					</div>
				))}
				<button type="button" disabled={lines.length >= Math.min(20, products.length)} onClick={() => { setTwin(""); setLines((now) => [...now, newLine()]); }}>Add a product</button>
				<p>Total at today's prices: <strong>{money(total, currency)}</strong></p>
				{data.more && <p className="muted">The lists show only the first names. For another customer or product, ask in the chat.</p>}
				{problem && <p className="problem" role="alert">{problem}</p>}
				{declined && <p role="status">This order was not saved. You can change it, or leave the form.</p>}
				{twin ? (
					<div role="alert">
						<p>Order {twin} from today has the same customer, products and quantities. Save this one as well?</p>
						<div className="choices">
							<button type="button" onClick={() => { setTwin(""); setDeclined(true); }}>No, don't save</button>
							<button type="button" onClick={() => save(true)}>Yes, save another</button>
						</div>
					</div>
				) : (
					<button type="button" className="main" onClick={() => save()}>{saving ? "Saving…" : tried ? "Try again" : "Save order"}</button>
				)}
			</fieldset>
		</form>
	);
}

function OrderForm() {
	const { app, answer } = useToolAnswer<OrderFormData>("Order form");
	// A new answer starts a new form.
	const [version, setVersion] = useState(0);
	useEffect(() => setVersion((now) => now + 1), [answer]);

	if (!answer || !app) return <p className="muted" role="status">Loading the form…</p>;
	if ("problem" in answer) return <p className="problem" role="alert">{answer.problem}</p>;
	return <Form key={version} app={app} data={answer.data} />;
}

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<OrderForm />
	</StrictMode>,
);
