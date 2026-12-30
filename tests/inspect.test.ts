import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { cleanFontName, inspectStatic, luminance, normalizeColor } from "../src/lib/inspect";

test("colors become six-digit hex", () => {
  assert.equal(normalizeColor("#FFF"), "#ffffff");
  assert.equal(normalizeColor(" #0F172A "), "#0f172a");
  assert.equal(normalizeColor("#0f172acc"), "#0f172a");
  assert.equal(normalizeColor("rgb(56, 189, 248)"), "#38bdf8");
  assert.equal(normalizeColor("rgb(56 189 248 / 50%)"), "#38bdf8");
});

test("see-through and invalid colors are ignored", () => {
  for (const c of ["#ffffff00", "rgba(0, 0, 0, 0.05)", "rgb(0 0 0 / 5%)", "#12345", "tomato", ""]) assert.equal(normalizeColor(c), null, c);
});

test("luminance goes from black to white", () => {
  assert.equal(luminance("#000000"), 0);
  assert.ok(Math.abs(luminance("#ffffff") - 1) < 1e-9);
});

test("only fonts someone chose are kept", () => {
  assert.equal(cleanFontName("'Space Grotesk'"), "Space Grotesk");
  for (const f of ["sans-serif", "Arial", "var(--font)", "__Inter_abc123", ""]) assert.equal(cleanFontName(f), null, f);
});

// A small website on this computer, so no test needs the internet.
const PAGE = `<!doctype html><html><head>
  <title> Mira Sample </title>
  <meta name="description" content="A made-up developer">
  <meta property="og:image" content="/card.png">
  <meta name="theme-color" content="#38BDF8">
  <meta name="color-scheme" content="dark">
  <link rel="icon" href="icon.svg">
  <link rel="stylesheet" href="/site.css">
  <style>body { color: #fff; background: #0f172a }</style>
</head><body><script src="/_next/static/main.js"></script></body></html>`;
const FILES: Record<string, [string, string]> = {
  "/": ["text/html", PAGE],
  "/site.css": ["text/css", "h1 { font-family: 'Space Grotesk', sans-serif; color: #0f172a; --tw-ring-color: #38bdf8 }"],
  "/_next/static/main.js": ["text/javascript", "gsap.to('h1', {})"],
  "/cv.pdf": ["application/pdf", "%PDF"],
};
const server = http.createServer((req, res) => {
  const file = FILES[req.url ?? ""];
  res.writeHead(file ? 200 : 404, { "content-type": file?.[0] ?? "text/html" });
  res.end(file?.[1] ?? "missing");
});
let base = "";
before(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

test("a page's details, colors, fonts and tools are read", async () => {
  const r = await inspectStatic(`${base}/`);
  assert.equal(r.ok, true);
  assert.equal(r.title, "Mira Sample");
  assert.equal(r.description, "A made-up developer");
  assert.equal(r.ogImage, `${base}/card.png`);
  assert.equal(r.favicon, `${base}/icon.svg`);
  assert.equal(r.themeColor, "#38bdf8");
  assert.equal(r.colorScheme, "dark");
  assert.deepEqual(r.fonts, ["Space Grotesk"]);
  assert.deepEqual(r.colors[0], { hex: "#0f172a", count: 2 });
  assert.deepEqual(r.frameworks, ["GSAP", "Next.js", "React", "Tailwind CSS"]);
});

test("a missing page and a PDF are reported, not read", async () => {
  const missing = await inspectStatic(`${base}/nothing`);
  assert.deepEqual([missing.ok, missing.httpStatus, missing.error], [false, 404, "HTTP 404"]);
  const pdf = await inspectStatic(`${base}/cv.pdf`);
  assert.deepEqual([pdf.ok, pdf.error], [false, "Not an HTML page (application/pdf)"]);
});