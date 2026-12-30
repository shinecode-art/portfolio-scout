"use client";

import { useOptimistic, useTransition } from "react";
import { toggleFavorite } from "@/app/actions";

export function FavoriteButton({ id, favorite, className = "" }: { id: number; favorite: boolean; className?: string }) {
  const [optimistic, setOptimistic] = useOptimistic(favorite);
  const [, startTransition] = useTransition();

  return (
    <button
      type="button"
      aria-label={optimistic ? "Remove from favorites" : "Add to favorites"}
      title={optimistic ? "Remove from favorites" : "Add to favorites"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        startTransition(async () => {
          setOptimistic(!optimistic);
          await toggleFavorite(id, !optimistic);
        });
      }}
      className={`grid h-8 w-8 place-items-center rounded-full text-lg transition ${
        optimistic ? "bg-amber-400 text-white shadow" : "bg-black/45 text-white/90 hover:bg-black/60"
      } ${className}`}
    >
      {optimistic ? "★" : "☆"}
    </button>
  );
}
