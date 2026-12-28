// Used only by "npm run auth:schema", which writes the SQL for Better Auth's
// tables. That tool can't open D1, so it gets an empty SQLite database instead.
import { DatabaseSync } from "node:sqlite";
import { createAuth } from "../src/auth.ts";

export const auth = createAuth({
	db: undefined as never,
	database: new DatabaseSync(":memory:"),
	secret: "only-for-generating-the-schema-file",
	origin: "http://localhost",
});
