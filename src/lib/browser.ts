import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext } from "playwright-core";
import { SHOTS_DIR } from "./db";
import { cleanFontName, normalizeColor } from "./inspect";
import type { ColorSwatch } from "./types";

const IDLE_CLOSE_MS = 60_000;

const g = globalThis as unknown as {
  scoutBrowser?: Promise<Browser | null>;
  scoutBrowserIdle?: ReturnType<typeof setTimeout>;
  scoutBrowserError?: string;
};

async function launch(): Promise<Browser | null> {
  const { chromium } = await import("playwright-core");
  const executablePath = process.env.BROWSER_EXECUTABLE_PATH?.trim();
  const channels = executablePath ? [undefined] : (process.env.BROWSER_CHANNEL?.trim() || "msedge,chrome").split(",");
  for (const channel of channels) {
    try {
      return await chromium.launch({ headless: true, channel: channel?.trim(), executablePath: executablePath || undefined });
    } catch (e) {
      g.scoutBrowserError = e instanceof Error ? e.message.split("\n")[0] : String(e);
    }
  }
  return null;
}

async function getBrowser(): Promise<Browser | null> {
  if (g.scoutBrowserIdle) clearTimeout(g.scoutBrowserIdle);
  g.scoutBrowser ??= launch();
  const browser = await g.scoutBrowser;
  if (!browser || !browser.isConnected()) {
    g.scoutBrowser = undefined;
    return browser ? getBrowser() : null;
  }
  return browser;
}

function scheduleClose() {
  if (g.scoutBrowserIdle) clearTimeout(g.scoutBrowserIdle);
  g.scoutBrowserIdle = setTimeout(async () => {
    const b = await g.scoutBrowser;
    g.scoutBrowser = undefined;
    await b?.close().catch(() => {});
  }, IDLE_CLOSE_MS);
}

export function browserError() {
  return g.scoutBrowserError ?? null;
}

export interface RenderedInspection {
  screenshot: string | null;
  fonts: string[];
  colors: ColorSwatch[];
  colorScheme: "light" | "dark" | null;
  title: string | null;
  error: string | null;
}

interface PageSample {
  title: string;
  fonts: [string, number][];
  colors: [string, number][];
}

function distance(a: string, b: string) {
  const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return Math.hypot(ch(a, 1) - ch(b, 1), ch(a, 3) - ch(b, 3), ch(a, 5) - ch(b, 5));
}

/** Decodes the screenshot in a blank page and returns its dominant colors and mean luminance. */
async function analyzeScreenshot(context: BrowserContext, jpeg: Buffer) {
  const page = await context.newPage();
  try {
    return await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const w = 180;
      const h = Math.round((img.height / img.width) * w);
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const cx = cv.getContext("2d", { willReadFrequently: true })!;
      cx.drawImage(img, 0, 0, w, h);
      const data = cx.getImageData(0, 0, w, h).data;
      const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      // Quantize to 4 bits per channel and average the real colors in each bucket.
      const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
      let lum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        lum += 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const k = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
        k.n++;
        k.r += r;
        k.g += g;
        k.b += b;
        buckets.set(key, k);
      }
      const total = data.length / 4;
      const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
      const merged: { hex: string; rgb: number[]; share: number }[] = [];
      for (const k of [...buckets.values()].sort((a, b) => b.n - a.n)) {
        const rgb = [k.r / k.n, k.g / k.n, k.b / k.n];
        const near = merged.find((m) => Math.hypot(m.rgb[0] - rgb[0], m.rgb[1] - rgb[1], m.rgb[2] - rgb[2]) < 40);
        if (near) near.share += k.n / total;
        else if (k.n / total >= 0.004) merged.push({ hex: "#" + rgb.map(hex).join(""), rgb, share: k.n / total });
      }
      merged.sort((a, b) => b.share - a.share);
      return {
        luminance: lum / total,
        colors: merged.slice(0, 8).map((m) => ({ hex: m.hex, share: Math.round(m.share * 1000) / 10 })),
      };
    }, `data:image/jpeg;base64,${jpeg.toString("base64")}`);
  } finally {
    await page.close().catch(() => {});
  }
}

