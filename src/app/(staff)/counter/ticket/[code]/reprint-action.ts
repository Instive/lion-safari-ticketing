"use server";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { bookings, tickets } from "@/db/schema";
import { writeAudit } from "@/domain/audit";
import { TICKET_REPRINT_REQUESTED } from "@/domain/reports/reprints";
import { requireStaff } from "@/lib/auth/guards";

export async function recordReprintRequest(bookingCode: string): Promise<{ ok: boolean }> {
  const staff = await requireStaff(["COUNTER"]);
  const [ticket] = await db
    .select({ id: tickets.id, status: bookings.status })
    .from(tickets)
    .innerJoin(bookings, eq(bookings.id, tickets.bookingId))
    .where(eq(bookings.bookingCode, bookingCode.toUpperCase()))
    .limit(1);

  if (!ticket || ticket.status === "RESERVED") return { ok: false };

  await writeAudit(db, {
    actor: { type: "STAFF", id: staff.id },
    action: TICKET_REPRINT_REQUESTED,
    entity: "ticket",
    entityId: ticket.id,
  });
  return { ok: true };
}
