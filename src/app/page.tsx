import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { FilterBar } from "@/components/FilterBar";
import { ReviewControl } from "@/components/ReviewControl";
import { SwatchDots } from "@/components/Swatches";
import { Thumb } from "@/components/Thumb";
import { filtersToQuery, parseFilters } from "@/lib/filters";
import { getFacets, getStats, listPortfolios } from "@/lib/portfolios";
import type { PortfolioFilters, PortfolioWithDev } from "@/lib/types";

export default function GalleryPage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
      <Suspense fallback={<GallerySkeleton />}>
        <Gallery searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Gallery({
  searchParams,
}: {
  searchParams: PageProps<"/">["searchParams"];
}) {
  await connection();
  const filters = parseFilters(await searchParams);
  const stats = getStats();

  if (stats.total === 0) return <EmptyState />;

  const { items, total, page, pages } = listPortfolios(filters);
  const facets = getFacets();

  return (
    <div className="flex flex-col gap-6">
      <Stats stats={stats} />
      <FilterBar filters={filters} facets={facets} total={total} />
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line py-20 text-center text-muted">
          No portfolios match these filters.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {items.map((p) => (
            <li key={p.id}>
              <Card p={p} />
            </li>
          ))}
        </ul>
      )}
      <Pagination filters={filters} page={page} pages={pages} />
    </div>
  );
}

function Stats({ stats }: { stats: ReturnType<typeof getStats> }) {
  const items: [string, number, string | null][] = [
    ["Live portfolios", stats.live, null],
    ["Not seen yet", stats.unseen, "/?review=unseen"],
    ["Checked", stats.approved, "/?review=approved"],
    ["Not checked", stats.rejected, "/?review=rejected"],
    ["Favorites", stats.favorites, "/?favorites=1"],
    ["Dead / errors", stats.dead, "/?status=dead"],
  ];
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Portfolio gallery
        </h1>
        <p className="text-sm text-muted">
          Developer portfolios discovered on GitHub, analyzed for type, color
          and tech.
        </p>
      </div>
      <dl className="flex flex-wrap gap-6">
        {items.map(([label, value, href]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {href ? (
                <Link href={href} className="hover:text-accent">
                  {value.toLocaleString()}
                </Link>
              ) : (
                value.toLocaleString()
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const REVIEW_BORDER = {
  unseen: "border-line",
  approved: "border-emerald-500 ring-1 ring-emerald-500/40",
  rejected: "border-red-400/60",
};

function Card({ p }: { p: PortfolioWithDev }) {
  const title = p.title || p.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <div
      className={`group relative overflow-hidden rounded-xl border bg-card transition hover:-translate-y-0.5 hover:shadow-lg ${REVIEW_BORDER[p.review]}`}
    >
      <Link
        href={`/p/${p.id}`}
        className={`block transition ${p.review === "rejected" ? "opacity-60 hover:opacity-100" : ""}`}
      >
        <div className="relative aspect-[16/10] overflow-hidden border-b border-line bg-surface">
          <Thumb
            id={p.id}
            screenshot={p.screenshot}
            version={p.checked_at}
            ogImage={p.og_image}
            title={title}
            color={p.theme_color ?? p.colors[0]?.hex ?? null}
            className="h-full w-full transition duration-500 group-hover:scale-[1.02]"
          />
          {p.status !== "live" && (
            <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
              {p.status}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2 p-3">
          <div className="flex items-start gap-2">
            {p.dev.avatar_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`${p.dev.avatar_url}${p.dev.avatar_url.includes("?") ? "&" : "?"}s=64`}
                alt=""
                className="h-8 w-8 shrink-0 rounded-full"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={title}>
                {title}
              </p>
              <p className="truncate text-xs text-muted">
                {p.dev.name ? `${p.dev.name} · ` : ""}@{p.dev.login}
                {p.dev.location ? ` · ${p.dev.location}` : ""}
              </p>
            </div>
            {p.rating > 0 && (
              <span className="text-xs text-amber-500">
                {"★".repeat(p.rating)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <SwatchDots colors={p.colors} />
            <div
              className="flex min-w-0 flex-1 flex-wrap justify-end gap-1 overflow-hidden"
              style={{ maxHeight: "1.4rem" }}
            >
              {p.fonts[0] && <span className="chip">Aa {p.fonts[0]}</span>}
              {p.frameworks.slice(0, 3).map((f) => (
                <span key={f} className="chip">
                  {f}
                </span>
              ))}
            </div>
          </div>
        </div>
      </Link>
      <div className="flex items-center gap-2 border-t border-line p-2">
        <div className="min-w-0 flex-1">
          <ReviewControl id={p.id} review={p.review} compact />
        </div>
        <a
          href={p.dev.html_url ?? `https://github.com/${p.dev.login}`}
          target="_blank"
          rel="noopener noreferrer"
          title={`@${p.dev.login} on GitHub`}
          aria-label={`Open @${p.dev.login} on GitHub`}
          className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-line text-muted transition hover:border-foreground hover:text-foreground"
        >
          <GitHubIcon className="h-4 w-4" />
        </a>
        <a
          href={p.final_url ?? p.url}
          target="_blank"
          rel="noopener noreferrer"
          title={`Open ${p.final_url ?? p.url} in a new tab`}
          className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-lg bg-foreground px-2.5 text-xs font-medium text-background transition hover:opacity-85"
        >
          Visit <span aria-hidden>↗</span>
        </a>
      </div>
      <FavoriteButton
        id={p.id}
        favorite={p.favorite}
        className="absolute right-2 top-2"
      />
    </div>
  );
}

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className={className}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function Pagination({
  filters,
  page,
  pages,
}: {
  filters: PortfolioFilters;
  page: number;
  pages: number;
}) {
  if (pages <= 1) return null;
  const href = (n: number) =>
    `/${filtersToQuery(filters, { page: n > 1 ? String(n) : undefined })}`;
  return (
    <nav className="flex items-center justify-center gap-3 text-sm">
      {page > 1 ? (
        <Link className="btn" href={href(page - 1)}>
          ← Previous
        </Link>
      ) : (
        <span className="btn opacity-40">← Previous</span>
      )}
      <span className="text-muted tabular-nums">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <Link className="btn" href={href(page + 1)}>
          Next →
        </Link>
      ) : (
        <span className="btn opacity-40">Next →</span>
      )}
    </nav>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-dashed border-line p-10 text-center">
      <h1 className="text-xl font-semibold">No portfolios yet</h1>
      <p className="mt-2 text-sm text-muted">
        Run your first crawl to discover developer portfolios through the GitHub
        API. Each one gets analyzed for fonts, colors and frameworks, and can be
        screenshotted.
      </p>
      <Link href="/crawl" className="btn-primary mt-6">
        Start a crawl →
      </Link>
    </div>
  );
}

function GallerySkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="h-12 w-72 animate-pulse rounded-lg bg-surface" />
      <div className="h-20 animate-pulse rounded-lg bg-surface" />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div
            key={i}
            className="aspect-[4/3] animate-pulse rounded-xl bg-surface"
          />
        ))}
      </div>
    </div>
  );
}