export async function renderPortfolio(id: number, url: string): Promise<RenderedInspection> {
  const out: RenderedInspection = { screenshot: null, fonts: [], colors: [], colorScheme: null, title: null, error: null };
  const browser = await getBrowser();
  if (!browser) {
    out.error = `No browser available for screenshots: ${browserError() ?? "unknown error"}`;
    return out;
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 portfolio-scout",
  });
  try {
    const page = await context.newPage();
    // Don't let pages pop dialogs or download things.
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    await page.goto(url, { waitUntil: "load", timeout: 25_000 }).catch(async (e) => {
      // A page that never fires "load" (endless trackers, etc.) may still be screenshot-able.
      if (!/Timeout/i.test(String(e))) throw e;
    });
    await page.waitForTimeout(2000); // let intro animations settle

    const file = `${id}.jpg`;
    const shot = await page.screenshot({ type: "jpeg", quality: 72, timeout: 15_000 });
    fs.writeFileSync(path.join(SHOTS_DIR, file), shot);
    out.screenshot = file;

    const sample = (await page.evaluate(() => {
      // Computed colors can be oklch(), lab() etc.; let a canvas convert them to sRGB.
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const cx = cv.getContext("2d", { willReadFrequently: true })!;
      const cache = new Map<string, string | null>();
      const toRgb = (c: string) => {
        if (!cache.has(c)) {
          cx.clearRect(0, 0, 1, 1);
          cx.fillStyle = "#000";
          cx.fillStyle = c;
          cx.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
          cache.set(c, a < 128 ? null : `rgb(${r}, ${g}, ${b})`);
        }
        return cache.get(c)!;
      };
      const fonts = new Map<string, number>();
      const colors = new Map<string, number>();
      const add = (m: Map<string, number>, k: string | null, w: number) => k && m.set(k, (m.get(k) ?? 0) + w);
      const vw = window.innerWidth;
      const vh = window.innerHeight * 2;
      const els = Array.from(document.body?.querySelectorAll("*") ?? []).slice(0, 4000);
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") continue;
        const ownText = Array.from(el.childNodes)
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent ?? "")
          .join("")
          .trim().length;
        if (ownText > 0) {
          add(colors, toRgb(cs.color), ownText);
          add(fonts, cs.fontFamily, ownText);
        }
        // Small filled elements (buttons, badges) carry the accent colors.
        if (r.width * r.height < 60_000) add(colors, toRgb(cs.backgroundColor), 20);
      }
      return { title: document.title, fonts: [...fonts.entries()], colors: [...colors.entries()] };
    })) as PageSample;

    out.title = sample.title || null;

    const fontWeights = new Map<string, number>();
    for (const [stack, w] of sample.fonts) {
      const first = stack.split(",").map(cleanFontName).find(Boolean);
      if (first) fontWeights.set(first, (fontWeights.get(first) ?? 0) + w);
    }
    out.fonts = [...fontWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([f]) => f);

    // Palette = what the screenshot actually looks like, plus text/accent colors from the DOM.
    const pixels = await analyzeScreenshot(context, shot);
    const accents = sample.colors
      .map(([raw, w]) => [normalizeColor(raw), w] as const)
      .filter((c): c is readonly [string, number] => Boolean(c[0]))
      .sort((a, b) => b[1] - a[1]);
    const palette: ColorSwatch[] = pixels.colors.slice(0, 5).map((c) => ({ hex: c.hex, count: c.share }));
    for (const [hex] of accents) {
      if (palette.length >= 8) break;
      if (palette.every((p) => distance(p.hex, hex) > 48)) palette.push({ hex, count: 0 });
    }
    out.colors = palette;
    out.colorScheme = pixels.luminance < 0.3 ? "dark" : "light";
  } catch (e) {
    out.error = e instanceof Error ? e.message.split("\n")[0] : String(e);
  } finally {
    await context.close().catch(() => {});
    scheduleClose();
  }
  return out;
}

export function deleteScreenshot(file: string | null) {
  if (!file) return;
  fs.rm(path.join(SHOTS_DIR, path.basename(file)), { force: true }, () => {});
}
