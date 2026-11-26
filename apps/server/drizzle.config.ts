import { defineConfig } from "drizzle-kit";

/** Generates SQL migrations from the schema; Wrangler applies them (`pnpm db:migrate:*`). */
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/lib/db/schema.ts",
  out: "./migrations",
});
