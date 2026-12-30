"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { COUNTRY_BY_CODE, REGION_LABEL, REGIONS, type Region } from "@/lib/euCountries";
import { filtersToQuery } from "@/lib/filters";
import type { PortfolioFilters } from "@/lib/types";
import { STATE_BY_CODE } from "@/lib/usStates";

interface Facet {
  value: string;
  count: number;
}

export interface FilterFacets {
  regions: Record<Region, number>;
  states: Facet[];
  countries: Facet[];
  tags: Facet[];
}

/** The region a filter set points at: explicit, or implied by a state/country (older links only carry those). */
export function effectiveRegion(f: PortfolioFilters): Region | undefined {
  if (f.region) return f.region;
  if (f.state && f.state !== "NONE") return "US";
  if (f.country) return "EU";
  return undefined;
}

/** Site-type tags set by scripts/classify-sites.mjs ("site:personal", …), shown as their own filter. */
const SITE_PREFIX = "site:";
const SITE_LABEL: Record<string, string> = {
  personal: "Personal sites",
  company: "Company / agency",
  edu: "University / research",
  other: "Projects & other",
  parked: "Parked / empty",
  "github-profile": "GitHub profile pages",
};

// Filters with no toolbar control any more, reachable from links on a portfolio's page.
const HIDDEN: { key: "framework" | "font" | "language"; label: string }[] = [
  { key: "framework", label: "Framework" },
  { key: "font", label: "Font" },
  { key: "language", label: "Repo language" },
];

