import "server-only";
import * as cheerio from "cheerio";
import "./network";
import type { ColorSwatch } from "./types";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 portfolio-scout";
const FETCH_TIMEOUT_MS = 35_000;
const MAX_HTML = 2_000_000;
const MAX_ASSET = 1_500_000;
const ASSET_CONCURRENCY = 3;

export interface StaticInspection {
  ok: boolean;
  httpStatus: number | null;
  finalUrl: string | null;
  title: string | null;
  description: string | null;
  ogImage: string | null;
  favicon: string | null;
  themeColor: string | null;
  generator: string | null;
  frameworks: string[];
  fonts: string[];
  colors: ColorSwatch[];
  colorScheme: "light" | "dark" | null;
  error: string | null;
  /** The domain no longer resolves. */
  gone: boolean;
}

function dnsGone(e: unknown) {
  const code = (e as { cause?: { code?: string } })?.cause?.code;
  return code === "ENOTFOUND" || code === "EAI_NONAME";
}

export async function fetchText(url: string, max: number, signal?: AbortSignal) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  signal?.addEventListener("abort", () => ctrl.abort());
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,text/css,*/*;q=0.8" },
      redirect: "follow",
      signal: ctrl.signal,
      cache: "no-store",
    });
    const reader = res.body?.getReader();
    let text = "";
    if (reader) {
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        if (text.length > max) {
          await reader.cancel();
          break;
        }
      }
    }
    return { res, text };
  } finally {
    clearTimeout(timer);
  }
}

function abs(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href.trim(), base).toString();
  } catch {
    return null;
  }
}

// ---------- colors ----------

function toHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

export function normalizeColor(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map((c) => c + c).join("");
    else if (h.length === 8) {
      if (h.slice(6) === "00") return null; // fully transparent
      h = h.slice(0, 6);
    } else if (h.length !== 6) return null;
    return "#" + h;
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    if (m[4] !== undefined) {
      const a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      if (a < 0.1) return null;
    }
    return toHex(+m[1], +m[2], +m[3]);
  }
  return null;
}

export function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function topColors(counts: Map<string, number>, limit = 8): ColorSwatch[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([hex, count]) => ({ hex, count }));
}

function collectColors(css: string, counts: Map<string, number>) {
  const re = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]{5,40}\)/g;
  for (const match of css.match(re) ?? []) {
    const hex = normalizeColor(match);
    if (hex) counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
}

// ---------- fonts ----------

const GENERIC_FONTS = new Set([
  "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif",
  "ui-monospace", "ui-rounded", "inherit", "initial", "unset", "revert", "-apple-system",
  "blinkmacsystemfont", "segoe ui", "segoe ui emoji", "segoe ui symbol", "apple color emoji",
  "noto color emoji", "helvetica neue", "helvetica", "arial", "sans", "emoji", "math", "fangsong",
  "android emoji", "sfmono-regular", "sf mono", "menlo", "monaco", "consolas", "courier new", "courier", "liberation mono", "dejavu sans mono", "roboto mono fallback", "times new roman", "times", "georgia fallback", "emojisymbols", "emojione mozilla", "twemoji mozilla", "liberation sans",
  "font awesome 5 free", "font awesome 5 brands", "font awesome 6 free", "font awesome 6 brands",
  "fontawesome", "material icons", "material symbols outlined", "bootstrap-icons", "icomoon", "swiper-icons",
]);

export function cleanFontName(raw: string): string | null {
  const name = raw.trim().replace(/^['"]|['"]$/g, "").trim();
  if (!name || name.length > 40 || name.startsWith("var(") || name.startsWith("--")) return null;
  if (/^__|_fallback|fallback_/i.test(name)) return null; // next/font hashed names
  if (GENERIC_FONTS.has(name.toLowerCase())) return null;
  return name;
}

function collectFonts(css: string, counts: Map<string, number>) {
  for (const m of css.matchAll(/font-family\s*:\s*([^;}{!]+)/gi)) {
    const first = cleanFontName(m[1].split(",")[0]);
    if (first) counts.set(first, (counts.get(first) ?? 0) + 1);
  }
}

function googleFontFamilies(href: string): string[] {
  try {
    const u = new URL(href);
    if (!u.hostname.includes("fonts.googleapis.com")) return [];
    return u.searchParams
      .getAll("family")
      .flatMap((f) => f.split("|"))
      .map((f) => f.split(":")[0].replace(/\+/g, " ").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

// ---------- frameworks ----------

const HTML_SIGNATURES: [string, RegExp][] = [
  ["Next.js", /\/_next\/|__NEXT_DATA__/],
  ["Nuxt", /\/_nuxt\/|__NUXT__/],
  ["Gatsby", /___gatsby|gatsby-/],
  ["Astro", /astro-island|\/_astro\/|data-astro-/],
  ["SvelteKit", /__sveltekit|\/_app\/immutable\//],
  ["Svelte", /class="[^"]*svelte-[a-z0-9]{5,}/],
  ["Vue", /data-v-[0-9a-f]{8}|vue(\.global|\.runtime)?(\.min)?\.js/],
  ["Angular", /ng-version=|_ngcontent-/],
  ["Docusaurus", /docusaurus/i],
  ["Vite", /<script[^>]+type="module"[^>]+src="[^"]*\/assets\/index-[\w-]+\.js"/],
  ["Create React App", /\/static\/js\/main\.[0-9a-f]+\.(chunk\.)?js/],
  ["React", /data-reactroot|react(-dom)?(\.production)?(\.min)?\.js/],
  ["jQuery", /jquery[.-]?(\d|min|\.js)/i],
  ["Bootstrap", /bootstrap(\.min)?\.(css|js)|cdn\.jsdelivr\.net\/npm\/bootstrap/i],
  ["Bulma", /bulma(\.min)?\.css/i],
  ["Materialize", /materialize(\.min)?\.(css|js)/i],
  ["Font Awesome", /font-?awesome|kit\.fontawesome\.com/i],
  ["Three.js", /three(\.module)?(\.min)?\.js|\/three@/i],
  ["GSAP", /gsap(\.min)?\.js|\/gsap@|ScrollTrigger/],
  ["AOS", /aos(\.min)?\.(css|js)|data-aos=/],
  ["Lottie", /lottie(-player|-web)?(\.min)?\.js|<lottie-player/i],
  ["Particles.js", /particles(\.min)?\.js|tsparticles/i],
  ["Typed.js", /typed(\.umd)?(\.min)?\.js/i],
  ["Swiper", /swiper(-bundle)?(\.min)?\.(css|js)/i],
  ["Chakra UI", /chakra-/],
  ["MUI", /Mui[A-Z][a-zA-Z]+-root/],
  ["styled-components", /data-styled|class="[^"]*\bsc-[a-zA-Z]{5,}/],
];

const CSS_SIGNATURES: [string, RegExp][] = [
  ["Tailwind CSS", /--tw-[a-z-]+:|tailwindcss/],
  ["Bootstrap", /Bootstrap\s+v\d|--bs-[a-z-]+:/],
  ["Bulma", /Bulma\s+v\d|\.is-primary\b.*\.is-link\b/s],
  ["AOS", /\[data-aos/],
];

const JS_SIGNATURES: [string, RegExp][] = [
  ["React", /react\.production|__reactFiber|react-dom\.production|createRoot\(/],
  ["Vue", /__vue_app__|__VUE__/],
  ["Svelte", /svelte-[a-z0-9]{5,}|SvelteComponent/],
  ["Three.js", /WebGLRenderer|THREE\.REVISION/],
  ["GSAP", /\bgsap\b|ScrollTrigger/],
  ["Framer Motion", /framer-motion|motion\.div|useAnimationControls/],
  ["Lenis", /\blenis\b/i],
  ["Locomotive Scroll", /locomotive-scroll/i],
];

const GENERATOR_FRAMEWORKS: [string, RegExp][] = [
  ["Hugo", /hugo/i],
  ["Jekyll", /jekyll/i],
  ["Hexo", /hexo/i],
  ["Gatsby", /gatsby/i],
  ["Astro", /astro/i],
  ["Eleventy", /eleventy|11ty/i],
  ["WordPress", /wordpress/i],
  ["Docusaurus", /docusaurus/i],
  ["VuePress", /vuepress/i],
  ["VitePress", /vitepress/i],
  ["Wix", /wix/i],
  ["Framer", /framer/i],
  ["Webflow", /webflow/i],
];

function detect(sigs: [string, RegExp][], text: string, out: Set<string>) {
  for (const [name, re] of sigs) if (re.test(text)) out.add(name);
}

// ---------- main ----------

export async function inspectStatic(url: string, signal?: AbortSignal): Promise<StaticInspection> {
  const result: StaticInspection = {
    ok: false,
    httpStatus: null,
    finalUrl: null,
    title: null,
    description: null,
    ogImage: null,
    favicon: null,
    themeColor: null,
    generator: null,
    frameworks: [],
    fonts: [],
    colors: [],
    colorScheme: null,
    error: null,
    gone: false,
  };

  let html: string;
  try {
    const { res, text } = await fetchText(url, MAX_HTML, signal).catch(async (e) => {
      // A domain that doesn't resolve is gone; anything else may be a hiccup, so try once more.
      if (dnsGone(e) || signal?.aborted) throw e;
      await new Promise((r) => setTimeout(r, 2000));
      return fetchText(url, MAX_HTML, signal);
    });
    result.httpStatus = res.status;
    result.finalUrl = res.url || url;
    if (!res.ok) {
      result.error = `HTTP ${res.status}`;
      return result;
    }
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.includes("html")) {
      result.error = `Not an HTML page (${type.split(";")[0]})`;
      return result;
    }
    html = text;
  } catch (e) {
    result.gone = dnsGone(e);
    result.error = result.gone
      ? "Domain not found"
      : e instanceof Error
        ? e.name === "AbortError"
          ? "Timed out"
          : e.message
        : String(e);
    return result;
  }

  result.ok = true;
  const base = result.finalUrl ?? url;
  const $ = cheerio.load(html);
  const meta = (sel: string) => $(sel).first().attr("content")?.trim() || null;

  result.title = $("title").first().text().trim().slice(0, 200) || meta('meta[property="og:title"]');
  result.description = (meta('meta[name="description"]') ?? meta('meta[property="og:description"]'))?.slice(0, 500) ?? null;
  result.ogImage = abs(meta('meta[property="og:image"]') ?? meta('meta[name="twitter:image"]'), base);
  result.favicon =
    abs($('link[rel~="icon"]').first().attr("href") ?? $('link[rel="apple-touch-icon"]').first().attr("href"), base) ??
    abs("/favicon.ico", base);
  result.themeColor = normalizeColor(meta('meta[name="theme-color"]') ?? "") ?? null;
  result.generator = meta('meta[name="generator"]');

  const frameworks = new Set<string>();
  detect(HTML_SIGNATURES, html, frameworks);
  if (result.generator) detect(GENERATOR_FRAMEWORKS, result.generator, frameworks);

  // Fonts & colors from inline CSS, linked stylesheets and a couple of main scripts.
  const fontCounts = new Map<string, number>();
  const colorCounts = new Map<string, number>();
  const declaredFonts: string[] = [];

  const inlineCss = $("style").map((_, el) => $(el).text()).get().join("\n");
  const inlineStyleAttrs = $("[style]").map((_, el) => $(el).attr("style")).get().join(";");
  collectFonts(inlineCss + inlineStyleAttrs, fontCounts);
  collectColors(inlineCss + inlineStyleAttrs, colorCounts);
  detect(CSS_SIGNATURES, inlineCss, frameworks);

  const sheetHrefs = $('link[rel="stylesheet"], link[as="style"]')
    .map((_, el) => abs($(el).attr("href"), base))
    .get()
    .filter((h): h is string => Boolean(h));
  for (const href of sheetHrefs) declaredFonts.push(...googleFontFamilies(href));

  const ownSheets = sheetHrefs.filter((h) => !h.includes("fonts.googleapis.com")).slice(0, 4);
  const scripts = $("script[src]")
    .map((_, el) => abs($(el).attr("src"), base))
    .get()
    .filter((h): h is string => Boolean(h) && !/googletagmanager|google-analytics|gtag|analytics/i.test(h))
    .slice(0, 3);

  // At most a few asset requests per site at once, so a crawl doesn't flood the connection.
  const tasks = [
    ...ownSheets.map((href) => async () => ({ kind: "css" as const, text: (await fetchText(href, MAX_ASSET, signal)).text })),
    ...scripts.map((href) => async () => ({ kind: "js" as const, text: (await fetchText(href, MAX_ASSET, signal)).text })),
  ];
  const assets: PromiseSettledResult<{ kind: "css" | "js"; text: string }>[] = [];
  for (let i = 0; i < tasks.length; i += ASSET_CONCURRENCY) {
    assets.push(...(await Promise.allSettled(tasks.slice(i, i + ASSET_CONCURRENCY).map((t) => t()))));
  }
  for (const a of assets) {
    if (a.status !== "fulfilled") continue;
    if (a.value.kind === "css") {
      collectFonts(a.value.text, fontCounts);
      collectColors(a.value.text, colorCounts);
      detect(CSS_SIGNATURES, a.value.text, frameworks);
      for (const m of a.value.text.matchAll(/@import\s+url\(["']?([^"')]+)/g)) declaredFonts.push(...googleFontFamilies(m[1]));
    } else {
      detect(JS_SIGNATURES, a.value.text, frameworks);
    }
  }
  for (const s of scripts) detect(HTML_SIGNATURES, s, frameworks);

  if (["Next.js", "Gatsby", "Create React App"].some((f) => frameworks.has(f))) frameworks.add("React");
  if (frameworks.has("Nuxt")) frameworks.add("Vue");
  if (frameworks.has("SvelteKit")) frameworks.add("Svelte");

  const rankedFonts = [...fontCounts.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
  result.fonts = dedupe([...declaredFonts, ...rankedFonts]).slice(0, 6);
  result.colors = topColors(colorCounts);
  result.frameworks = [...frameworks].sort();

  const scheme = meta('meta[name="color-scheme"]');
  if (scheme === "dark") result.colorScheme = "dark";
  else if (scheme === "light") result.colorScheme = "light";

  return result;
}

function dedupe(items: string[]) {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = i.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
