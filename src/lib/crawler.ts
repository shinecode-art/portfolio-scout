import "server-only";
import { db, now } from "./db";
import {
  gh,
  ghGraphql,
  hasToken,
  USER_SEARCH_QUERY,
  type GhRepo,
  type GhSearch,
  type GhUser,
  type GqlUser,
  type GqlUserSearch,
} from "./github";
import { inspectStatic } from "./inspect";
import { citySearchTerms, STATE_BY_CODE, stateSearchTerms } from "./usStates";
import { COUNTRY_BY_CODE, countrySearchTerms, parseLocation, regionOf, type Region } from "./euCountries";
import { deleteScreenshot, renderPortfolio } from "./browser";
import {
  getPortfolio,
  isBlocked,
  errorPortfolioIds,
  pendingPortfolioIds,
  saveInspection,
  savePortfolio,
  upsertDeveloper,
  type InspectionUpdate,
} from "./portfolios";
import type { CrawlJob, CrawlParams, Developer, PortfolioSource } from "./types";

const STATIC_CONCURRENCY = 6;
const SWEEP_STATIC_CONCURRENCY = 4;
const RECHECK_CONCURRENCY = 3;
const RENDER_CONCURRENCY = 2;
const MAX_LOG_LINES = 300;

const TOPICS = ["portfolio", "portfolio-website", "personal-website", "developer-portfolio", "portfolio-site"];

// Profile "website" values that are not personal portfolios.
const NON_PORTFOLIO_HOSTS = new RegExp(
  `(^|\.)(${[
    // social & messaging
    "linkedin\.com", "twitter\.com", "x\.com", "facebook\.com", "instagram\.com", "threads\.net", "bsky\.app",
    "tiktok\.com", "reddit\.com", "youtube\.com", "youtu\.be", "twitch\.tv", "t\.me", "wa\.me", "discord\.(gg|com)",
    "mastodon\.social", "fosstodon\.org", "hachyderm\.io", "mastodon\.online", "kolektiva\.social",
    // code & writing platforms
    "github\.com", "gitlab\.com", "bitbucket\.org", "medium\.com", "dev\.to", "hashnode\.dev", "substack\.com",
    "stackoverflow\.com", "kaggle\.com", "leetcode\.com", "npmjs\.com", "pypi\.org", "keybase\.io",
    // link-in-bio, design & job/freelance profiles
    "linktr\.ee", "bio\.link", "beacons\.ai", "about\.me", "bit\.ly", "behance\.net", "dribbble\.com",
    "upwork\.com", "fiverr\.com", "freelancer\.com", "angel\.co", "wellfound\.com", "crunchbase\.com",
    "calendly\.com", "patreon\.com", "ko-fi\.com", "buymeacoffee\.com",
    // academic profiles
    "orcid\.org", "researchgate\.net", "academia\.edu", "google\.com",
  ].join("|")})$`,
  "i",
);

const TEMPLATE_HINT = /\b(templates?|themes?|starter|boilerplate|generator|starter-kit|portfolio-template)\b/i;

const g = globalThis as unknown as { scoutJobs?: Map<number, AbortController> };
const running = (g.scoutJobs ??= new Map());

// ---------- helpers ----------

export function normalizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!u.hostname.includes(".")) return null;
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    return u.toString();
  } catch {
    return null;
  }
}

function isKnownDeveloper(login: string) {
  return Boolean(db().prepare("SELECT 1 FROM developers WHERE login = ? COLLATE NOCASE").get(login));
}

function isPortfolioHost(url: string) {
  const u = new URL(url);
  // "/@name" paths are fediverse/social profiles (any Mastodon instance), not personal sites.
  return !NON_PORTFOLIO_HOSTS.test(u.hostname) && !u.pathname.startsWith("/@");
}

async function pool<T>(items: T[], size: number, signal: AbortSignal, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length && !signal.aborted) await fn(items[i++]);
  });
  await Promise.all(workers);
}

