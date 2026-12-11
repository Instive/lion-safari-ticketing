"use server";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { bookings, devices, tickets } from "@/db/schema";
import { writeAudit } from "@/domain/audit";
import { TICKET_REPRINT_REQUESTED } from "@/domain/reports/reprints";
import { requireStaff } from "@/lib/auth/guards";
import { sha256 } from "@/lib/codes";

export async function recordReprintRequest(
  bookingCode: string,
  deviceKey: string | null,
): Promise<{ ok: boolean }> {
  const staff = await requireStaff(["COUNTER"]);
  const [ticket] = await db
    .select({ id: tickets.id, status: bookings.status })
    .from(tickets)
    .innerJoin(bookings, eq(bookings.id, tickets.bookingId))
    .where(eq(bookings.bookingCode, bookingCode.toUpperCase()))
    .limit(1);

  if (!ticket || ticket.status === "RESERVED") return { ok: false };

  const [counterDevice] = deviceKey && deviceKey.length <= 200
    ? await db.select({ id: devices.id, name: devices.name, type: devices.type })
        .from(devices)
        .where(eq(devices.apiKeyHash, sha256(deviceKey)))
        .limit(1)
    : [];

  await writeAudit(db, {
    actor: { type: "STAFF", id: staff.id },
    action: TICKET_REPRINT_REQUESTED,
    entity: "ticket",
    entityId: ticket.id,
    context: counterDevice?.type === "COUNTER"
      ? { counterDeviceId: counterDevice.id, counterDeviceName: counterDevice.name }
      : undefined,
  });
  return { ok: true };
}
