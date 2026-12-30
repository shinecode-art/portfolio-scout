"use client";

import { useOptimistic, useTransition } from "react";
import { setReview } from "@/app/actions";
import type { ReviewFlag } from "@/lib/types";

export const REVIEW_OPTIONS: { value: ReviewFlag; label: string; icon: string; active: string }[] = [
  { value: "unseen", label: "Not seen yet", icon: "•", active: "bg-zinc-600 text-white dark:bg-zinc-500" },
  { value: "approved", label: "Checked", icon: "✓", active: "bg-emerald-600 text-white" },
  { value: "rejected", label: "Not checked", icon: "✕", active: "bg-red-600 text-white" },
];

/**
 * Three-way review flag: Not seen yet / Checked (approved) / Not checked (not approved).
 * `compact` (gallery cards) shows icons only; the label stays available as a tooltip and to screen readers.
 */
export function ReviewControl({ id, review, compact = false }: { id: number; review: ReviewFlag; compact?: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(review);
  const [, startTransition] = useTransition();

  return (
    <div role="radiogroup" aria-label="Review" className={`rounded-lg bg-surface p-0.5 ${compact ? "inline-flex text-sm" : "flex text-sm"}`}>
      {REVIEW_OPTIONS.map((o) => {
        const on = optimistic === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={compact ? o.label : o.value === "approved" ? "Approved" : o.value === "rejected" ? "Not approved" : "Not reviewed yet"}
            aria-label={o.label}
            onClick={() =>
              !on &&
              startTransition(async () => {
                setOptimistic(o.value);
                await setReview(id, o.value);
              })
            }
            className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md font-medium transition ${
              compact ? "h-[26px] w-8" : "px-3 py-1.5"
            } ${on ? o.active + " shadow-sm" : "text-muted hover:bg-card hover:text-foreground"}`}
          >
            <span aria-hidden>{o.icon}</span>
            {!compact && o.label}
          </button>
        );
      })}
    </div>
  );
}
