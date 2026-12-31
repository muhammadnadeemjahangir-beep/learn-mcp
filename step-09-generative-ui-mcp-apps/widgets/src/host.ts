// The connection between a page and the chat app around it. Every page uses this one hook.
// It uses only the standard MCP Apps package, so it works the same in Claude and ChatGPT.
import type { App, McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";
import { useEffect, useState } from "react";

export type Args = Record<string, unknown>;

type ToolResult = Awaited<ReturnType<App["callServerTool"]>>;

export type Answer<T> = { data: T } | { problem: string };

const NO_ANSWER = "The answer could not be shown. Ask again in the chat.";

/** The data in a tool's answer, or the tool's own words about what went wrong. */
export function readAnswer<T>(result: ToolResult): Answer<T> {
	if (result.isError || !result.structuredContent) {
		const text = result.content?.find((part) => part.type === "text");
		return { problem: result.isError && text ? text.text : NO_ANSWER };
	}
	return { data: result.structuredContent as T };
}

export function useToolAnswer<T>(name: string) {
	const [args, setArgs] = useState<Args>({});
	const [answer, setAnswer] = useState<Answer<T> | null>(null);
	const [context, setContext] = useState<McpUiHostContext>();

	const { app, error } = useApp({
		appInfo: { name, version: "1.0.0" },
		capabilities: {},
		onAppCreated: (created) => {
			// Set before the page connects, so an early answer isn't missed.
			created.ontoolinput = (input) => setArgs(input.arguments ?? {});
			created.ontoolresult = (result) => setAnswer(readAnswer<T>(result));
			created.ontoolcancelled = () => setAnswer({ problem: "This request was stopped." });
			created.onhostcontextchanged = (change) => setContext((now) => ({ ...now, ...change }));
		},
	});

	// The app's colours, fonts and light or dark mode.
	useHostStyles(app, app?.getHostContext());

	// Phones may cover the edges of the page.
	const insets = (context ?? app?.getHostContext())?.safeAreaInsets;
	useEffect(() => {
		if (!insets) return;
		const { top, right, bottom, left } = insets;
		document.body.style.padding = [top, right, bottom, left].map((space) => `${space + 12}px`).join(" ");
	}, [insets]);

	return { app, args, answer: error ? { problem: NO_ANSWER } : answer };
}

/** An amount in the company's currency, or a plain number when the currency isn't known. */
export function money(amount: number, currency: string | null) {
	const digits = { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 };
	try {
		if (currency) {
			return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code", ...digits }).format(amount);
		}
	} catch {
		// Not a currency code the browser knows.
	}
	return new Intl.NumberFormat("en", digits).format(amount);
}

/** 2026-12-03 as 3 Dec 2026, the same in every time zone. */
export const shortDate = (day: string) =>
	new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