function devFromOwner(owner: GhRepo["owner"]): Developer {
  return {
    id: owner.id,
    login: owner.login,
    avatar_url: owner.avatar_url,
    html_url: owner.html_url,
    name: null,
    bio: null,
    location: null,
    company: null,
    blog: null,
    followers: null,
    public_repos: null,
    us_state: null,
    country: null,
  };
}

function devFromUser(u: GhUser): Developer {
  return {
    id: u.id,
    login: u.login,
    name: u.name,
    avatar_url: u.avatar_url,
    html_url: u.html_url,
    bio: u.bio,
    location: u.location,
    company: u.company,
    blog: u.blog || null,
    followers: u.followers,
    public_repos: u.public_repos,
    ...parseLocation(u.location),
  };
}

function qualifiers(p: CrawlParams, forUsers = false, location = p.location) {
  const q: string[] = [];
  if (p.language) q.push(`language:"${p.language}"`);
  if (forUsers) {
    q.push("type:user");
    if (location) q.push(`location:"${location}"`);
    if (p.minFollowers) q.push(`followers:>=${p.minFollowers}`);
    if (p.joinedAfter) q.push(`created:>=${p.joinedAfter}`);
    if (p.joinedBefore) q.push(`created:<=${p.joinedBefore}`);
  } else {
    q.push("fork:false", "archived:false");
    if (p.minStars) q.push(`stars:>=${p.minStars}`);
    if (p.pushedAfter) q.push(`pushed:>=${p.pushedAfter}`);
  }
  if (p.extraQuery?.trim()) q.push(p.extraQuery.trim());
  return q.join(" ");
}

function sortParam(p: CrawlParams, forUsers: boolean) {
  if (p.sort === "best") return "";
  if (forUsers) return p.sort === "stars" ? "&sort=followers&order=desc" : "&sort=joined&order=desc";
  return `&sort=${p.sort}&order=desc`;
}

// ---------- job bookkeeping ----------

class Job {
  private lines: string[] = [];
  constructor(
    public id: number,
    public signal: AbortSignal,
  ) {}

  log(msg: string) {
    this.lines.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    if (this.lines.length > MAX_LOG_LINES) this.lines = this.lines.slice(-MAX_LOG_LINES);
    db().prepare("UPDATE crawl_jobs SET log = ? WHERE id = ?").run(this.lines.join("\n"), this.id);
  }

  set(fields: Partial<Pick<CrawlJob, "phase" | "total" | "processed" | "added" | "inspected">>) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    db()
      .prepare(`UPDATE crawl_jobs SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
      .run(...keys.map((k) => fields[k as keyof typeof fields] as string | number), this.id);
  }

  bump(col: "processed" | "added" | "inspected", by = 1) {
    db().prepare(`UPDATE crawl_jobs SET ${col} = ${col} + ? WHERE id = ?`).run(by, this.id);
  }
}

export function startCrawl(params: CrawlParams): number {
  const res = db()
    .prepare("INSERT INTO crawl_jobs (params, status, phase, started_at) VALUES (?, 'running', 'starting', ?)")
    .run(JSON.stringify(params), now());
  const id = Number(res.lastInsertRowid);
  const ctrl = new AbortController();
  running.set(id, ctrl);
  const job = new Job(id, ctrl.signal);

  void (async () => {
    try {
      if (!hasToken()) job.log("No GITHUB_TOKEN set: running with low anonymous rate limits.");
      if (params.kind === "screenshots") {
        await screenshotWorker(job);
      } else if (params.kind === "inspect") {
        const ids = params.recheckErrors ? errorPortfolioIds() : pendingPortfolioIds(params.maxResults);
        job.log(`Found ${ids.length} portfolios waiting for inspection.`);
        await inspectMany(job, ids, params.screenshots);
      } else if (params.inspect) {
        // Analyze each portfolio as soon as it's found, so results show up while discovery is still running.
        // A full sweep finds far more sites than a browser can screenshot, so it only does the quick
        // analysis here and leaves screenshots to a separate background job.
        const queue = params.exhaustive ? inspectQueue(job, false, SWEEP_STATIC_CONCURRENCY) : inspectQueue(job, params.screenshots);
        await discover(job, params, queue.add);
        await queue.drain();
        if (params.exhaustive && !ctrl.signal.aborted) {
          // Sites that failed while the connection was busy get a second, gentler look.
          const ids = errorPortfolioIds();
          job.log(`Re-checking ${ids.length.toLocaleString()} sites that couldn't be reached during the sweep…`);
          await inspectMany(job, ids, false, RECHECK_CONCURRENCY);
        }
      } else {
        await discover(job, params);
      }
      finish(id, ctrl.signal.aborted ? "cancelled" : "done", null);
      job.log(ctrl.signal.aborted ? "Cancelled." : "Finished.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (ctrl.signal.aborted) {
        finish(id, "cancelled", null);
        job.log("Cancelled.");
      } else {
        finish(id, "failed", msg);
        job.log(`Failed: ${msg}`);
      }
    } finally {
      running.delete(id);
    }
  })();

  return id;
}

