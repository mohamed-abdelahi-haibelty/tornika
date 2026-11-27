import { defineConfig } from "drizzle-kit";

/** Generates SQL migrations from the schema; Wrangler applies them (`pnpm db:migrate:*`). */
export default defineConfig({
  dialect: "sqlite",
  // Our tables, and the Better Auth tables its CLI generates (`pnpm auth:generate`).
  schema: ["./src/lib/db/schema.ts", "./src/lib/db/auth-schema.ts"],
  out: "./migrations",
});
