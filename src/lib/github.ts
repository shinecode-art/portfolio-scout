import "server-only";
import "./network";

const API = "https://api.github.com";
// The hourly core limit can take up to an hour to reset; long crawls just wait (and stay cancellable).
const MAX_RATE_LIMIT_WAIT_MS = 65 * 60 * 1000;

export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function hasToken() {
  return Boolean(process.env.GITHUB_TOKEN?.trim());
}

function headers(): HeadersInit {
  const h: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "portfolio-scout (design research)",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Error("cancelled"));
    });
  });

// The search API allows 30 req/min with a token and 10 without; space calls out.
let lastSearchAt = 0;
async function paceSearch(signal?: AbortSignal) {
  const gap = hasToken() ? 2100 : 6500;
  const wait = lastSearchAt + gap - Date.now();
  if (wait > 0) await sleep(wait, signal);
  lastSearchAt = Date.now();
}

const ATTEMPTS = 6;
// Network drops and GitHub 5xx errors are retried until they've lasted this long, so a multi-day sweep
// survives a Wi-Fi blip or a GitHub incident instead of failing. Waits back off to at most a minute.
const MAX_OUTAGE_MS = 2 * 60 * 60 * 1000;
const MAX_OUTAGE_STEP_MS = 60 * 1000;

export async function gh<T>(
  pathOrUrl: string,
  opts: { signal?: AbortSignal; onWait?: (msg: string) => void; body?: unknown } = {},
): Promise<T> {
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : API + pathOrUrl;
  if (url.startsWith(`${API}/search/`)) await paceSearch(opts.signal);

  let outageStart = 0;
  let outageTries = 0;
  /** Waits before retrying an outage-like failure; false once the outage has lasted too long. */
  const waitOutOutage = async (what: string) => {
    if (opts.signal?.aborted) return false;
    outageStart ||= Date.now();
    const elapsed = Date.now() - outageStart;
    if (elapsed > MAX_OUTAGE_MS) return false;
    const ms = Math.min(5000 * 2 ** outageTries++, MAX_OUTAGE_STEP_MS);
    const since = elapsed >= 60_000 ? ` (unreachable for ${Math.round(elapsed / 60_000)} min)` : "";
    opts.onWait?.(`${what}${since}, retrying in ${Math.round(ms / 1000)}s…`);
    await sleep(ms, opts.signal);
    return true;
  };

  // `attempt` only counts rate-limit waits; outages are bounded by time instead (see MAX_OUTAGE_MS).
  for (let attempt = 0; attempt < ATTEMPTS; ) {
    let res: Response;
    let data: T | undefined;
    try {
      res = await fetch(url, {
        method: opts.body ? "POST" : "GET",
        headers: { ...headers(), ...(opts.body ? { "Content-Type": "application/json" } : {}) },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: opts.signal,
        cache: "no-store",
      });
      // Read the body inside the try: a connection dropped mid-response throws "terminated" here.
      if (res.ok) data = (await res.json()) as T;
    } catch (e) {
      // Transient network errors ("fetch failed", "terminated", resets): back off and retry.
      if (await waitOutOutage(`Network error talking to GitHub (${e instanceof Error ? e.message : e})`)) continue;
      throw e;
    }
    if (res.ok) return data as T;
    if (res.status >= 500) {
      if (await waitOutOutage(`GitHub returned ${res.status}`)) continue;
    } else {
      outageStart = 0;
      outageTries = 0;
    }

    const remaining = res.headers.get("x-ratelimit-remaining");
    const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0) * 1000;
    const retryAfter = Number(res.headers.get("retry-after") ?? 0) * 1000;
    const rateLimited = res.status === 429 || (res.status === 403 && (remaining === "0" || retryAfter > 0));

    if (rateLimited) {
      const wait = retryAfter || Math.max(reset - Date.now(), 1000) + 1000;
      if (wait > MAX_RATE_LIMIT_WAIT_MS) {
        throw new GitHubError(
          `GitHub rate limit reached; resets at ${new Date(reset).toLocaleTimeString()}.` +
            (hasToken() ? "" : " Add a GITHUB_TOKEN to .env.local for much higher limits."),
          res.status,
        );
      }
      opts.onWait?.(`Rate limited by GitHub, waiting ${Math.ceil(wait / 1000)}s…`);
      await sleep(wait, opts.signal);
      attempt++;
      continue;
    }
    let message = res.statusText;
    try {
      message = ((await res.json()) as { message?: string }).message ?? message;
    } catch {}
    throw new GitHubError(`GitHub ${res.status}: ${message}`, res.status);
  }
  throw new GitHubError("GitHub request failed after retries", 0);
}

