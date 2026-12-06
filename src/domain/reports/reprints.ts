import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { env } from "@/lib/env";
import { businessDate } from "@/lib/time";

/** A deliberate press of the ticket screen's Reprint button. */
export const TICKET_REPRINT_REQUESTED = "ticket.reprint_requested";

/** Counts requests made during the park's current calendar day, regardless of visit date. */
export async function reprintRequestsToday(): Promise<number> {
  const today = businessDate();
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(auditLog)
    .where(and(
      eq(auditLog.action, TICKET_REPRINT_REQUESTED),
      eq(auditLog.entity, "ticket"),
      sql`${auditLog.at} >= (${today}::date::timestamp at time zone ${env.APP_TIMEZONE})`,
      sql`${auditLog.at} < ((${today}::date + 1)::timestamp at time zone ${env.APP_TIMEZONE})`,
    ));
  return row?.count ?? 0;
}