function finish(id: number, status: CrawlJob["status"], error: string | null) {
  db()
    .prepare("UPDATE crawl_jobs SET status = ?, phase = ?, error = ?, finished_at = ? WHERE id = ?")
    .run(status, status, error, now(), id);
}

export function cancelCrawl(id: number) {
  running.get(id)?.abort();
}

const toJob = (r: Record<string, unknown>): CrawlJob => ({ ...(r as unknown as CrawlJob), params: JSON.parse(r.params as string) });

export function listJobs(limit = 15): CrawlJob[] {
  return (db().prepare("SELECT * FROM crawl_jobs ORDER BY id DESC LIMIT ?").all(limit) as Record<string, unknown>[]).map(toJob);
}

export function getJob(id: number): CrawlJob | null {
  const row = db().prepare("SELECT * FROM crawl_jobs WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? toJob(row) : null;
}

// ---------- discovery ----------

/** A US state or EU country to search: its search terms, and a check that a location really is in its region. */
interface Area {
  label: string;
  terms: string[];
  accept: (location: string | null) => boolean;
}

const inRegion = (region: Region) => (location: string | null) => regionOf(parseLocation(location).country) === region;

function areasOf(p: CrawlParams): Area[] {
  // "CA" can mean Canada and "Georgia" the country, so only people whose location really parses into the region are kept.
  if (p.usStates?.length) {
    return p.usStates.map((code) => ({
      label: STATE_BY_CODE.get(code)?.name ?? code,
      // Keep the exact terms (and so the saved slice keys) of earlier sweeps, so they resume where they stopped.
      terms: p.exhaustive
        ? [...new Set([...stateSearchTerms(code), ...citySearchTerms(code)].map((t) => t.toLowerCase()))]
        : stateSearchTerms(code),
      accept: inRegion("US"),
    }));
  }
  return (p.euCountries ?? []).map((code) => ({
    label: COUNTRY_BY_CODE.get(code)?.name ?? code,
    terms: [...new Set(countrySearchTerms(code).map((t) => t.toLowerCase()))],
    accept: inRegion(regionOf(code)), // EU members, the UK or Canada
  }));
}

async function discover(job: Job, p: CrawlParams, onFound?: (id: number) => Promise<void>): Promise<number[]> {
  job.set({ phase: "discovering" });
  const found: number[] = [];
  const seenUrls = new Set<string>();
  const remaining = () => p.maxResults - found.length;
  const onWait = (m: string) => job.log(m);

  const record = async (dev: Developer, url: string, source: PortfolioSource, repo: GhRepo | null): Promise<boolean> => {
    if (seenUrls.has(url)) return false;
    seenUrls.add(url);
    upsertDeveloper(dev);
    const { id, created } = savePortfolio({
      developer_id: dev.id,
      url,
      source,
      repo_full_name: repo?.full_name ?? null,
      repo_description: repo?.description ?? null,
      repo_language: repo?.language ?? null,
      repo_topics: repo?.topics ?? [],
      repo_stars: repo?.stargazers_count ?? 0,
      repo_pushed_at: repo?.pushed_at ?? null,
    });
    const existing = created ? null : getPortfolio(id);
    // Re-inspect existing entries only if they were never checked.
    if (created || existing?.status === "pending") {
      found.push(id);
      await onFound?.(id);
    }
    if (created) job.bump("added");
    if (!p.exhaustive) job.bump("processed");
    return created;
  };

  // Enrich owners with profile details when we have the quota for it.
  const enrich = async (owner: GhRepo["owner"]): Promise<Developer> => {
    if (!hasToken()) return devFromOwner(owner);
    try {
      return devFromUser(await gh<GhUser>(`/users/${owner.login}`, { signal: job.signal, onWait }));
    } catch {
      return devFromOwner(owner);
    }
  };

  if (p.source === "profile" && p.exhaustive && areasOf(p).length) {
    await sweepAreas(job, p, record);
    job.log(`Sweep done: ${found.length.toLocaleString()} new portfolios.`);
    return found;
  }

  if (p.source === "profile") {
    // Each entry is one "slot" with its own quota: a US state or EU country (searched under several spellings),
    // or one of the comma-separated locations ("TX, Texas").
    const slots: { label: string; terms: (string | undefined)[]; quota: number; accept?: Area["accept"] }[] = [];
    const areas = areasOf(p);
    if (areas.length) {
      for (const a of areas) slots.push({ label: a.label, terms: a.terms, quota: p.perState ?? 10, accept: a.accept });
    } else {
      const locations = (p.location ?? "").split(",").map((l) => l.trim()).filter(Boolean);
      const terms = locations.length ? locations : [undefined];
      const quota = Math.ceil(p.maxResults / terms.length);
      for (const t of terms) slots.push({ label: t ?? "anywhere", terms: [t], quota });
    }
    const checked = new Set<string>();
    job.set({ total: Math.min(p.maxResults, slots.reduce((n, s) => n + s.quota, 0)) });

    for (const [i, slot] of slots.entries()) {
      if (remaining() <= 0 || job.signal.aborted) break;
      const goal = Math.min(p.maxResults, found.length + slot.quota);
      if (slots.length > 1) job.set({ phase: `discovering: ${slot.label} (${i + 1}/${slots.length})` });
      for (const term of slot.terms) {
        if (found.length >= goal || job.signal.aborted) break;
        const q = qualifiers(p, true, term);
        job.log(`Searching users: ${q}`);
        for (let page = 1; page <= 10 && found.length < goal && !job.signal.aborted; page++) {
          const res = await gh<GhSearch<GhUser>>(
            `/search/users?q=${encodeURIComponent(q)}&per_page=100&page=${page}${sortParam(p, true)}`,
            { signal: job.signal, onWait },
          );
          if (page === 1) job.log(`GitHub reports ${res.total_count.toLocaleString()} matching users.`);
          for (const u of res.items) {
            if (found.length >= goal || job.signal.aborted) break;
            const key = u.login.toLowerCase();
            // Each profile lookup costs an API call, so skip anyone already seen or collected.
            if (u.type !== "User" || checked.has(key) || isBlocked(u.login) || isKnownDeveloper(u.login)) continue;
            checked.add(key);
            const full = await gh<GhUser>(`/users/${u.login}`, { signal: job.signal, onWait }).catch(() => null);
            if (!full) continue;
            if (slot.accept && !slot.accept(full.location)) continue;
            const url = normalizeUrl(full.blog);
            if (!url || !isPortfolioHost(url)) continue;
            await record(devFromUser(full), url, "profile", null);
            job.log(`+ ${url} (@${full.login}${full.location ? `, ${full.location}` : ""})`);
          }
          if (res.items.length < 100) break;
        }
      }
    }
  } else {
    const base = qualifiers(p);
    const queries =
      p.source === "pages" ? [`github.io in:name ${base}`] : TOPICS.map((t) => `topic:${t} ${base}`);
    for (const q of queries) {
      if (remaining() <= 0 || job.signal.aborted) break;
      job.log(`Searching repositories: ${q}`);
      for (let page = 1; page <= 10 && remaining() > 0 && !job.signal.aborted; page++) {
        const res = await gh<GhSearch<GhRepo>>(
          `/search/repositories?q=${encodeURIComponent(q)}&per_page=100&page=${page}${sortParam(p, false)}`,
          { signal: job.signal, onWait },
        );
        if (page === 1) job.log(`GitHub reports ${res.total_count.toLocaleString()} matching repositories.`);
        job.set({ total: p.maxResults });
        for (const repo of res.items) {
          if (remaining() <= 0 || job.signal.aborted) break;
          if (repo.owner.type !== "User" || repo.fork || isBlocked(repo.owner.login)) continue;
          if (p.skipTemplates && TEMPLATE_HINT.test([repo.name, repo.description ?? "", ...(repo.topics ?? [])].join(" "))) continue;
          const isPagesRepo = repo.name.toLowerCase() === `${repo.owner.login.toLowerCase()}.github.io`;
          const homepage = normalizeUrl(repo.homepage);
          const url = homepage && isPortfolioHost(homepage) ? homepage : isPagesRepo ? `https://${repo.name.toLowerCase()}/` : null;
          if (!url) continue;
          await record(await enrich(repo.owner), url, p.source, repo);
        }
        if (res.items.length < 100) break;
      }
    }
  }

  job.log(`Discovery done: ${found.length} portfolios to inspect.`);
  return found;
}

// ---------- inspection ----------

export async function inspectPortfolio(id: number, screenshots: boolean, signal?: AbortSignal) {
  const p = getPortfolio(id);
  if (!p) return null;
  const s = await inspectStatic(p.url, signal);

  // Many sites block non-browser fetches (Cloudflare 403 etc.); a real browser may still get through.
  const tryRender = screenshots && (s.ok || s.httpStatus === 403 || s.httpStatus === 429 || s.httpStatus === null);
  const r = tryRender ? await renderPortfolio(id, s.finalUrl ?? p.url) : null;

  const rendered = Boolean(r?.screenshot);
  const status: InspectionUpdate["status"] =
    s.ok || rendered
      ? "live"
      : s.gone || (s.httpStatus && s.httpStatus >= 400 && s.httpStatus < 500 && ![401, 403, 429].includes(s.httpStatus))
        ? "dead"
        : "error";

  if (!rendered && screenshots && p.screenshot) deleteScreenshot(p.screenshot);

  saveInspection(id, {
    status,
    http_status: s.httpStatus,
    final_url: s.finalUrl,
    title: s.title ?? r?.title ?? null,
    description: s.description,
    og_image: s.ogImage,
    favicon: s.favicon,
    theme_color: s.themeColor,
    generator: s.generator,
    frameworks: s.frameworks,
    fonts: r?.fonts.length ? r.fonts : s.fonts,
    colors: r?.colors.length ? r.colors : s.colors,
    color_scheme: r?.colorScheme ?? s.colorScheme,
    screenshot: screenshots ? (r?.screenshot ?? null) : undefined,
    inspect_error: status === "live" ? (r?.error ?? null) : (s.error ?? r?.error ?? null),
  });
  return { status, error: s.error ?? r?.error ?? null, url: p.url };
}

async function inspectOne(job: Job, id: number, screenshots: boolean) {
  try {
    const res = await inspectPortfolio(id, screenshots, job.signal);
    if (res && res.status !== "live") job.log(`${res.url}: ${res.status}${res.error ? ` (${res.error})` : ""}`);
    job.bump("inspected");
  } catch (e) {
    job.log(`Inspect #${id} failed: ${e instanceof Error ? e.message : e}`);
  }
}

function inspectQueue(job: Job, screenshots: boolean, limit = screenshots ? RENDER_CONCURRENCY : STATIC_CONCURRENCY) {
  const inflight = new Set<Promise<void>>();
  return {
    add: async (id: number) => {
      while (inflight.size >= limit) await Promise.race(inflight);
      const task: Promise<void> = inspectOne(job, id, screenshots).finally(() => inflight.delete(task));
      inflight.add(task);
    },
    drain: async () => {
      await Promise.all(inflight);
    },
  };
}

async function inspectMany(job: Job, ids: number[], screenshots: boolean, concurrency = screenshots ? RENDER_CONCURRENCY : STATIC_CONCURRENCY) {
  if (!ids.length) return;
  job.set({ phase: screenshots ? "inspecting + screenshots" : "inspecting", total: ids.length, processed: 0 });
  job.log(`Inspecting ${ids.length} portfolios${screenshots ? " (with screenshots)" : ""}…`);
  await pool(ids, concurrency, job.signal, async (id) => {
    await inspectOne(job, id, screenshots);
    job.bump("processed");
  });
}

// ---------- full US sweep ----------

const DAY = 86_400_000;
const BUSINESS_ADDRESS = /\d{2,}.*\b(ste|suite|pmb|ave|avenue|street|st|road|rd|blvd|drive|dr|unit|floor)\b|\b(ste|suite|pmb)\s*#?\d/i;
// Fixed bounds keep slice keys stable between runs, so an interrupted sweep resumes where it stopped.
const SWEEP_FROM = Date.UTC(2007, 9, 1); // GitHub launched in 2008
const SWEEP_TO = Date.UTC(2030, 11, 31);
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);