// ---------- GraphQL ----------

let lastGraphqlAt = 0;

/** GitHub GraphQL call; waits out rate limits like `gh`. Requires a token. */
export async function ghGraphql<T>(
  query: string,
  variables: Record<string, unknown>,
  opts: { signal?: AbortSignal; onWait?: (msg: string) => void } = {},
): Promise<T> {
  if (!hasToken()) throw new GitHubError("The full sweep uses GitHub's GraphQL API, which needs a GITHUB_TOKEN.", 401);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    // Stay well under GitHub's secondary (abuse) limits.
    const wait = lastGraphqlAt + 1000 - Date.now();
    if (wait > 0) await sleep(wait, opts.signal);
    lastGraphqlAt = Date.now();

    const res = await gh<{ data?: T; errors?: { type?: string; message: string }[] }>("/graphql", { ...opts, body: { query, variables } });
    if (res.data && !res.errors?.length) return res.data;
    const err = res.errors?.[0];
    if (err?.type === "RATE_LIMITED") {
      const reset = await getRateLimit();
      const until = (reset?.graphql?.reset ?? Date.now() / 1000 + 600) * 1000;
      const ms = Math.max(until - Date.now(), 5000) + 2000;
      opts.onWait?.(`GraphQL rate limit reached, waiting ${Math.ceil(ms / 60000)} min…`);
      await sleep(ms, opts.signal);
      continue;
    }
    // Search sometimes times out on GitHub's side ("Something went wrong"); retry those.
    if (res.data && err) return res.data; // partial data is still useful
    if (attempt < ATTEMPTS - 1) {
      opts.onWait?.(`GitHub GraphQL error (${err?.message ?? "unknown"}), retrying…`);
      await sleep(5000 * 2 ** attempt, opts.signal);
      continue;
    }
    throw new GitHubError(`GitHub GraphQL: ${err?.message ?? "unknown error"}`, 0);
  }
  throw new GitHubError("GitHub GraphQL request failed after retries", 0);
}

export interface GqlUser {
  databaseId: number | null;
  login: string;
  name: string | null;
  avatarUrl: string;
  url: string;
  bio: string | null;
  location: string | null;
  company: string | null;
  websiteUrl: string | null;
  followers: { totalCount: number };
  repositories: { totalCount: number };
}

export interface GqlUserSearch {
  search: {
    userCount: number;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: (GqlUser | Record<string, never>)[];
  };
}

export const USER_SEARCH_QUERY = `
query ($q: String!, $after: String) {
  search(type: USER, query: $q, first: 100, after: $after) {
    userCount
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on User {
        databaseId login name avatarUrl url bio location company websiteUrl
        followers { totalCount }
        repositories(privacy: PUBLIC, ownerAffiliations: OWNER) { totalCount }
      }
    }
  }
}`;

export interface GhOwner {
  id: number;
  login: string;
  avatar_url: string;
  html_url: string;
  type: string;
}

export interface GhRepo {
  full_name: string;
  name: string;
  owner: GhOwner;
  description: string | null;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  stargazers_count: number;
  pushed_at: string | null;
  fork: boolean;
  archived: boolean;
}

export interface GhUser extends GhOwner {
  name: string | null;
  bio: string | null;
  location: string | null;
  company: string | null;
  blog: string | null;
  followers: number;
  public_repos: number;
}

export interface GhSearch<T> {
  total_count: number;
  incomplete_results: boolean;
  items: T[];
}

export interface RateLimit {
  core: { limit: number; remaining: number; reset: number };
  search: { limit: number; remaining: number; reset: number };
  graphql?: { limit: number; remaining: number; reset: number };
}

export async function getRateLimit(): Promise<RateLimit | null> {
  try {
    const data = await gh<{ resources: RateLimit }>("/rate_limit");
    return data.resources;
  } catch {
    return null;
  }
}
