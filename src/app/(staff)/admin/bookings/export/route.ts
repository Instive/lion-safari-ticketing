import { streamBytes } from "@/lib/stream";
import { requireStaff } from "@/lib/auth/guards";
import { ForbiddenError } from "@/domain/errors";
import { csvRow, CSV_BOM } from "@/lib/csv";
import { paiseToRupeeString } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { parseFilters, streamBookings, type BookingFilters } from "@/domain/reports/bookings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const COLUMNS = [
  "Booking code",
  "Channel",
  "Paid by",
  "Booking status",
  "Ticket status",
  "Visit date",
  "Booked at (IST)",
  "Visitors",
  "Boarded",
  "Rate",
  "Per visitor (INR)",
  "Amount (INR)",
  "Convenience fee (INR)",
  "Sold offline",
  "Guest name",
  "Phone",
  "Email",
  "Sold by",
  "Rate note",
];

/**
 * The same rows the admin screen is showing, as a spreadsheet.
 *
 * Filters come from the query string, parsed by the same function the page
 * uses, so "export" always means "what I am looking at". Rows are streamed in
 * batches rather than assembled in memory — a full month is tens of thousands
 * of rows and this runs on a small instance.
 */
export async function GET(req: Request): Promise<Response> {
  try {
    await requireStaff(["ADMIN"]);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return Response.json({ error: "unauthorized" }, { status: 403 });
    }
    throw err;
  }

  const url = new URL(req.url);
  const filters = parseFilters(Object.fromEntries(url.searchParams.entries()));
  // An export is a whole-range document; paging it would silently truncate.
  const unpaged: BookingFilters = { ...filters, page: 1 };
  const columns = filters.status === "REPRINTED"
    ? [...COLUMNS, "Reprint requests in range", "Reprint counters"]
    : COLUMNS;

  const encoder = new TextEncoder();
  async function* chunks(): AsyncGenerator<Uint8Array> {
    yield encoder.encode(CSV_BOM + csvRow(columns));
    for await (const batch of streamBookings(unpaged)) {
      let chunk = "";
      for (const row of batch) {
        chunk += csvRow([
          row.bookingCode,
          row.channel,
          row.counterTender ?? "",
          row.status,
          row.ticketStatus ?? "",
          row.visitDate,
          formatDateTime(row.createdAt),
          row.visitorCount,
          row.boardedCount,
          row.rateName ?? "Standard",
          Number(paiseToRupeeString(row.perVisitorPaise)),
          // Plain decimals, not "₹75.00" — the point of a spreadsheet is
          // that the amount column adds up.
          Number(paiseToRupeeString(row.amountTotal)),
          Number(paiseToRupeeString(row.convenienceFee)),
          row.soldOfflineAt ? formatDateTime(row.soldOfflineAt) : "",
          row.customerName ?? "",
          row.customerPhone ?? "",
          row.customerEmail ?? "",
          row.soldBy ?? "",
          row.rateNote ?? "",
          ...(filters.status === "REPRINTED" ? [row.reprintRequests, row.reprintCounters ?? ""] : []),
        ]);
      }
      yield encoder.encode(chunk);
    }
  }
  const body = streamBytes(chunks(), req.signal);

  const dateMeaning = unpaged.status === "REPRINTED" ? "reprint" : unpaged.dateField;
  const filename = `bookings-${dateMeaning}-${unpaged.from}-to-${unpaged.to}.csv`;

  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
