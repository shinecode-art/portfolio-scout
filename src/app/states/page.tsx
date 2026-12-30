import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EU_COUNTRIES } from "@/lib/euCountries";
import { getAreaSummaries, type StateSummary } from "@/lib/portfolios";
import { US_STATES } from "@/lib/usStates";

/** One region's areas (US states or EU countries) and how to link to them in the gallery. */
const REGIONS = {
  US: {
    title: "United States",
    area: "State",
    areas: US_STATES,
    href: (code: string) => `/?region=US&state=${code}`,
    unknownLabel: "Outside the US",
  },
  EU: {
    title: "European Union",
    area: "Country",
    areas: EU_COUNTRIES,
    href: (code: string) => `/?region=EU&country=${code}`,
    unknownLabel: "Outside the EU",
  },
} as const;
type RegionKey = keyof typeof REGIONS;

export default function RegionsPage({ searchParams }: PageProps<"/states">) {
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-6">
      <Suspense fallback={<div className="h-[520px] animate-pulse rounded-xl bg-surface" />}>
        <Overview searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// Sequential single-hue (blue) ramp, light → dark for more portfolios; dark mode steps toward the surface for "few".
const BINS = [
  "bg-[#b7d3f6] text-zinc-900 dark:bg-[#184f95] dark:text-white",
  "bg-[#6da7ec] text-zinc-900 dark:bg-[#256abf] dark:text-white",
  "bg-[#3987e5] text-white dark:bg-[#3987e5] dark:text-white",
  "bg-[#1c5cab] text-white dark:bg-[#6da7ec] dark:text-zinc-900",
  "bg-[#0d366b] text-white dark:bg-[#b7d3f6] dark:text-zinc-900",
];

/** Quintile thresholds over states that have at least one portfolio. */
function thresholds(counts: number[]) {
  const sorted = counts.filter((c) => c > 0).sort((a, b) => a - b);
  if (!sorted.length) return [];
  return [0.2, 0.4, 0.6, 0.8].map((q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]);
}

function binOf(count: number, t: number[]) {
  let i = 0;
  while (i < t.length && count > t[i]) i++;
  return Math.min(i, BINS.length - 1);
}

async function Overview({ searchParams }: { searchParams: PageProps<"/states">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const key: RegionKey = String(sp.region ?? "").toUpperCase() === "EU" ? "EU" : "US";
  const R = REGIONS[key];
  const { areas: states, unknown } = getAreaSummaries(key);
  const byCode = new Map(states.map((s) => [s.code, s]));
  const t = thresholds(states.map((s) => s.live));
  const total = states.reduce((n, s) => n + s.live, 0);
  const max = Math.max(1, ...states.map((s) => s.live));
  const ranked = [...states].sort((a, b) => b.live - a.live);
  const empty = R.areas.filter((s) => !byCode.has(s.code));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Portfolios by {key === "US" ? "US state" : "EU country"}</h1>
          <p className="text-sm text-muted">
            {key === "US" ? "States are" : "Countries are"} read from each developer&apos;s GitHub location. Click one to open its portfolios in the gallery.
          </p>
        </div>
        <nav className="flex rounded-lg bg-surface p-0.5 text-sm" aria-label="Region">
          {(Object.keys(REGIONS) as RegionKey[]).map((k) => (
            <Link
              key={k}
              href={k === "US" ? "/states" : `/states?region=${k}`}
              aria-current={k === key ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 ${k === key ? "bg-card font-medium shadow-sm" : "text-muted hover:text-foreground"}`}
            >
              {REGIONS[k].title}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex flex-wrap gap-6 text-sm">
        <Link href={`/?region=${key}`} className="hover:text-accent">
          <Stat label={`Live portfolios in the ${key}`} value={total} />
        </Link>
        <Stat label={`${R.area === "State" ? "States" : "Countries"} covered`} value={`${states.length} / ${R.areas.length}`} />
        <Stat label="Checked" value={states.reduce((n, s) => n + s.approved, 0)} />
        <Stat label="Not seen yet" value={states.reduce((n, s) => n + s.unseen, 0)} />
        {unknown > 0 && <Stat label={R.unknownLabel} value={unknown} />}
      </div>

      <section className="rounded-xl border border-line bg-card p-4 sm:p-6">
        <div
          className={`mx-auto grid gap-1 sm:gap-1.5 ${key === "US" ? "max-w-[880px] grid-cols-12" : "max-w-[520px] grid-cols-6"}`}
          role="list"
          aria-label={`${R.title} tile map`}
        >
          {R.areas.map((st) => {
            const s = byCode.get(st.code);
            const live = s?.live ?? 0;
            return (
              <Link
                key={st.code}
                role="listitem"
                href={R.href(st.code)}
                style={{ gridColumn: st.tile[0] + 1, gridRow: st.tile[1] + 1 }}
                aria-label={`${st.name}: ${live} portfolios`}
                className={`group relative flex aspect-square flex-col items-center justify-center rounded-md text-center outline-none transition hover:ring-2 hover:ring-foreground focus-visible:ring-2 focus-visible:ring-foreground ${
                  live ? BINS[binOf(live, t)] : "border border-dashed border-line text-muted"
                }`}
              >
                <span className="text-[10px] font-semibold sm:text-xs">{st.code}</span>
                <span className="hidden text-[11px] tabular-nums opacity-90 sm:block">{live || ""}</span>
                <Tooltip name={st.name} s={s} />
              </Link>
            );
          })}
        </div>
        <Legend t={t} max={max} />
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">{R.area}</th>
              <th className="w-1/3 px-4 py-2 font-medium">Live portfolios</th>
              <th className="px-4 py-2 text-right font-medium">Not seen yet</th>
              <th className="px-4 py-2 text-right font-medium">Checked</th>
              <th className="px-4 py-2 text-right font-medium">Not checked</th>
              <th className="px-4 py-2 text-right font-medium">Favorites</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((s) => {
              const name = R.areas.find((x) => x.code === s.code)?.name ?? s.code;
              return (
                <tr key={s.code} className="border-b border-line last:border-0 hover:bg-surface">
                  <td className="px-4 py-2">
                    <Link href={R.href(s.code)} className="font-medium hover:text-accent">
                      {name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1">
                        <div className="h-full rounded-r bg-[#3987e5] dark:bg-[#6da7ec]" style={{ width: `${(s.live / max) * 100}%` }} />
                      </div>
                      <span className="w-10 text-right tabular-nums">{s.live}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Link href={`${R.href(s.code)}&review=unseen`} className="hover:text-accent">
                      {s.unseen}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Link href={`${R.href(s.code)}&review=approved`} className="hover:text-accent">
                      {s.approved}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Link href={`${R.href(s.code)}&review=rejected`} className="hover:text-accent">
                      {s.rejected}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{s.favorites}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {empty.length > 0 && (
          <p className="border-t border-line px-4 py-3 text-xs text-muted">
            No portfolios yet: {empty.map((s) => s.name).join(", ")}. Crawl them from the{" "}
            <Link href="/crawl" className="text-accent hover:underline">
              Crawl
            </Link>{" "}
            page (Developer profiles → {key === "US" ? "US states" : "EU countries"}).
          </p>
        )}
      </section>
    </>
  );
}

function Tooltip({ name, s }: { name: string; s?: StateSummary }) {
  return (
    <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-44 -translate-x-1/2 rounded-lg border border-line bg-card p-2.5 text-left text-xs text-foreground shadow-lg group-hover:block group-focus-visible:block">
      <span className="block font-semibold">{name}</span>
      {s ? (
        <span className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-muted">
          <span>Live portfolios</span>
          <span className="text-right font-medium text-foreground tabular-nums">{s.live}</span>
          <span>Not seen yet</span>
          <span className="text-right tabular-nums">{s.unseen}</span>
          <span>Checked</span>
          <span className="text-right tabular-nums">{s.approved}</span>
          <span>Not checked</span>
          <span className="text-right tabular-nums">{s.rejected}</span>
        </span>
      ) : (
        <span className="mt-1 block text-muted">No portfolios yet</span>
      )}
    </span>
  );
}

function Legend({ t, max }: { t: number[]; max: number }) {
  if (!t.length) return null;
  // Bin i covers (t[i-1], t[i]]; the last bin is everything above t[3]. Empty bins are skipped.
  const ranges = BINS.map((cls, i) => ({ cls, lo: i === 0 ? 1 : t[i - 1] + 1, hi: i < t.length ? t[i] : max }));
  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted">
      <span>Live portfolios:</span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-sm border border-dashed border-line" /> 0
      </span>
      {ranges
        .filter((r) => r.lo <= r.hi)
        .map((r) => (
          <span key={r.cls} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-sm ${r.cls}`} /> {r.lo === r.hi ? r.lo : `${r.lo}–${r.hi}`}
          </span>
        ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</p>
    </div>
  );
}
