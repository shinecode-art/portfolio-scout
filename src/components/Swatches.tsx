"use client";

import { useState } from "react";
import type { ColorSwatch } from "@/lib/types";

export function SwatchDots({ colors, max = 6 }: { colors: ColorSwatch[]; max?: number }) {
  return (
    <div className="flex -space-x-1">
      {colors.slice(0, max).map((c) => (
        <span key={c.hex} title={c.hex} className="h-4 w-4 rounded-full border border-black/10 ring-1 ring-card" style={{ background: c.hex }} />
      ))}
    </div>
  );
}

export function Palette({ colors }: { colors: ColorSwatch[] }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!colors.length) return <p className="text-sm text-muted">No colors extracted.</p>;
  return (
    <div className="grid grid-cols-4 gap-2">
      {colors.map((c) => (
        <button
          key={c.hex}
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(c.hex);
            setCopied(c.hex);
            setTimeout(() => setCopied(null), 1200);
          }}
          className="group overflow-hidden rounded-lg border border-line text-left"
          title="Copy hex"
        >
          <span className="block h-12" style={{ background: c.hex }} />
          <span className="block px-2 py-1 font-mono text-[11px] text-muted group-hover:text-foreground">
            {copied === c.hex ? "copied!" : c.hex}
          </span>
        </button>
      ))}
    </div>
  );
}
