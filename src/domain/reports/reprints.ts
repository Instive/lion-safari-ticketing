import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { auditLog, staffUsers } from "@/db/schema";
import { env } from "@/lib/env";
import { businessDate } from "@/lib/time";

/** A deliberate press of the ticket screen's Reprint button. */
export const TICKET_REPRINT_REQUESTED = "ticket.reprint_requested";

/** Staff who can request a reprint, including admins operating a counter. */
export async function reprintRequesterOptions() {
  return db.select({ id: staffUsers.id, username: staffUsers.username })
    .from(staffUsers)
    .where(inArray(staffUsers.role, ["ADMIN", "COUNTER"]))
    .orderBy(asc(staffUsers.username));
}

/** Inclusive park dates; the timestamp index remains usable at both boundaries. */
export function reprintDateCondition(from: string, to: string): SQL {
  return sql`${auditLog.at} >= (${from}::date::timestamp at time zone ${env.APP_TIMEZONE})
    and ${auditLog.at} < ((${to}::date + 1)::timestamp at time zone ${env.APP_TIMEZONE})`;
}

/** Requests and distinct tickets for the current park day, grouped by the requesting till. */
export async function reprintSummaryToday() {
  const today = businessDate();
  const condition = and(
    eq(auditLog.action, TICKET_REPRINT_REQUESTED),
    eq(auditLog.entity, "ticket"),
    reprintDateCondition(today, today),
  );
  const counterKey = sql<string>`coalesce(${auditLog.context}->>'counterDeviceId', ${auditLog.actorId}, 'unknown')`;
  const counterName = sql<string>`coalesce(${auditLog.context}->>'counterDeviceName',
    ${staffUsers.username} || ' (till unknown)', 'Unknown till')`;

  const rows = await db.select({
    ticketId: auditLog.entityId,
    key: counterKey,
    name: counterName,
  }).from(auditLog)
    .leftJoin(staffUsers, sql`${auditLog.actorId} = ${staffUsers.id}::text`)
    .where(condition);

  const tickets = new Set<string>();
  const counters = new Map<string, { key: string; name: string; requests: number; tickets: Set<string> }>();
  for (const row of rows) {
    if (row.ticketId) tickets.add(row.ticketId);
    const counter = counters.get(row.key) ?? {
      key: row.key, name: row.name, requests: 0, tickets: new Set<string>(),
    };
    counter.requests++;
    if (row.ticketId) counter.tickets.add(row.ticketId);
    counters.set(row.key, counter);
  }

  return {
    requests: rows.length,
    tickets: tickets.size,
    byCounter: [...counters.values()]
      .map((counter) => ({
        key: counter.key,
        name: counter.name,
        requests: counter.requests,
        tickets: counter.tickets.size,
      }))
      .sort((a, b) => b.requests - a.requests || a.name.localeCompare(b.name)),
  };
}
