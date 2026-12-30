import { REGIONS } from "./euCountries";
import { SITE_TYPES, type PortfolioFilters } from "./types";

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

const SORTS = ["discovered", "stars", "followers", "pushed", "rating"] as const;
const STATUSES = ["live", "pending", "dead", "error", "all"] as const;
const SOURCES = ["pages", "topic", "profile"] as const;

function get(p: Params, key: string): string | undefined {
  const v = p instanceof URLSearchParams ? p.get(key) : p[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s?.trim() || undefined;
}

const oneOf = <T extends string>(list: readonly T[], v: string | undefined) => (list.includes(v as T) ? (v as T) : undefined);

export function parseFilters(p: Params): PortfolioFilters {
  const minStars = Number(get(p, "minStars"));
  const page = Number(get(p, "page"));
  return {
    q: get(p, "q"),
    status: oneOf(STATUSES, get(p, "status")),
    source: oneOf(SOURCES, get(p, "source")),
    language: get(p, "language"),
    framework: get(p, "framework"),
    font: get(p, "font"),
    tag: get(p, "tag"),
    site: oneOf(SITE_TYPES, get(p, "site")),
    scheme: oneOf(["light", "dark"] as const, get(p, "scheme")),
    review: oneOf(["unseen", "approved", "rejected"] as const, get(p, "review")),
    region: oneOf(REGIONS, get(p, "region")?.toUpperCase()),
    state: get(p, "state")?.toUpperCase(),
    country: get(p, "country")?.toUpperCase(),
    favorites: get(p, "favorites") === "1",
    minStars: minStars > 0 ? minStars : undefined,
    sort: oneOf(SORTS, get(p, "sort")),
    page: page > 1 ? Math.floor(page) : undefined,
  };
}

export function filtersToQuery(f: PortfolioFilters, overrides: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  const all: Record<string, unknown> = { ...f, favorites: f.favorites ? "1" : undefined, ...overrides };
  for (const [k, v] of Object.entries(all)) if (v !== undefined && v !== null && v !== "" && v !== false) q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}
