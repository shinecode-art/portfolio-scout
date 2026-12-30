import "server-only";
import type { SQLInputValue } from "node:sqlite";
import { db, now } from "./db";
import { CANADA, EU_CODES, parseLocation, UK } from "./euCountries";
import type { Developer, Portfolio, PortfolioFilters, PortfolioWithDev } from "./types";

export const PAGE_SIZE = 24;

type Row = Record<string, unknown>;

const json = <T>(v: unknown, fallback: T): T => {
  try {
    return typeof v === "string" ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

function toPortfolio(r: Row): Portfolio {
  return {
    ...(r as unknown as Portfolio),
    repo_topics: json(r.repo_topics, []),
    frameworks: json(r.frameworks, []),
    fonts: json(r.fonts, []),
    colors: json(r.colors, []),
    tags: json(r.tags, []),
    favorite: Boolean(r.favorite),
  };
}

function toDeveloper(r: Row, prefix = "d_"): Developer {
  const pick = (k: string) => r[prefix + k] as never;
  return {
    id: pick("id"),
    login: pick("login"),
    name: pick("name"),
    avatar_url: pick("avatar_url"),
    html_url: pick("html_url"),
    bio: pick("bio"),
    location: pick("location"),
    company: pick("company"),
    blog: pick("blog"),
    followers: pick("followers"),
    public_repos: pick("public_repos"),
    us_state: pick("us_state"),
    country: pick("country"),
  };
}

const SELECT = `
  SELECT p.*,
    d.id AS d_id, d.login AS d_login, d.name AS d_name, d.avatar_url AS d_avatar_url, d.html_url AS d_html_url,
    d.bio AS d_bio, d.location AS d_location, d.company AS d_company, d.blog AS d_blog,
    d.followers AS d_followers, d.public_repos AS d_public_repos, d.us_state AS d_us_state, d.country AS d_country
  FROM portfolios p JOIN developers d ON d.id = p.developer_id`;

const withDev = (r: Row): PortfolioWithDev => ({ ...toPortfolio(r), dev: toDeveloper(r) });

const EU_SQL = EU_CODES.map((c) => `'${c}'`).join(", ");

function whereClause(f: PortfolioFilters) {
  const where: string[] = [];
  const args: SQLInputValue[] = [];
  const status = f.status ?? "live";
  if (status !== "all") {
    where.push("p.status = ?");
    args.push(status);
  }
  if (f.q) {
    where.push(
      "(p.title LIKE ? OR p.description LIKE ? OR p.url LIKE ? OR d.login LIKE ? OR d.name LIKE ? OR d.bio LIKE ? OR p.notes LIKE ? OR p.repo_description LIKE ?)",
    );
    args.push(...Array(8).fill(`%${f.q}%`));
  }
  if (f.source) {
    where.push("p.source = ?");
    args.push(f.source);
  }
  if (f.language) {
    where.push("p.repo_language = ?");
    args.push(f.language);
  }
  for (const [col, val] of [
    ["frameworks", f.framework],
    ["fonts", f.font],
    ["tags", f.tag],
  ] as const) {
    if (val) {
      where.push(`EXISTS (SELECT 1 FROM json_each(p.${col}) WHERE value = ?)`);
      args.push(val);
    }
  }
  if (f.site) {
    where.push("EXISTS (SELECT 1 FROM json_each(p.tags) WHERE value = ?)");
    args.push(`site:${f.site}`);
  }
  if (f.scheme) {
    where.push("p.color_scheme = ?");
    args.push(f.scheme);
  }
  if (f.region === "US") where.push("d.country = 'US'");
  else if (f.region === "EU") where.push(`d.country IN (${EU_SQL})`);
  else if (f.region === "UK") where.push(`d.country = '${UK.code}'`);
  else if (f.region === "CA") where.push(`d.country = '${CANADA.code}'`);
  else if (f.region === "OTHER") where.push(`(d.country IS NULL OR (d.country NOT IN ('US', '${UK.code}', '${CANADA.code}') AND d.country NOT IN (${EU_SQL})))`);
  if (f.state) {
    where.push(f.state === "NONE" ? "d.us_state IS NULL" : "d.us_state = ?");
    if (f.state !== "NONE") args.push(f.state);
  }
  if (f.country) {
    where.push("d.country = ?");
    args.push(f.country);
  }
  if (f.review) {
    where.push("p.review = ?");
    args.push(f.review);
  }
  if (f.favorites) where.push("p.favorite = 1");
  if (f.minStars) {
    where.push("p.repo_stars >= ?");
    args.push(f.minStars);
  }
  return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", args };
}

const ORDER: Record<NonNullable<PortfolioFilters["sort"]>, string> = {
  discovered: "p.discovered_at DESC, p.id DESC",
  stars: "p.repo_stars DESC, p.id DESC",
  followers: "d.followers DESC, p.id DESC",
  pushed: "p.repo_pushed_at DESC, p.id DESC",
  rating: "p.favorite DESC, p.rating DESC, p.id DESC",
};

export function listPortfolios(f: PortfolioFilters, limit = PAGE_SIZE) {
  const { sql, args } = whereClause(f);
  const page = Math.max(1, f.page ?? 1);
  const total = (db().prepare(`SELECT COUNT(*) AS n FROM portfolios p JOIN developers d ON d.id = p.developer_id ${sql}`).get(...args) as { n: number }).n;
  const rows = db()
    .prepare(`${SELECT} ${sql} ORDER BY ${ORDER[f.sort ?? "discovered"]} LIMIT ? OFFSET ?`)
    .all(...args, limit, (page - 1) * limit) as Row[];
  return { items: rows.map(withDev), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export function getPortfolio(id: number): PortfolioWithDev | null {
  const row = db().prepare(`${SELECT} WHERE p.id = ?`).get(id) as Row | undefined;
  return row ? withDev(row) : null;
}

export function otherPortfoliosOf(developerId: number, exceptId: number) {
  return (db().prepare(`${SELECT} WHERE p.developer_id = ? AND p.id != ?`).all(developerId, exceptId) as Row[]).map(withDev);
}

export interface Facet {
  value: string;
  count: number;
}

// node:sqlite rows have a null prototype, which can't be passed to Client Components.
const plainFacets = (rows: unknown[]): Facet[] => (rows as Facet[]).map((r) => ({ value: r.value, count: r.count }));

// Facets scan every portfolio, so with a large collection they're cached briefly.
const FACET_TTL_MS = 60_000;
let facetCache: { at: number; value: ReturnType<typeof computeFacets> } | null = null;

export function getFacets() {
  if (!facetCache || Date.now() - facetCache.at > FACET_TTL_MS) facetCache = { at: Date.now(), value: computeFacets() };
  return facetCache.value;
}

function computeFacets() {
  const d = db();
  const byDevColumn = (col: "us_state" | "country") =>
    plainFacets(
      d
        .prepare(
          `SELECT d.${col} AS value, COUNT(*) AS count FROM portfolios p JOIN developers d ON d.id = p.developer_id
           WHERE p.status = 'live' AND d.${col} IS NOT NULL GROUP BY d.${col} ORDER BY count DESC`,
        )
        .all(),
    );
  const countries = byDevColumn("country");
  const live = (d.prepare("SELECT COUNT(*) AS n FROM portfolios WHERE status = 'live'").get() as { n: number }).n;
  const us = countries.find((c) => c.value === "US")?.count ?? 0;
  const eu = countries.filter((c) => EU_CODES.includes(c.value)).reduce((n, c) => n + c.count, 0);
  const uk = countries.find((c) => c.value === UK.code)?.count ?? 0;
  const ca = countries.find((c) => c.value === CANADA.code)?.count ?? 0;
  return {
    regions: { US: us, EU: eu, UK: uk, CA: ca, OTHER: live - us - eu - uk - ca },
    states: byDevColumn("us_state"),
    countries: countries.filter((c) => EU_CODES.includes(c.value)),
    tags: plainFacets(
      d.prepare(`SELECT j.value AS value, COUNT(*) AS count FROM portfolios p, json_each(p.tags) j GROUP BY j.value ORDER BY count DESC, value`).all(),
    ),
  };
}

function reviewCounts() {
  const rows = db().prepare("SELECT review, COUNT(*) AS n FROM portfolios WHERE status = 'live' GROUP BY review").all() as {
    review: string;
    n: number;
  }[];
  const by = Object.fromEntries(rows.map((r) => [r.review, r.n]));
  return { unseen: by.unseen ?? 0, approved: by.approved ?? 0, rejected: by.rejected ?? 0 };
}

export function getStats() {
  const rows = db().prepare("SELECT status, COUNT(*) AS n FROM portfolios GROUP BY status").all() as { status: string; n: number }[];
  const by = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return {
    total: rows.reduce((s, r) => s + r.n, 0),
    live: by.live ?? 0,
    pending: by.pending ?? 0,
    dead: (by.dead ?? 0) + (by.error ?? 0),
    errors: by.error ?? 0,
    favorites: (db().prepare("SELECT COUNT(*) AS n FROM portfolios WHERE favorite = 1").get() as { n: number }).n,
    ...reviewCounts(),
    missingShots: (
      db().prepare(`SELECT COUNT(*) AS n FROM portfolios p WHERE (p.status = 'live' OR (p.status = 'error' AND p.http_status IN (401, 403, 429, 503))) AND p.screenshot IS NULL AND p.screenshot_tried = 0`).get() as {
        n: number;
      }
    ).n,
    developers: (db().prepare("SELECT COUNT(*) AS n FROM developers").get() as { n: number }).n,
  };
}

// ---------- writes ----------

export function isBlocked(login: string) {
  return Boolean(db().prepare("SELECT 1 FROM blocked WHERE login = ? COLLATE NOCASE").get(login));
}

export function upsertDeveloper(dev: Developer) {
  db()
    .prepare(
      `INSERT INTO developers (id, login, name, avatar_url, html_url, bio, location, company, blog, followers, public_repos, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         login = excluded.login,
         name = COALESCE(excluded.name, developers.name),
         avatar_url = excluded.avatar_url,
         html_url = excluded.html_url,
         bio = COALESCE(excluded.bio, developers.bio),
         location = COALESCE(excluded.location, developers.location),
         company = COALESCE(excluded.company, developers.company),
         blog = COALESCE(excluded.blog, developers.blog),
         followers = COALESCE(excluded.followers, developers.followers),
         public_repos = COALESCE(excluded.public_repos, developers.public_repos),
         fetched_at = excluded.fetched_at`,
    )
    .run(
      dev.id,
      dev.login,
      dev.name,
      dev.avatar_url,
      dev.html_url,
      dev.bio,
      dev.location,
      dev.company,
      dev.blog,
      dev.followers,
      dev.public_repos,
      now(),
    );
  const row = db().prepare("SELECT location FROM developers WHERE id = ?").get(dev.id) as { location: string | null };
  const geo = parseLocation(row.location);
  db().prepare("UPDATE developers SET us_state = ?, country = ? WHERE id = ?").run(geo.us_state, geo.country, dev.id);
}

export interface StateSummary {
  code: string;
  live: number;
  unseen: number;
  approved: number;
  rejected: number;
  favorites: number;
  developers: number;
}

/**
 * Per-area counts of live portfolios for the regions overview: US states, or EU countries.
 * `unknown` counts live portfolios outside the region's areas (outside the US / outside the EU).
 */
export function getAreaSummaries(region: "US" | "EU"): { areas: StateSummary[]; unknown: number } {
  const key = region === "US" ? "CASE WHEN d.country = 'US' THEN d.us_state END" : `CASE WHEN d.country IN (${EU_SQL}) THEN d.country END`;
  const rows = db()
    .prepare(
      `SELECT ${key} AS code, COUNT(*) AS live,
         SUM(p.review = 'unseen') AS unseen, SUM(p.review = 'approved') AS approved, SUM(p.review = 'rejected') AS rejected,
         SUM(p.favorite) AS favorites, COUNT(DISTINCT d.id) AS developers
       FROM portfolios p JOIN developers d ON d.id = p.developer_id
       WHERE p.status = 'live' GROUP BY 1`,
    )
    .all() as unknown as (StateSummary & { code: string | null })[];
  const areas = rows
    .filter((r) => r.code)
    .map((r) => ({
      code: r.code!,
      live: r.live,
      unseen: r.unseen,
      approved: r.approved,
      rejected: r.rejected,
      favorites: r.favorites,
      developers: r.developers,
    }));
  return { areas, unknown: rows.find((r) => !r.code)?.live ?? 0 };
}

export interface NewPortfolio {
  developer_id: number;
  url: string;
  source: Portfolio["source"];
  repo_full_name: string | null;
  repo_description: string | null;
  repo_language: string | null;
  repo_topics: string[];
  repo_stars: number;
  repo_pushed_at: string | null;
}

/** Inserts a portfolio, or refreshes repo metadata if the URL is already known. Returns the id and whether it was new. */
export function savePortfolio(p: NewPortfolio): { id: number; created: boolean } {
  const existing = db().prepare("SELECT id FROM portfolios WHERE url = ?").get(p.url) as { id: number } | undefined;
  if (existing) {
    db()
      .prepare(
        `UPDATE portfolios SET
           repo_full_name = COALESCE(?, repo_full_name), repo_description = COALESCE(?, repo_description),
           repo_language = COALESCE(?, repo_language), repo_topics = ?, repo_stars = MAX(repo_stars, ?),
           repo_pushed_at = COALESCE(?, repo_pushed_at)
         WHERE id = ?`,
      )
      .run(p.repo_full_name, p.repo_description, p.repo_language, JSON.stringify(p.repo_topics), p.repo_stars, p.repo_pushed_at, existing.id);
    return { id: existing.id, created: false };
  }
  const res = db()
    .prepare(
      `INSERT INTO portfolios (developer_id, url, source, repo_full_name, repo_description, repo_language, repo_topics, repo_stars, repo_pushed_at, discovered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      p.developer_id,
      p.url,
      p.source,
      p.repo_full_name,
      p.repo_description,
      p.repo_language,
      JSON.stringify(p.repo_topics),
      p.repo_stars,
      p.repo_pushed_at,
      now(),
    );
  return { id: Number(res.lastInsertRowid), created: true };
}

export interface InspectionUpdate {
  status: Portfolio["status"];
  http_status: number | null;
  final_url: string | null;
  title: string | null;
  description: string | null;
  og_image: string | null;
  favicon: string | null;
  theme_color: string | null;
  generator: string | null;
  frameworks: string[];
  fonts: string[];
  colors: Portfolio["colors"];
  color_scheme: Portfolio["color_scheme"];
  screenshot: string | null | undefined; // undefined = keep existing
  inspect_error: string | null;
}

export function saveInspection(id: number, u: InspectionUpdate) {
  db()
    .prepare(
      `UPDATE portfolios SET status = ?, http_status = ?, final_url = ?, title = ?, description = ?, og_image = ?, favicon = ?,
         theme_color = ?, generator = ?, frameworks = ?, fonts = ?, colors = ?, color_scheme = ?,
         screenshot = CASE WHEN ? = 1 THEN ? ELSE screenshot END, inspect_error = ?, checked_at = ?
       WHERE id = ?`,
    )
    .run(
      u.status,
      u.http_status,
      u.final_url,
      u.title,
      u.description,
      u.og_image,
      u.favicon,
      u.theme_color,
      u.generator,
      JSON.stringify(u.frameworks),
      JSON.stringify(u.fonts),
      JSON.stringify(u.colors),
      u.color_scheme,
      u.screenshot === undefined ? 0 : 1,
      u.screenshot ?? null,
      u.inspect_error,
      now(),
      id,
    );
}

export function updateCuration(
  id: number,
  fields: { review?: Portfolio["review"]; favorite?: boolean; rating?: number; tags?: string[]; notes?: string },
) {
  const sets: string[] = [];
  const args: SQLInputValue[] = [];
  if (fields.review !== undefined) {
    sets.push("review = ?");
    args.push(fields.review);
  }
  if (fields.favorite !== undefined) {
    sets.push("favorite = ?");
    args.push(fields.favorite ? 1 : 0);
  }
  if (fields.rating !== undefined) {
    sets.push("rating = ?");
    args.push(Math.max(0, Math.min(5, Math.round(fields.rating))));
  }
  if (fields.tags !== undefined) {
    sets.push("tags = ?");
    args.push(JSON.stringify(fields.tags));
  }
  if (fields.notes !== undefined) {
    sets.push("notes = ?");
    args.push(fields.notes);
  }
  if (!sets.length) return;
  db().prepare(`UPDATE portfolios SET ${sets.join(", ")} WHERE id = ?`).run(...args, id);
}

/** Removes a developer and all their portfolios, and prevents future crawls from re-adding them. */
export function removeAndBlockDeveloper(developerId: number) {
  const d = db();
  const dev = d.prepare("SELECT login FROM developers WHERE id = ?").get(developerId) as { login: string } | undefined;
  if (!dev) return [];
  const shots = (d.prepare("SELECT screenshot FROM portfolios WHERE developer_id = ?").all(developerId) as { screenshot: string | null }[]).map(
    (r) => r.screenshot,
  );
  d.prepare("INSERT OR IGNORE INTO blocked (login, blocked_at) VALUES (?, ?)").run(dev.login, now());
  d.prepare("DELETE FROM portfolios WHERE developer_id = ?").run(developerId);
  d.prepare("DELETE FROM developers WHERE id = ?").run(developerId);
  return shots;
}

export function deletePortfolio(id: number) {
  const row = db().prepare("SELECT screenshot FROM portfolios WHERE id = ?").get(id) as { screenshot: string | null } | undefined;
  db().prepare("DELETE FROM portfolios WHERE id = ?").run(id);
  return row?.screenshot ?? null;
}

/** Portfolios whose last check failed for a reason other than a definite 404/410/dead domain. */
export function errorPortfolioIds() {
  return (db().prepare("SELECT id FROM portfolios WHERE status = 'error' ORDER BY id").all() as { id: number }[]).map((r) => r.id);
}

export function pendingPortfolioIds(limit: number) {
  return (db().prepare("SELECT id FROM portfolios WHERE status = 'pending' ORDER BY id LIMIT ?").all(limit) as { id: number }[]).map((r) => r.id);
}
