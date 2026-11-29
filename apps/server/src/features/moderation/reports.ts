import { desc, eq, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "../../lib/db";
import { user } from "../../lib/db/auth-schema";
import { report } from "../../lib/db/schema";

const reporter = alias(user, "reporter");
const reported = alias(user, "reported");

export async function listReports(db: Db, status: "open" | "closed", page: number) {
  return db
    .select({
      id: report.id,
      reporterId: report.reporterId,
      reporterName: reporter.username,
      reportedId: report.reportedId,
      reportedName: reported.username,
      reason: report.reason,
      note: report.note,
      status: report.status,
      createdAt: report.createdAt,
    })
    .from(report)
    .innerJoin(reporter, eq(report.reporterId, reporter.id))
    .innerJoin(reported, eq(report.reportedId, reported.id))
    .where(status === "open" ? eq(report.status, "open") : ne(report.status, "open"))
    .orderBy(desc(report.createdAt), desc(report.id))
    .limit(30)
    .offset(page * 30);
}

export async function getReport(db: Db, id: string) {
  const [row] = await db
    .select({
      report,
      reporterName: reporter.username,
      reportedName: reported.username,
    })
    .from(report)
    .innerJoin(reporter, eq(report.reporterId, reporter.id))
    .innerJoin(reported, eq(report.reportedId, reported.id))
    .where(eq(report.id, id));
  return row ?? null;
}
