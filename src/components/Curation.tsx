"use client";

import { useOptimistic, useState, useTransition } from "react";
import { reinspect, removeAndBlock, removePortfolio, saveCuration, setRating } from "@/app/actions";
import type { ReviewFlag } from "@/lib/types";
import { FavoriteButton } from "./FavoriteButton";
import { ReviewControl } from "./ReviewControl";

export function CurationPanel({
  id,
  review,
  favorite,
  rating,
  tags,
  notes,
  knownTags,
}: {
  id: number;
  review: ReviewFlag;
  favorite: boolean;
  rating: number;
  tags: string[];
  notes: string;
  knownTags: string[];
}) {
  const [optimisticRating, setOptimisticRating] = useOptimistic(rating);
  const [saving, startSaving] = useTransition();
  const [, startRating] = useTransition();
  const [dirty, setDirty] = useState(false);

  return (
    <form
      action={(fd) =>
        startSaving(async () => {
          await saveCuration(id, fd);
          setDirty(false);
        })
      }
      onChange={() => setDirty(true)}
      className="flex flex-col gap-3"
    >
      <ReviewControl id={id} review={review} />
      <div className="flex items-center gap-3">
        <FavoriteButton id={id} favorite={favorite} />
        <div className="flex" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              onClick={() =>
                startRating(async () => {
                  const next = n === optimisticRating ? 0 : n;
                  setOptimisticRating(next);
                  await setRating(id, next);
                })
              }
              className={`px-0.5 text-xl ${n <= optimisticRating ? "text-amber-400" : "text-line hover:text-amber-200"}`}
            >
              ★
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="tags">
          Tags (comma separated)
        </label>
        <input id="tags" name="tags" className="input" defaultValue={tags.join(", ")} list="known-tags" placeholder="minimal, dark, 3d, bento…" />
        <datalist id="known-tags">
          {knownTags.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
      <div>
        <label className="label" htmlFor="notes">
          Design notes
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={5}
          defaultValue={notes}
          placeholder="What stands out? Layout, typography, interactions…"
          className="input h-auto py-2"
        />
      </div>
      <button type="submit" className="btn-primary self-start" disabled={saving || !dirty}>
        {saving ? "Saving…" : dirty ? "Save notes & tags" : "Saved"}
      </button>
    </form>
  );
}

export function PortfolioActions({ id, developerId, login }: { id: number; developerId: number; login: string }) {
  const [pending, start] = useTransition();
  const [what, setWhat] = useState<string | null>(null);
  const run = (label: string, fn: () => Promise<void>) => {
    setWhat(label);
    start(async () => {
      await fn();
      setWhat(null);
    });
  };

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn" disabled={pending} onClick={() => run("check", () => reinspect(id, false))}>
        {pending && what === "check" ? "Checking…" : "Re-check"}
      </button>
      <button type="button" className="btn" disabled={pending} onClick={() => run("shot", () => reinspect(id, true))}>
        {pending && what === "shot" ? "Rendering…" : "Re-check + screenshot"}
      </button>
      <button
        type="button"
        className="btn text-red-600"
        disabled={pending}
        onClick={() => confirm("Remove this portfolio? It may be re-discovered by a future crawl.") && run("rm", () => removePortfolio(id))}
      >
        Remove
      </button>
      <button
        type="button"
        className="btn text-red-600"
        disabled={pending}
        onClick={() =>
          confirm(`Remove all of @${login}'s portfolios and never collect them again?`) && run("block", () => removeAndBlock(developerId))
        }
      >
        Remove & exclude developer
      </button>
    </div>
  );
}
