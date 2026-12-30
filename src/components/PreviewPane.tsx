"use client";

import { useState } from "react";
import { Thumb } from "./Thumb";

const DEVICES = [
  { key: "desktop", label: "Desktop", width: 1440 },
  { key: "tablet", label: "Tablet", width: 820 },
  { key: "mobile", label: "Mobile", width: 390 },
] as const;

export function PreviewPane(props: {
  id: number;
  url: string;
  screenshot: string | null;
  version: string | null;
  ogImage: string | null;
  title: string;
  color: string | null;
}) {
  const [mode, setMode] = useState<"shot" | "live">(props.screenshot || props.ogImage ? "shot" : "live");
  const [device, setDevice] = useState<(typeof DEVICES)[number]["key"]>("desktop");
  const width = DEVICES.find((d) => d.key === device)!.width;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-sm">
        <div className="flex rounded-lg bg-surface p-0.5">
          {(["shot", "live"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-1 ${mode === m ? "bg-card shadow-sm" : "text-muted"}`}
            >
              {m === "shot" ? "Screenshot" : "Live preview"}
            </button>
          ))}
        </div>
        {mode === "live" && (
          <div className="flex rounded-lg bg-surface p-0.5">
            {DEVICES.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => setDevice(d.key)}
                className={`rounded-md px-3 py-1 ${device === d.key ? "bg-card shadow-sm" : "text-muted"}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        )}
        <a href={props.url} target="_blank" rel="noopener noreferrer" className="ml-auto text-accent hover:underline">
          Open site ↗
        </a>
      </div>

      {mode === "shot" ? (
        <Thumb {...props} className="aspect-[16/10] w-full" />
      ) : (
        <LiveFrame url={props.url} width={width} />
      )}
    </div>
  );
}

function LiveFrame({ url, width }: { url: string; width: number }) {
  // Render the site at its real width and scale it down to fit the pane.
  const [box, setBox] = useState(0);
  const scale = box ? Math.min(1, box / width) : 1;
  const height = 900;
  return (
    <div
      ref={(el) => {
        if (!el) return;
        const ro = new ResizeObserver(() => setBox(el.clientWidth));
        ro.observe(el);
        return () => ro.disconnect();
      }}
      className="relative w-full overflow-hidden bg-surface"
      style={{ height: height * scale }}
    >
      <iframe
        src={url}
        title="Live preview"
        sandbox="allow-scripts allow-same-origin allow-popups"
        referrerPolicy="no-referrer"
        loading="lazy"
        className="absolute left-1/2 top-0 origin-top border-0 bg-white"
        style={{ width, height, transform: `translateX(-50%) scale(${scale})` }}
      />
      <p className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white">
        Blank? Some sites refuse to be embedded; use “Open site”.
      </p>
    </div>
  );
}
