import fs from "node:fs/promises";
import path from "node:path";
import { SHOTS_DIR } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/shots/[file]">) {
  const file = path.basename((await ctx.params).file);
  if (!/^\d+\.jpg$/.test(file)) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(path.join(SHOTS_DIR, file));
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-cache" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
