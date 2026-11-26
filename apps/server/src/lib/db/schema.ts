import { sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Key–value facts about the database itself; proves the migration flow end to end. */
export const meta = sqliteTable("_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
