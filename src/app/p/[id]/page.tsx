import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { CurationPanel, PortfolioActions } from "@/components/Curation";
import { PreviewPane } from "@/components/PreviewPane";
import { Palette } from "@/components/Swatches";
import { getFacets, getPortfolio, otherPortfoliosOf } from "@/lib/portfolios";

export default function PortfolioPage({ params }: PageProps<"/p/[id]">) {
  return (
    <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
      <Suspense fallback={<div className="h-[70vh] animate-pulse rounded-xl bg-surface" />}>
        <Detail params={params} />
      </Suspense>
    </main>
  );
}

const SOURCE_LABEL = { topic: "Repo tagged as portfolio", pages: "GitHub Pages repo", profile: "Profile website" };

async function Detail({ params }: { params: PageProps<"/p/[id]">["params"] }) {
  await connection();
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? getPortfolio(id) : null;
  if (!p) notFound();

  const others = otherPortfoliosOf(p.developer_id, p.id);
  const knownTags = getFacets().tags.map((t) => t.value);
  const title = p.title || p.url.replace(/^https?:\/\//, "");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <Link href="/" className="text-sm text-muted hover:text-foreground">
            ← Gallery
          </Link>
          <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight">{title}</h1>
          <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-sm text-accent hover:underline">
            {p.url}
          </a>
          {p.description && <p className="mt-2 max-w-3xl text-sm text-muted">{p.description}</p>}
        </div>
        <PortfolioActions id={p.id} developerId={p.dev.id} login={p.dev.login} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <PreviewPane
            id={p.id}
            url={p.final_url ?? p.url}
            screenshot={p.screenshot}
            version={p.checked_at}
            ogImage={p.og_image}
            title={title}
            color={p.theme_color ?? p.colors[0]?.hex ?? null}
          />

          <div className="grid gap-6 md:grid-cols-2">
            <Section title="Color palette">
              <Palette colors={p.colors} />
              <p className="mt-3 text-xs text-muted">
                {p.color_scheme ? `${p.color_scheme === "dark" ? "Dark" : "Light"} theme` : "Theme unknown"}
                {p.theme_color && (
                  <>
                    {" · theme-color "}
                    <span className="inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: p.theme_color }} />{" "}
                    <code>{p.theme_color}</code>
                  </>
                )}
              </p>
            </Section>
            <Section title="Typography">
              {p.fonts.length ? (
                <ul className="flex flex-col gap-2">
                  {p.fonts.map((f) => (
                    <li key={f} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                      <span className="truncate" style={{ fontFamily: `"${f}", var(--font-geist-sans)` }}>
                        {f}
                      </span>
                      <span className="flex shrink-0 gap-3 text-xs">
                        <Link href={`/?font=${encodeURIComponent(f)}`} className="text-muted hover:text-foreground">
                          Others
                        </Link>
                        <a
                          href={`https://fonts.google.com/?query=${encodeURIComponent(f)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent hover:underline"
                        >
                          Google Fonts ↗
                        </a>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No fonts detected.</p>
              )}
            </Section>
          </div>

          <Section title="Tech stack">
            <div className="flex flex-wrap gap-2">
              {p.frameworks.length ? (
                p.frameworks.map((f) => (
                  <Link key={f} href={`/?framework=${encodeURIComponent(f)}`} className="chip text-xs hover:text-foreground">
                    {f}
                  </Link>
                ))
              ) : (
                <span className="text-sm text-muted">Nothing detected.</span>
              )}
            </div>
            {p.generator && <p className="mt-2 text-xs text-muted">Generator: {p.generator}</p>}
          </Section>
        </div>

        <aside className="flex flex-col gap-6">
          <Section title="Your research">
            <CurationPanel id={p.id} review={p.review} favorite={p.favorite} rating={p.rating} tags={p.tags} notes={p.notes} knownTags={knownTags} />
          </Section>

          <Section title="Developer">
            <div className="flex items-center gap-3">
              {p.dev.avatar_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.dev.avatar_url} alt="" className="h-12 w-12 rounded-full" />
              )}
              <div className="min-w-0">
                <p className="truncate font-medium">{p.dev.name ?? p.dev.login}</p>
                <a href={p.dev.html_url ?? `https://github.com/${p.dev.login}`} target="_blank" rel="noopener noreferrer" className="text-sm text-accent hover:underline">
                  @{p.dev.login} on GitHub ↗
                </a>
              </div>
            </div>
            {p.dev.bio && <p className="mt-3 text-sm">{p.dev.bio}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <Meta label="Location" value={p.dev.location} />
              <Meta label="Company" value={p.dev.company} />
              <Meta label="Followers" value={p.dev.followers?.toLocaleString()} />
              <Meta label="Public repos" value={p.dev.public_repos?.toLocaleString()} />
            </dl>
            {others.length > 0 && (
              <div className="mt-3 border-t border-line pt-3">
                <p className="label">Other sites by this developer</p>
                <ul className="flex flex-col gap-1 text-sm">
                  {others.map((o) => (
                    <li key={o.id}>
                      <Link href={`/p/${o.id}`} className="text-accent hover:underline">
                        {o.title || o.url}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>

          <Section title="Source">
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <Meta label="Found via" value={SOURCE_LABEL[p.source]} />
              <Meta label="Status" value={`${p.status}${p.http_status ? ` (${p.http_status})` : ""}`} />
              <Meta
                label="Repository"
                value={
                  p.repo_full_name && (
                    <a href={`https://github.com/${p.repo_full_name}`} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                      {p.repo_full_name}
                    </a>
                  )
                }
              />
              <Meta label="Stars" value={p.repo_full_name ? p.repo_stars.toLocaleString() : null} />
              <Meta label="Repo language" value={p.repo_language} />
              <Meta label="Last push" value={p.repo_pushed_at?.slice(0, 10)} />
              <Meta label="Discovered" value={p.discovered_at.slice(0, 10)} />
              <Meta label="Last checked" value={p.checked_at?.slice(0, 10) ?? "never"} />
            </dl>
            {p.repo_topics.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {p.repo_topics.map((t) => (
                  <span key={t} className="chip">
                    {t}
                  </span>
                ))}
              </div>
            )}
            {p.inspect_error && <p className="mt-3 text-xs text-red-600">Last check: {p.inspect_error}</p>}
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Meta({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="truncate">{value}</dd>
    </div>
  );
}
