"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CrawlJob, CrawlParams } from "@/lib/types";
import { CANADA, COUNTRY_BY_CODE, EU_CODES, EU_COUNTRIES, regionOf, UK } from "@/lib/euCountries";
import { STATE_BY_CODE, US_STATES } from "@/lib/usStates";

interface Stats {
  total: number;
  live: number;
  pending: number;
  dead: number;
  missingShots: number;
  errors: number;
}

const SOURCES: { value: CrawlParams["source"]; label: string; hint: string }[] = [
  { value: "topic", label: "Portfolio repos", hint: "Repos tagged portfolio, personal-website and similar, using their homepage URL." },
  { value: "pages", label: "GitHub Pages sites", hint: "Repos named username.github.io: classic personal sites." },
  { value: "profile", label: "Developer profiles", hint: "Users matched by location, followers and language, using the website on their profile." },
];

const defaults: CrawlParams = {
  kind: "discover",
  source: "profile",
  sort: "stars",
  language: "",
  minStars: undefined,
  pushedAfter: "",
  location: "",
  minFollowers: undefined,
  extraQuery: "",
  maxResults: 50,
  skipTemplates: true,
  inspect: true,
  screenshots: false, // screenshots take a lot of disk space; opt in per crawl
};

export function CrawlConsole({ initialJobs, initialStats }: { initialJobs: CrawlJob[]; initialStats: Stats }) {
  const [jobs, setJobs] = useState(initialJobs);
  const [stats, setStats] = useState(initialStats);
  const [form, setForm] = useState<CrawlParams>(defaults);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const running = jobs.some((j) => j.status === "running");
  const crawlRunning = jobs.some((j) => j.status === "running" && j.params.kind !== "screenshots");

  const reload = async () => {
    const res = await fetch("/api/crawl", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { jobs: CrawlJob[]; stats: Stats };
      setJobs(data.jobs);
      setStats(data.stats);
    }
  };

  // Poll fast while a job runs; otherwise refresh occasionally (navigation keeps this component's state).
  useEffect(() => {
    const first = setTimeout(reload, 0);
    const t = setInterval(reload, running ? 1500 : 15000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [running]);

  const start = async (params: CrawlParams) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      if (!res.ok) setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Error ${res.status}`);
      await reload();
    } finally {
      setSubmitting(false);
    }
  };

  const set = <K extends keyof CrawlParams>(k: K, v: CrawlParams[K]) => setForm((f) => ({ ...f, [k]: v }));
  const users = form.source === "profile";
  const [region, setRegion] = useState<"custom" | "us" | "eu" | "uk" | "ca">("us");
  const [pickedUs, setPickedUs] = useState<Set<string>>(() => new Set(US_STATES.map((s) => s.code)));
  const [pickedEu, setPickedEu] = useState<Set<string>>(() => new Set(EU_COUNTRIES.map((c) => c.code)));
  const [perState, setPerState] = useState(20);
  const [sweepAll, setSweepAll] = useState(true);
  const [skipEmpty, setSkipEmpty] = useState(true);
  // "Area" mode: a list of US states or EU countries, each searched on its own.
  const areaMode = users && region !== "custom";
  const eu = region === "eu";
  const uk = region === "uk"; // UK and Canada are single areas, so no picker
  const ca = region === "ca";
  const single = uk || ca;
  const picked = uk ? new Set([UK.code]) : ca ? new Set([CANADA.code]) : eu ? pickedEu : pickedUs;
  const setPicked = eu ? setPickedEu : setPickedUs;
  const areaList = eu ? EU_COUNTRIES : US_STATES;
  const areaWord = eu || single ? "country" : "state";

  return (
    <div className="grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
      <form
        className="flex flex-col gap-4 rounded-xl border border-line bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (areaMode) {
            if (!picked.size) return setError(`Pick at least one ${areaWord}.`);
            const areas = eu || single ? { euCountries: [...picked], usStates: undefined } : { usStates: [...picked], euCountries: undefined };
            start({ ...form, kind: "discover", ...areas, perState, exhaustive: sweepAll, skipEmpty, location: undefined });
          } else start({ ...form, kind: "discover", usStates: undefined, euCountries: undefined });
        }}
      >
        <fieldset>
          <legend className="label">Where to look</legend>
          <div className="flex flex-col gap-2">
            {SOURCES.map((s) => (
              <label
                key={s.value}
                className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${form.source === s.value ? "border-accent bg-accent/5" : "border-line"}`}
              >
                <input type="radio" name="source" checked={form.source === s.value} onChange={() => set("source", s.value)} className="mt-0.5" />
                <span>
                  <span className="font-medium">{s.label}</span>
                  <span className="block text-xs text-muted">{s.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {users && (
          <fieldset className="flex flex-col gap-3">
            <legend className="label">Region</legend>
            <div className="flex rounded-lg bg-surface p-0.5 text-sm">
              {(
                [
                  ["us", "US states"],
                  ["eu", "EU countries"],
                  ["uk", "UK"],
                  ["ca", "Canada"],
                  ["custom", "Custom"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setRegion(v)}
                  className={`flex-1 rounded-md px-3 py-1.5 ${region === v ? "bg-card font-medium shadow-sm" : "text-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {areaMode && uk && (
              <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted">
                England, Scotland, Wales and Northern Ireland: searched as &ldquo;United Kingdom&rdquo;, &ldquo;UK&rdquo;, each nation&apos;s
                name and the big cities (London, Manchester, Edinburgh…). Kept separate from the EU.
              </p>
            )}
            {areaMode && ca && (
              <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted">
                Searched as &ldquo;Canada&rdquo;, each province and territory, and the big tech cities (Toronto, Vancouver, Montreal,
                Waterloo…). &ldquo;London, Ontario&rdquo; counts as Canada, &ldquo;Ontario, CA&rdquo; as California.
              </p>
            )}
            {areaMode && !single && (
              <AreaPicker
                key={region}
                areas={areaList}
                wide={eu}
                picked={picked}
                onToggle={(code) =>
                  setPicked((prev) => {
                    const next = new Set(prev);
                    if (next.has(code)) next.delete(code);
                    else next.add(code);
                    return next;
                  })
                }
                onAll={() => setPicked(new Set(areaList.map((s) => s.code)))}
                onNone={() => setPicked(new Set())}
              />
            )}
          </fieldset>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={users ? "Language used" : "Repo language"}>
            <input className="input" placeholder="e.g. TypeScript" value={form.language ?? ""} onChange={(e) => set("language", e.target.value)} />
          </Field>
          {users ? (
            <>
              {areaMode ? (
                <Field label="How many">
                  <select className="input" value={sweepAll ? "all" : "quota"} onChange={(e) => setSweepAll(e.target.value === "all")}>
                    <option value="all">All (full sweep)</option>
                    <option value="quota">A number per {areaWord}</option>
                  </select>
                </Field>
              ) : (
                <Field label="Location(s), comma separated">
                  <input
                    className="input"
                    placeholder="e.g. TX, Texas"
                    title="Separate several locations with commas"
                    value={form.location ?? ""}
                    onChange={(e) => set("location", e.target.value)}
                  />
                </Field>
              )}
              <Field label="Min followers">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={form.minFollowers ?? ""}
                  onChange={(e) => set("minFollowers", e.target.value ? Number(e.target.value) : undefined)}
                />
              </Field>
              <Field label="Joined after">
                <input
                  className="input"
                  type="date"
                  value={form.joinedAfter ?? ""}
                  onChange={(e) => set("joinedAfter", e.target.value || undefined)}
                />
              </Field>
              <Field label="Joined before">
                <input
                  className="input"
                  type="date"
                  value={form.joinedBefore ?? ""}
                  onChange={(e) => set("joinedBefore", e.target.value || undefined)}
                />
              </Field>
            </>
          ) : (
            <>
              <Field label="Min stars">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={form.minStars ?? ""}
                  onChange={(e) => set("minStars", e.target.value ? Number(e.target.value) : undefined)}
                />
              </Field>
              <Field label="Updated after">
                <input className="input" type="date" value={form.pushedAfter ?? ""} onChange={(e) => set("pushedAfter", e.target.value)} />
              </Field>
            </>
          )}
          <Field label="Order">
            <select className="input" value={form.sort} onChange={(e) => set("sort", e.target.value as CrawlParams["sort"])}>
              <option value="stars">{users ? "Most followers" : "Most stars"}</option>
              <option value="updated">{users ? "Newest accounts" : "Recently updated"}</option>
              <option value="best">Best match</option>
            </select>
          </Field>
          {areaMode && sweepAll ? (
            <Field label="Up to">
              <p className="flex h-9 items-center text-sm font-medium">Everyone with a website</p>
            </Field>
          ) : areaMode ? (
            <Field label={`Portfolios per ${areaWord}`}>
              <input
                className="input"
                type="number"
                min={1}
                max={200}
                value={perState}
                onChange={(e) => setPerState(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
              />
            </Field>
          ) : (
            <Field label="Max portfolios">
              <input
                className="input"
                type="number"
                min={1}
                max={1000}
                value={form.maxResults}
                onChange={(e) => set("maxResults", Number(e.target.value) || 1)}
              />
            </Field>
          )}
        </div>

        <Field label="Extra search qualifiers (optional)">
          <input
            className="input font-mono text-xs"
            placeholder={users ? "e.g. repos:>10" : "e.g. threejs in:readme"}
            value={form.extraQuery ?? ""}
            onChange={(e) => set("extraQuery", e.target.value)}
          />
        </Field>

        <div className="flex flex-col gap-2 text-sm">
          {!users && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.skipTemplates} onChange={(e) => set("skipTemplates", e.target.checked)} />
              Skip templates &amp; themes (keep real personal sites)
            </label>
          )}
          {areaMode && sweepAll && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={skipEmpty} onChange={(e) => setSkipEmpty(e.target.checked)} />
              Skip empty accounts (no public repos and no followers)
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.inspect} onChange={(e) => set("inspect", e.target.checked)} />
            Analyze each site (fonts, colors, frameworks)
          </label>
          <label className={`flex items-center gap-2 ${form.inspect ? "" : "opacity-50"}`}>
            <input type="checkbox" disabled={!form.inspect} checked={form.inspect && form.screenshots} onChange={(e) => set("screenshots", e.target.checked)} />
            {areaMode && sweepAll ? "Take screenshots in a parallel background job" : "Take screenshots with a headless browser (slower)"}
          </label>
          {areaMode && sweepAll && (
            <p className="rounded-lg bg-surface px-3 py-2 text-xs text-muted">
              The full sweep reads every developer GitHub lists for each {eu || single ?"country, under its own names and its big cities" : "state, its code and its big cities"},
              splitting searches by signup date to get past GitHub&apos;s 1,000-result limit. It can run for days; progress is saved,
              so starting it again after a restart continues where it stopped. Pick &ldquo;Developer profiles → {uk ? "UK" : ca ? "Canada" : eu ? "EU countries" : "US states"}&rdquo; again to resume.
            </p>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

        <button type="submit" className="btn-primary" disabled={crawlRunning || submitting}>
          {crawlRunning ? "Crawl in progress…" : areaMode && sweepAll ? "Start full sweep" : "Start crawl"}
        </button>
      </form>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-sm">
          <span>
            <b className="tabular-nums">{stats.live.toLocaleString()}</b> <span className="text-muted">live</span>
          </span>
          <span>
            <b className="tabular-nums">{stats.pending.toLocaleString()}</b> <span className="text-muted">awaiting check</span>
          </span>
          <span>
            <b className="tabular-nums">{stats.dead.toLocaleString()}</b> <span className="text-muted">dead / errors</span>
          </span>
          {stats.errors > 0 && (
            <button
              type="button"
              className="btn ml-auto"
              title="Sites that timed out or refused the request get another, slower check"
              disabled={crawlRunning || submitting}
              onClick={() => start({ ...defaults, kind: "inspect", recheckErrors: true, screenshots: false })}
            >
              Re-check {stats.errors.toLocaleString()} errors
            </button>
          )}
          {stats.pending > 0 && (
            <button
              type="button"
              className="btn"
              disabled={crawlRunning || submitting}
              onClick={() => start({ ...defaults, kind: "inspect", maxResults: 1000, screenshots: form.screenshots })}
            >
              Check pending now
            </button>
          )}
        </div>

        {jobs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line py-16 text-center text-sm text-muted">No crawls yet.</p>
        ) : (
          jobs.map((j) => (
            <JobCard
              key={j.id}
              job={j}
              onCancel={async () => {
                await fetch(`/api/crawl/${j.id}`, { method: "DELETE" });
                await reload();
              }}
              onResume={
                // Only the latest sweep of each region (US / EU / UK) can be resumed.
                j.status !== "running" &&
                j.params.exhaustive &&
                !crawlRunning &&
                j.id === jobs.find((x) => x.params.exhaustive && sweepRegion(x) === sweepRegion(j))?.id
                  ? () => start(j.params)
                  : undefined
              }
            />
          ))
        )}
      </div>
    </div>
  );
}

/** Which region a sweep covers, from its first area: "US", "EU", "UK" or "CA". */
const sweepRegion = (j: CrawlJob) => (j.params.usStates?.length ? "US" : regionOf(j.params.euCountries?.[0]));

/** "all EU countries + United Kingdom", or the names when only some are covered. */
function countriesLabel(codes: string[]) {
  const allEu = EU_CODES.every((c) => codes.includes(c));
  const rest = codes.filter((c) => !allEu || !EU_CODES.includes(c)).map((c) => COUNTRY_BY_CODE.get(c)?.name ?? c);
  return [allEu && "all EU countries", ...rest].filter(Boolean).join(" + ");
}

function AreaPicker({
  areas,
  wide,
  picked,
  onToggle,
  onAll,
  onNone,
}: {
  areas: { code: string; name: string }[];
  /** Show names instead of two-letter codes (there are few enough EU countries for that). */
  wide?: boolean;
  picked: Set<string>;
  onToggle: (code: string) => void;
  onAll: () => void;
  onNone: () => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-3 text-xs">
        <span className="text-muted">{picked.size} of {areas.length} selected</span>
        <button type="button" className="text-accent hover:underline" onClick={onAll}>
          All
        </button>
        <button type="button" className="text-accent hover:underline" onClick={onNone}>
          None
        </button>
      </div>
      <div className={`grid gap-1 ${wide ? "grid-cols-3" : "grid-cols-9"}`}>
        {[...areas]
          .sort((a, b) => (wide ? a.name.localeCompare(b.name) : a.code.localeCompare(b.code)))
          .map((s) => {
            const on = picked.has(s.code);
            return (
              <button
                key={s.code}
                type="button"
                title={s.name}
                aria-pressed={on}
                onClick={() => onToggle(s.code)}
                className={`truncate rounded-md border py-1 text-[11px] font-medium transition ${wide ? "px-2 text-left" : "font-mono"} ${
                  on ? "border-accent bg-accent text-white" : "border-line text-muted hover:border-accent"
                }`}
              >
                {wide ? s.name : s.code}
              </button>
            );
          })}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

const STATUS_STYLE: Record<CrawlJob["status"], string> = {
  running: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  done: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  failed: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  cancelled: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

function JobCard({ job, onCancel, onResume }: { job: CrawlJob; onCancel: () => void; onResume?: () => void }) {
  const [open, setOpen] = useState(job.status === "running");
  const p = job.params;
  const pct = job.total ? Math.min(100, Math.round((job.processed / job.total) * 100)) : 0;
  const summary =
    p.kind === "screenshots"
      ? "Background screenshots"
      : p.kind === "inspect" && p.recheckErrors
      ? "Re-check unreachable sites"
      : p.kind === "inspect"
      ? "Check pending portfolios"
      : [
          SOURCES.find((s) => s.value === p.source)?.label,
          p.language,
          p.usStates?.length
            ? `${p.usStates.length === US_STATES.length ? "all US states" : p.usStates.map((c) => STATE_BY_CODE.get(c)?.code ?? c).join(" ")}${p.exhaustive ? " · full sweep" : ` × ${p.perState}`}`
            : p.euCountries?.length
            ? `${countriesLabel(p.euCountries)}${p.exhaustive ? " · full sweep" : ` × ${p.perState}`}`
            : p.location,
          p.minStars && `★ ≥ ${p.minStars}`,
          p.minFollowers && `followers ≥ ${p.minFollowers}`,
          p.pushedAfter && `after ${p.pushedAfter}`,
          p.joinedAfter && `joined ≥ ${p.joinedAfter}`,
          p.joinedBefore && `joined ≤ ${p.joinedBefore}`,
          p.extraQuery,
          !p.usStates?.length && !p.euCountries?.length && `max ${p.maxResults}`,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <div className="rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[job.status]}`}>{job.status}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={summary}>
          #{job.id} {summary}
        </span>
        <span className="text-xs text-muted tabular-nums">
          +{job.added} new · {job.inspected} analyzed
        </span>
        {onResume && (
          <button type="button" className="btn h-7 text-xs" onClick={onResume}>
            Resume
          </button>
        )}
        {job.status === "running" && (
          <button type="button" className="btn h-7 text-xs" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="text-xs text-muted hover:text-foreground" onClick={() => setOpen(!open)}>
          {open ? "Hide log" : "Log"}
        </button>
      </div>
      {job.status === "running" && (
        <div className="px-4 pb-3">
          <div className="mb-1 flex justify-between text-xs text-muted">
            <span>{job.phase}</span>
            <span className="tabular-nums">
              {job.processed}/{job.total || "?"}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {job.error && <p className="px-4 pb-3 text-sm text-red-600">{job.error}</p>}
      {open && job.log && (
        <pre className="max-h-64 overflow-auto border-t border-line bg-surface px-4 py-3 font-mono text-[11px] leading-relaxed text-muted">
          {job.log}
        </pre>
      )}
      {job.status === "done" && job.added > 0 && (
        <div className="border-t border-line px-4 py-2 text-sm">
          <Link href="/" className="text-accent hover:underline">
            View in gallery →
          </Link>
        </div>
      )}
    </div>
  );
}
