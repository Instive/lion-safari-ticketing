"use client";

import { useRef, useState } from "react";

import { getCounterDeviceKey } from "@/lib/counter/sync-client";
import { recordReprintRequest } from "./reprint-action";

export function PrintButton({ bookingCode }: { bookingCode?: string }) {
  const inProgress = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function print() {
    if (!bookingCode) {
      window.print();
      return;
    }
    if (inProgress.current) return;
    inProgress.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await recordReprintRequest(bookingCode, getCounterDeviceKey());
      if (!result.ok) {
        setError("Could not record this reprint. Please try again.");
        return;
      }
      window.print();
    } catch {
      setError("Could not record this reprint. Please try again.");
    } finally {
      inProgress.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <button
        type="button"
        onClick={print}
        disabled={busy}
        className="min-h-14 rounded-xl border border-line bg-surface px-4 font-semibold hover:bg-background disabled:opacity-50"
      >
        {busy ? "Recording…" : bookingCode ? "Reprint" : "Print"}
      </button>
      {error ? (
        <p role="alert" className="text-danger text-xs">{error}</p>
      ) : null}
    </div>
  );
}
