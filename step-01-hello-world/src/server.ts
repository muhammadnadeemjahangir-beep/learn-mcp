import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// The handler calls this for every request, so no two requests share a server.
export function createServer(): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

	server.registerTool(
		"greet",
		{
			title: "Greet",
			description:
				"Return a friendly greeting for one person. Use it when the user asks to greet, welcome or say hello to someone by name.",
			inputSchema: z.object({
				name: z
					.string()
					.trim()
					.min(1)
					.max(100)
					.describe("The name of the person to greet, for example Ayesha"),
			}),
			outputSchema: z.object({ greeting: z.string() }),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}! Welcome to Stockroom.`;
			return {
				content: [{ type: "text", text: greeting }],
				structuredContent: { greeting },
			};
		},
	);

	server.registerTool(
		"get_time",
		{
			title: "Get time",
			description:
				"Return the current date and time in one timezone. Use it when the user asks what time or date it is, now or in a place. Turn a city into its IANA timezone first (Lahore is Asia/Karachi). Without a timezone it returns UTC.",
			inputSchema: z.object({
				timezone: z
					.string()
					.max(64)
					.optional()
					.describe("IANA timezone name, for example Asia/Karachi. Defaults to UTC"),
			}),
			outputSchema: z.object({
				timezone: z.string(),
				localTime: z.string(),
				utc: z.string().describe("The same moment in UTC, in ISO 8601 format"),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ timezone = "UTC" }) => {
			const now = new Date();
			let localTime: string;
			try {
				localTime = new Intl.DateTimeFormat("en-GB", {
					dateStyle: "full",
					timeStyle: "long",
					timeZone: timezone,
				}).format(now);
			} catch {
				// An unknown timezone throws. Say how to fix it, so the model can retry.
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `Unknown timezone "${timezone}". Use an IANA name such as Asia/Karachi or Europe/London, or leave it out for UTC.`,
						},
					],
				};
			}
			return {
				content: [{ type: "text", text: `${localTime} (${timezone})` }],
				structuredContent: { timezone, localTime, utc: now.toISOString() },
			};
		},
	);

	return server;
}