export function FilterBar({ filters, facets, total }: { filters: PortfolioFilters; facets: FilterFacets; total: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q ?? "");
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);
  const region = effectiveRegion(filters);

  const apply = (patch: Partial<Record<keyof PortfolioFilters, string | undefined>>) => {
    startTransition(() => router.push(`/${filtersToQuery(filters, { ...patch, page: undefined })}`, { scroll: false }));
  };

  useEffect(() => () => clearTimeout(debounce.current), []);

  const select = (key: keyof PortfolioFilters, label: string, options: { value: string; label: string }[]) => (
    <select
      aria-label={label}
      className="input w-auto max-w-[13rem] pr-8"
      value={String(filters[key] ?? "")}
      onChange={(e) => apply({ [key]: e.target.value || undefined })}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const facetOptions = (list: Facet[]) => list.map((f) => ({ value: f.value, label: `${f.value} (${f.count})` }));
  const active = filtersToQuery(filters, { page: undefined, sort: undefined }) !== "";
  const allLive = REGIONS.reduce((n, r) => n + facets.regions[r], 0);
  const siteFacets = facets.tags.filter((t) => t.value.startsWith(SITE_PREFIX));
  const otherTags = facets.tags.filter((t) => !t.value.startsWith(SITE_PREFIX));

  const regionTabs: [Region | undefined, string, number][] = [
    [undefined, "All regions", allLive],
    ...REGIONS.map((r): [Region, string, number] => [r, REGION_LABEL[r], facets.regions[r]]),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Region" className="flex flex-wrap rounded-lg bg-surface p-0.5 text-sm">
          {regionTabs.map(([value, label, count]) => {
            const on = region === value;
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={on}
                // Switching region drops the state/country picked in the previous one.
                onClick={() => apply({ region: value, state: undefined, country: undefined })}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${on ? "bg-card font-medium shadow-sm" : "text-muted hover:text-foreground"}`}
              >
                {label}
                <span className="text-xs tabular-nums text-muted">{count.toLocaleString()}</span>
              </button>
            );
          })}
        </div>
        {region === "US" &&
          select(
            "state",
            "All states",
            facets.states.map((f) => ({ value: f.value, label: `${STATE_BY_CODE.get(f.value)?.name ?? f.value} (${f.count.toLocaleString()})` })),
          )}
        {region === "EU" &&
          (facets.countries.length ? (
            select(
              "country",
              "All EU countries",
              facets.countries.map((f) => ({ value: f.value, label: `${COUNTRY_BY_CODE.get(f.value)?.name ?? f.value} (${f.count.toLocaleString()})` })),
            )
          ) : (
            <Link href="/crawl" className="text-sm text-accent hover:underline">
              No EU portfolios yet. Crawl EU countries →
            </Link>
          ))}
        {region === "UK" && facets.regions.UK === 0 && (
          <Link href="/crawl" className="text-sm text-accent hover:underline">
            No UK portfolios yet. Crawl the United Kingdom →
          </Link>
        )}
        {region === "CA" && facets.regions.CA === 0 && (
          <Link href="/crawl" className="text-sm text-accent hover:underline">
            No Canadian portfolios yet. Crawl Canada →
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          placeholder="Search title, developer, bio, notes…"
          className="input w-full sm:w-72"
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            setQ(v);
            clearTimeout(debounce.current);
            debounce.current = setTimeout(() => apply({ q: v || undefined }), 350);
          }}
        />
        {select("status", "Live only", [
          { value: "all", label: "Any status" },
          { value: "pending", label: "Pending check" },
          { value: "dead", label: "Dead (4xx)" },
          { value: "error", label: "Errors" },
        ])}
        {select("review", "Any review", [
          { value: "unseen", label: "• Not seen yet" },
          { value: "approved", label: "✓ Checked" },
          { value: "rejected", label: "✕ Not checked" },
        ])}
        {select("scheme", "Light & dark", [
          { value: "dark", label: "Dark themes" },
          { value: "light", label: "Light themes" },
        ])}
        {select("source", "Any source", [
          { value: "topic", label: "Portfolio topic" },
          { value: "pages", label: "github.io repo" },
          { value: "profile", label: "Profile website" },
        ])}
        {siteFacets.length > 0 &&
          select(
            "site",
            "Any site type",
            siteFacets.map((f) => {
              const type = f.value.slice(SITE_PREFIX.length);
              return { value: type, label: `${SITE_LABEL[type] ?? type} (${f.count.toLocaleString()})` };
            }),
          )}
        {otherTags.length > 0 && select("tag", "Any tag", facetOptions(otherTags))}
        <input
          type="number"
          min={0}
          placeholder="Min ★"
          aria-label="Minimum repo stars"
          className="input w-24"
          key={filters.minStars ?? ""}
          defaultValue={filters.minStars ?? ""}
          onBlur={(e) => apply({ minStars: e.target.value || undefined })}
          onKeyDown={(e) => e.key === "Enter" && apply({ minStars: e.currentTarget.value || undefined })}
        />
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm">
          <input
            type="checkbox"
            checked={Boolean(filters.favorites)}
            onChange={(e) => apply({ favorites: e.target.checked ? "1" : undefined })}
          />
          Favorites
        </label>
        {HIDDEN.filter((h) => filters[h.key]).map((h) => (
          <button
            key={h.key}
            type="button"
            className="chip h-9 gap-1.5 px-3 text-sm hover:text-foreground"
            title={`Remove the ${h.label.toLowerCase()} filter`}
            onClick={() => apply({ [h.key]: undefined })}
          >
            {h.label}: {filters[h.key]} <span aria-hidden>✕</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">
          {pending ? "Loading…" : `${total.toLocaleString()} portfolio${total === 1 ? "" : "s"}`}
        </span>
        {active && (
          <button
            type="button"
            className="text-accent hover:underline"
            onClick={() => {
              setQ("");
              startTransition(() => router.push(filters.sort ? `/?sort=${filters.sort}` : "/", { scroll: false }));
            }}
          >
            Clear filters
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-muted">Sort</span>
          <select
            aria-label="Sort"
            className="input w-auto pr-8"
            value={filters.sort ?? "discovered"}
            onChange={(e) => apply({ sort: e.target.value === "discovered" ? undefined : e.target.value })}
          >
            <option value="discovered">Recently discovered</option>
            <option value="stars">Repo stars</option>
            <option value="followers">Developer followers</option>
            <option value="pushed">Recently updated</option>
            <option value="rating">My favorites & rating</option>
          </select>
          <a className="btn" href={`/api/export${filtersToQuery(filters, { page: undefined })}`}>
            Export CSV
          </a>
          <a className="btn" href={`/api/export${filtersToQuery(filters, { page: undefined, format: "json" })}`}>
            JSON
          </a>
        </div>
      </div>
    </div>
  );
}
