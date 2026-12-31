import { Fragment, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { OrdersPage } from "../../src/results.ts";
import { money, readAnswer, shortDate, useToolAnswer } from "./host.ts";
import "./styles.css";

const CANNOT_LOAD = "The next page could not be loaded. Try again.";

function OrdersTable() {
	const { app, args, answer } = useToolAnswer<OrdersPage>("Orders table");
	// The pages seen so far, so going back needs no new call.
	const [pages, setPages] = useState<OrdersPage[]>([]);
	const [at, setAt] = useState(0);
	const [open, setOpen] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [problem, setProblem] = useState("");

	useEffect(() => {
		if (!answer || !("data" in answer)) return;
		setPages([answer.data]);
		setAt(0);
		setOpen(null);
		setProblem("");
	}, [answer]);

	if (answer && "problem" in answer) return <p className="problem" role="alert">{answer.problem}</p>;
	const page = pages[at];
	if (!page) return <p className="muted" role="status">Loading the orders…</p>;
	if (!page.orders.length) return <p className="muted">No orders match.</p>;

	const { orders, matching, currency, nextCursor } = page;

	function show(index: number) {
		setAt(index);
		setOpen(null);
		setProblem("");
	}

	async function next() {
		if (pages[at + 1]) return show(at + 1);
		if (!app || !nextCursor) return;
		setLoading(true);
		setProblem("");
		try {
			// The chat app passes this on to our server, which checks the person and the
			// company again, as for any other call. The page never sees a token.
			const result = await app.callServerTool({ name: "list_orders", arguments: { ...args, cursor: nextCursor } });
			const more = readAnswer<OrdersPage>(result);
			if ("problem" in more) return setProblem(more.problem);
			setPages((seen) => [...seen, more.data]);
			show(at + 1);
		} catch {
			setProblem(CANNOT_LOAD);
		} finally {
			setLoading(false);
		}
	}

	return (
		<>
			<table>
				<caption className="muted">
					{matching.orders.toLocaleString("en")} {matching.orders === 1 ? "order" : "orders"}, worth {money(matching.revenue, currency)}
				</caption>
				<thead>
					<tr>
						<th scope="col">Order</th>
						<th scope="col">Date</th>
						<th scope="col">Customer</th>
						{/* The currency is said once, so the amounts still fit on a phone. */}
						<th scope="col" className="number">Total{currency && ` (${currency})`}</th>
					</tr>
				</thead>
				<tbody>
					{orders.map((order) => {
						const isOpen = open === order.orderNo;
						const toggle = () => setOpen(isOpen ? null : order.orderNo);
						const others = order.products - order.items.length;
						return (
							<Fragment key={order.orderNo}>
								<tr className="order" onClick={toggle}>
									<td>
										{/* A click here also reaches the row, which opens it. */}
										<button type="button" className="open" aria-expanded={isOpen}>{order.orderNo}</button>
									</td>
									<td className="date">{shortDate(order.date)}</td>
									<td>{order.customer}</td>
									<td className="number">{money(order.total, null)}</td>
								</tr>
								{isOpen && (
									<tr className="details">
										<td colSpan={4}>
											<span className="muted">{order.city}</span>
											<ul>
												{order.items.map((item) => <li key={item}>{item}</li>)}
												{others > 0 && <li className="muted">and {others} more</li>}
											</ul>
										</td>
									</tr>
								)}
							</Fragment>
						);
					})}
				</tbody>
			</table>
			{problem && <p className="problem" role="alert">{problem}</p>}
			{(at > 0 || nextCursor) && (
				<div className="pages">
					<button type="button" disabled={at === 0 || loading} onClick={() => show(at - 1)}>Newer</button>
					<span className="muted" role="status">{loading ? "Loading…" : `Page ${at + 1}`}</span>
					<button type="button" disabled={!nextCursor || loading} onClick={next}>Older</button>
				</div>
			)}
		</>
	);
}

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<OrdersTable />
	</StrictMode>,
);
