import { connection } from "next/server";
import { Suspense } from "react";
import { CrawlConsole } from "@/components/CrawlConsole";
import { listJobs } from "@/lib/crawler";
import { getRateLimit, hasToken } from "@/lib/github";
import { getStats } from "@/lib/portfolios";

export default function CrawlPage() {
  return (
    <main className="mx-auto flex max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Crawl GitHub</h1>
        <p className="text-sm text-muted">
          Discover portfolios through the official GitHub Search API, then visit each site to extract its fonts, colors and tech stack.
        </p>
      </div>
      <Suspense fallback={<div className="h-16 animate-pulse rounded-xl bg-surface" />}>
        <TokenStatus />
      </Suspense>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-surface" />}>
        <Console />
      </Suspense>
      <p className="text-xs text-muted">
        Only public data is collected, and email addresses never are. Follow{" "}
        <a className="underline" href="https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies" target="_blank" rel="noopener noreferrer">
          GitHub&apos;s Acceptable Use Policies
        </a>
        : use this for research and don&apos;t contact developers in bulk. On a portfolio&apos;s page, “Remove &amp; exclude developer” keeps that
        person out of all future crawls.
      </p>
    </main>
  );
}

async function Console() {
  await connection();
  return <CrawlConsole initialJobs={listJobs()} initialStats={getStats()} />;
}

async function TokenStatus() {
  await connection();
  const token = hasToken();
  const limits = await getRateLimit();
  const reset = (t: number) => new Date(t * 1000).toLocaleTimeString();
  return (
    <div
      className={`flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border px-4 py-3 text-sm ${
        token ? "border-line bg-card" : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
      }`}
    >
      <span className="font-medium">{token ? "✓ GitHub token configured" : "⚠ No GitHub token: anonymous limits are very low"}</span>
      {limits ? (
        <>
          <span className="text-muted">
            Search: {limits.search.remaining}/{limits.search.limit} (resets {reset(limits.search.reset)})
          </span>
          <span className="text-muted">
            Core API: {limits.core.remaining.toLocaleString()}/{limits.core.limit.toLocaleString()} (resets {reset(limits.core.reset)})
          </span>
        </>
      ) : (
        <span className="text-muted">Couldn&apos;t reach the GitHub API (or the token is invalid).</span>
      )}
      {!token && (
        <span className="w-full text-xs">
          Create a token at github.com/settings/tokens (no scopes needed) and add <code>GITHUB_TOKEN=…</code> to <code>.env.local</code>,
          then restart the server.
        </span>
      )}
    </div>
  );
}
