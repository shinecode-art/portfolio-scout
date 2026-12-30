import { NextResponse } from "next/server";
import { cancelCrawl, getJob } from "@/lib/crawler";

export async function GET(_req: Request, ctx: RouteContext<"/api/crawl/[id]">) {
  const job = getJob(Number((await ctx.params).id));
  return job ? NextResponse.json(job) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

/** Cancels a running job. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/crawl/[id]">) {
  cancelCrawl(Number((await ctx.params).id));
  return NextResponse.json({ ok: true });
}