// Search nodes can also be organizations or empty objects.
const isUser = (n: GqlUserSearch["search"]["nodes"][number]): n is GqlUser => "login" in n && Boolean(n.login && n.databaseId);

function devFromGql(n: GqlUser): Developer {
  return {
    id: n.databaseId!,
    login: n.login,
    name: n.name,
    avatar_url: n.avatarUrl,
    html_url: n.url,
    bio: n.bio,
    location: n.location,
    company: n.company,
    blog: n.websiteUrl,
    followers: n.followers.totalCount,
    public_repos: n.repositories.totalCount,
    ...parseLocation(n.location),
  };
}

/**
 * Visits every developer GitHub returns for each area's location terms (US state name, code and big cities,
 * or EU country names and big cities).
 * GitHub caps a search at 1,000 results, so any query above that is split by account-creation date
 * until each slice fits. Finished slices are stored in `search_slices`.
 */
async function sweepAreas(
  job: Job,
  p: CrawlParams,
  record: (dev: Developer, url: string, source: PortfolioSource, repo: GhRepo | null) => Promise<boolean>,
) {
  const areas = areasOf(p);
  const onWait = (m: string) => job.log(m);
  const extra = [p.language && `language:"${p.language}"`, p.minFollowers && `followers:>=${p.minFollowers}`, p.extraQuery?.trim()]
    .filter(Boolean)
    .join(" ");
  const sliceDone = db().prepare("SELECT 1 FROM search_slices WHERE key = ?");
  const markDone = db().prepare("INSERT OR REPLACE INTO search_slices (key, done_at) VALUES (?, ?)");
  job.set({ phase: "sweeping", total: areas.length, processed: 0 });

  for (const [i, { label: name, terms, accept }] of areas.entries()) {
    if (job.signal.aborted) break;
    let scanned = 0;
    let added = 0;
    job.set({ phase: `sweeping ${name} (${i + 1}/${areas.length})` });

    // "Joined after" narrows the signup-date range the sweep splits, instead of adding a second created: qualifier.
    const sweepFrom = p.joinedAfter ? Math.max(SWEEP_FROM, Date.parse(p.joinedAfter)) : SWEEP_FROM;
    const sweepTo = p.joinedBefore ? Math.min(SWEEP_TO, Date.parse(p.joinedBefore)) : SWEEP_TO;
    const slice = async (term: string, from: number, to: number): Promise<void> => {
      if (job.signal.aborted) return;
      const q = `type:user location:"${term}" created:${ymd(from)}..${ymd(to)}${extra ? ` ${extra}` : ""}`;
      if (sliceDone.get(q)) return;
      let after: string | null = null;
      for (let page = 0; !job.signal.aborted; page++) {
        const { search }: GqlUserSearch = await ghGraphql<GqlUserSearch>(USER_SEARCH_QUERY, { q, after }, { signal: job.signal, onWait });
        if (page === 0 && search.userCount > 1000 && to - from >= 2 * DAY) {
          const mid = from + Math.floor((to - from) / DAY / 2) * DAY;
          await slice(term, from, mid);
          await slice(term, mid + DAY, to);
          if (!job.signal.aborted) markDone.run(q, now());
          return;
        }
        for (const n of search.nodes) {
          if (!isUser(n)) continue;
          scanned++;
          // Accounts with no repos and no followers, or a street address as location, are almost always
          // businesses or registered-agent shells rather than developers.
          if (p.skipEmpty && !n.followers.totalCount && !n.repositories.totalCount) continue;
          if (BUSINESS_ADDRESS.test(n.location ?? "")) continue;
          const url = normalizeUrl(n.websiteUrl);
          if (!url || !isPortfolioHost(url) || !accept(n.location)) continue;
          if (isBlocked(n.login) || isKnownDeveloper(n.login)) continue;
          if (await record(devFromGql(n), url, "profile", null)) added++;
        }
        if (!search.pageInfo.hasNextPage) break;
        after = search.pageInfo.endCursor;
      }
      if (!job.signal.aborted) markDone.run(q, now());
    };

    for (const term of terms) await slice(term, sweepFrom, sweepTo);
    if (job.signal.aborted) break;
    job.log(`✓ ${name}: scanned ${scanned.toLocaleString()} developers, +${added.toLocaleString()} portfolios`);
    job.set({ processed: i + 1 });
  }
}

