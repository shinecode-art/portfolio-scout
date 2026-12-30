import { parseFilters } from "@/lib/filters";
import { listPortfolios } from "@/lib/portfolios";

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const filters = { ...parseFilters(url.searchParams), page: 1 };
  const { items } = listPortfolios(filters, 100_000);
  const format = url.searchParams.get("format") === "json" ? "json" : "csv";
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    return new Response(JSON.stringify(items, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="portfolios-${stamp}.json"`,
      },
    });
  }

  const columns: [string, (p: (typeof items)[number]) => unknown][] = [
    ["url", (p) => p.url],
    ["title", (p) => p.title],
    ["login", (p) => p.dev.login],
    ["name", (p) => p.dev.name],
    ["location", (p) => p.dev.location],
    ["us_state", (p) => p.dev.us_state],
    ["country", (p) => p.dev.country],
    ["followers", (p) => p.dev.followers],
    ["repo", (p) => p.repo_full_name],
    ["stars", (p) => p.repo_stars],
    ["language", (p) => p.repo_language],
    ["frameworks", (p) => p.frameworks],
    ["fonts", (p) => p.fonts],
    ["colors", (p) => p.colors.map((c) => c.hex)],
    ["color_scheme", (p) => p.color_scheme],
    ["status", (p) => p.status],
    ["review", (p) => ({ unseen: "not seen yet", approved: "checked", rejected: "not checked" })[p.review]],
    ["favorite", (p) => (p.favorite ? "yes" : "")],
    ["rating", (p) => p.rating || ""],
    ["tags", (p) => p.tags],
    ["notes", (p) => p.notes],
  ];
  const lines = [columns.map(([h]) => h).join(","), ...items.map((p) => columns.map(([, fn]) => csvCell(fn(p))).join(","))];
  return new Response("﻿" + lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="portfolios-${stamp}.csv"`,
    },
  });
}
