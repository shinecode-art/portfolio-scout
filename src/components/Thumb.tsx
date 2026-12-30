"use client";

import { useState } from "react";

/** Screenshot → og:image → generated placeholder. */
export function Thumb({
  id,
  screenshot,
  version,
  ogImage,
  title,
  color,
  className = "",
}: {
  id: number;
  screenshot: string | null;
  version: string | null;
  ogImage: string | null;
  title: string;
  color: string | null;
  className?: string;
}) {
  const sources = [
    screenshot ? `/api/shots/${id}.jpg?v=${encodeURIComponent(version ?? "")}` : null,
    ogImage,
  ].filter((s): s is string => Boolean(s));
  const [index, setIndex] = useState(0);
  const src = sources[index];

  if (!src) {
    return (
      <div
        className={`grid place-items-center bg-surface text-4xl font-semibold text-muted ${className}`}
        style={color ? { background: `linear-gradient(135deg, ${color}, ${color}88)`, color: "#fff" } : undefined}
      >
        {title.replace(/^https?:\/\//, "").charAt(0).toUpperCase()}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary remote hosts
    <img
      src={src}
      alt={title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIndex((i) => i + 1)}
      className={`object-cover object-top ${className}`}
    />
  );
}