// ---------- background screenshots ----------

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    });
  });

/** Screenshots live portfolios that don't have one yet, most-followed developers first. Keeps going while a crawl runs. */
async function screenshotWorker(job: Job) {
  const next = db().prepare(
    `SELECT p.id FROM portfolios p JOIN developers d ON d.id = p.developer_id
     WHERE (p.status = 'live' OR (p.status = 'error' AND p.http_status IN (401, 403, 429, 503))) AND p.screenshot IS NULL AND p.screenshot_tried = 0
     ORDER BY COALESCE(d.followers, 0) DESC, p.id LIMIT 30`,
  );
  const left = db().prepare(`SELECT COUNT(*) AS n FROM portfolios p WHERE (p.status = 'live' OR (p.status = 'error' AND p.http_status IN (401, 403, 429, 503))) AND p.screenshot IS NULL AND p.screenshot_tried = 0`);
  const markTried = db().prepare("UPDATE portfolios SET screenshot_tried = 1 WHERE id = ?");
  let done = 0;
  job.log("Taking screenshots of live portfolios that don't have one, most-followed developers first.");

  while (!job.signal.aborted) {
    job.set({ phase: "taking screenshots", total: done + (left.get() as { n: number }).n, processed: done });
    const ids = (next.all() as { id: number }[]).map((r) => r.id);
    if (!ids.length) {
      const crawling = [...running.keys()].some((id) => id !== job.id && getJob(id)?.params.kind === "discover");
      if (!crawling) break;
      job.set({ phase: "waiting for the crawl to find more sites" });
      await sleep(30_000, job.signal);
      continue;
    }
    await pool(ids, RENDER_CONCURRENCY, job.signal, async (id) => {
      try {
        await inspectPortfolio(id, true, job.signal);
      } catch (e) {
        job.log(`Screenshot #${id} failed: ${e instanceof Error ? e.message : e}`);
      }
      markTried.run(id);
      job.bump("inspected");
      if (++done % 100 === 0) job.log(`${done.toLocaleString()} screenshots taken`);
    });
  }
}
