import { connection, NextResponse } from "next/server";
import { listJobs, startCrawl } from "@/lib/crawler";
import { getStats } from "@/lib/portfolios";
import type { CrawlParams } from "@/lib/types";
import { COUNTRY_BY_CODE } from "@/lib/euCountries";
import { STATE_BY_CODE } from "@/lib/usStates";

export async function GET() {
  await connection();
  return NextResponse.json({ jobs: listJobs(), stats: getStats() });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Partial<CrawlParams> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  // A crawl and a screenshot job may run side by side, but only one of each.
  const lane = (k: CrawlParams["kind"] | undefined) => (k === "screenshots" ? "screenshots" : "crawl");
  const runningJobs = listJobs(50).filter((j) => j.status === "running");
  if (runningJobs.some((j) => lane(j.params.kind) === lane(body.kind))) {
    return NextResponse.json(
      { error: body.kind === "screenshots" ? "Screenshots are already being taken." : "A crawl is already running. Wait for it or cancel it first." },
      { status: 409 },
    );
  }

  const num = (v: unknown, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min ? Math.min(Math.floor(n), max) : undefined;
  };
  const str = (v: unknown, max = 100) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

  const params: CrawlParams = {
    kind: body.kind === "inspect" || body.kind === "screenshots" ? body.kind : "discover",
    source: body.source === "pages" || body.source === "profile" ? body.source : "topic",
    sort: body.sort === "updated" || body.sort === "best" ? body.sort : "stars",
    language: str(body.language, 40),
    minStars: num(body.minStars, 1, 1_000_000),
    pushedAfter: /^\d{4}-\d{2}-\d{2}$/.test(String(body.pushedAfter ?? "")) ? body.pushedAfter : undefined,
    joinedAfter: /^\d{4}-\d{2}-\d{2}$/.test(String(body.joinedAfter ?? "")) ? body.joinedAfter : undefined,
    joinedBefore: /^\d{4}-\d{2}-\d{2}$/.test(String(body.joinedBefore ?? "")) ? body.joinedBefore : undefined,
    location: str(body.location, 200),
    minFollowers: num(body.minFollowers, 1, 1_000_000),
    extraQuery: str(body.extraQuery, 200),
    maxResults: num(body.maxResults, 1, 1000) ?? 50,
    usStates: undefined,
    euCountries: undefined,
    perState: undefined,
    skipTemplates: body.skipTemplates !== false,
    recheckErrors: body.kind === "inspect" && body.recheckErrors === true,
    inspect: body.inspect !== false,
    screenshots: Boolean(body.screenshots),
  };

  // Region mode: one search pass per US state or EU country, each with its own quota (or a full sweep).
  const codes = (list: unknown, known: Map<string, unknown>) =>
    Array.isArray(list) ? [...new Set(list.map((c) => String(c).toUpperCase()))].filter((c) => known.has(c)) : [];
  const usStates = codes(body.usStates, STATE_BY_CODE);
  const euCountries = usStates.length ? [] : codes(body.euCountries, COUNTRY_BY_CODE);
  const areas = usStates.length || euCountries.length;
  if (params.source === "profile" && areas) {
    if (usStates.length) params.usStates = usStates;
    else params.euCountries = euCountries;
    params.location = undefined;
    if (body.exhaustive) {
      params.exhaustive = true;
      params.skipEmpty = body.skipEmpty !== false;
      params.maxResults = Number.MAX_SAFE_INTEGER;
    } else {
      params.perState = num(body.perState, 1, 200) ?? 10;
      params.maxResults = areas * params.perState;
    }
  }

  const id = startCrawl(params);
  // The full sweep leaves screenshots to a parallel background job.
  if (params.exhaustive && params.screenshots && !runningJobs.some((j) => j.params.kind === "screenshots")) {
    startCrawl({ ...params, kind: "screenshots", usStates: undefined, euCountries: undefined, exhaustive: undefined });
  }
  return NextResponse.json({ id }, { status: 202 });
}
