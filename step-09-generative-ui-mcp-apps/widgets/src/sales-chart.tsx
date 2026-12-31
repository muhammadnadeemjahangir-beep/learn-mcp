import { type PointerEvent, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import type { SalesSummary } from "../../src/results.ts";
import { money, useToolAnswer } from "./host.ts";
import "./styles.css";

type Bar = { name: string; revenue: number };

const monthName = (month: string) =>
	new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

/** A month with no sales has no row. Without a zero there, the line would hide the gap. */
function everyMonth(bars: Bar[]): Bar[] {
	const known = new Map(bars.map((bar) => [bar.name, bar.revenue]));
	const last = bars.at(-1)?.name ?? "";
	const months: Bar[] = [];
	for (let month = bars[0]?.name ?? "~"; month <= last; ) {
		months.push({ name: month, revenue: known.get(month) ?? 0 });
		const [year, number] = month.split("-").map(Number) as [number, number];
		month = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
	}
	return months;
}

/** A round number at or above the highest value, for the top of the scale. */
function roundUp(value: number) {
	const size = 10 ** Math.floor(Math.log10(value || 1));
	return ([1, 2, 4, 5, 10].find((step) => step * size >= value) ?? 10) * size;
}

const short = new Intl.NumberFormat("en", { notation: "compact" });

// Months follow each other, so a line shows how sales moved from one to the next.
function Line({ months, currency }: { months: Bar[]; currency: string | null }) {
	const [chosen, setChosen] = useState<number | null>(null);
	const [width, height, left, right, top, bottom] = [360, 200, 44, 16, 26, 24];
	const highest = roundUp(Math.max(...months.map((m) => m.revenue)));
	const x = (i: number) => (months.length === 1 ? (left + width - right) / 2 : left + (i * (width - left - right)) / (months.length - 1));
	const y = (value: number) => height - bottom - (value / highest) * (height - top - bottom);

	const at = chosen ?? months.length - 1;
	const point = months[at]!;
	const pick = (event: PointerEvent<SVGSVGElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		const place = ((event.clientX - box.left) / box.width) * width;
		const nearest = Math.round(((place - left) / (width - left - right)) * (months.length - 1));
		setChosen(Math.min(months.length - 1, Math.max(0, nearest || 0)));
	};
	// Only as many month names as fit without touching.
	const every = Math.ceil(months.length / 4);
	// The year is in the line above the chart. Under it, the year is only needed when there are two.
	const oneYear = new Set(months.map((m) => m.name.slice(0, 4))).size === 1;
	const label = (month: string) => (oneYear ? monthName(month).split(" ")[0] : monthName(month));

	return (
		<>
			<p role="status"><strong>{money(point.revenue, currency)}</strong> <span className="muted">in {monthName(point.name)}</span></p>
			<svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Line chart of sales by month. The numbers are in the table below." onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setChosen(null)}>
				{[0, highest / 2, highest].map((value) => (
					<g key={value}>
						<line className="grid" x1={left} x2={width - right} y1={y(value)} y2={y(value)} />
						<text x={left - 6} y={y(value) + 4} textAnchor="end">{short.format(value)}</text>
					</g>
				))}
				{months.map((m, i) => (months.length - 1 - i) % every === 0 && (
					<text key={m.name} x={x(i)} y={height - 6} textAnchor={i === months.length - 1 && i > 0 ? "end" : "middle"}>{label(m.name)}</text>
				))}
				<line className="grid" x1={x(at)} x2={x(at)} y1={top} y2={height - bottom} />
				<polyline className="line" points={months.map((m, i) => `${x(i)},${y(m.revenue)}`).join(" ")} />
				<circle className="dot" cx={x(at)} cy={y(point.revenue)} r="5" />
			</svg>
			<details>
				<summary>Show the numbers</summary>
				<table>
					<thead><tr><th scope="col">Month</th><th scope="col" className="number">Sales{currency && ` (${currency})`}</th></tr></thead>
					<tbody>
						{months.map((m) => <tr key={m.name}><td>{monthName(m.name)}</td><td className="number">{money(m.revenue, null)}</td></tr>)}
					</tbody>
				</table>
			</details>
		</>
	);
}

// Products and customers have no order in time, so bars compare their sizes.
function Bars({ bars, by }: { bars: Bar[]; by: string }) {
	const highest = Math.max(...bars.map((bar) => bar.revenue)) || 1;
	return (
		<ol className="bars" aria-label={`Sales by ${by}, the largest first`}>
			{bars.map((bar, i) => (
				// Two customers may share a name, so the place in the list is part of the key.
				<li key={`${i} ${bar.name}`}>
					<span>{bar.name}</span>
					<span className="number">{money(bar.revenue, null)}</span>
					<span className="bar" style={{ width: `${(bar.revenue / highest) * 100}%` }} />
				</li>
			))}
		</ol>
	);
}

function SalesChart() {
	const { answer } = useToolAnswer<SalesSummary>("Sales chart");
	if (!answer) return <p className="muted" role="status">Loading the sales…</p>;
	if ("problem" in answer) return <p className="problem" role="alert">{answer.problem}</p>;

	const { by, rows, total, currency, more } = answer.data;
	if (!rows.length) return <p className="muted">There are no sales in this period.</p>;
	const bars = rows.map((row) => ({ name: String(row[by]), revenue: Number(row.revenue) }));

	return (
		<>
			<p className="muted heading">
				Sales by {by}{by !== "month" && currency && ` (${currency})`}. Total: {money(total.revenue, currency)} from {total.orders.toLocaleString("en")} {total.orders === 1 ? "order" : "orders"}.
			</p>
			{by === "month" ? <Line months={everyMonth(bars)} currency={currency} /> : <Bars bars={bars} by={by} />}
			{more && <p className="muted">This shows only the first {rows.length}. The total counts all of them.</p>}
		</>
	);
}

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<SalesChart />
	</StrictMode>,
);
