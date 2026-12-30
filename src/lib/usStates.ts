export interface UsState {
  code: string;
  name: string;
  /** Position in the square tile map: [column, row]. */
  tile: [number, number];
}

export const US_STATES: UsState[] = [
  { code: "AK", name: "Alaska", tile: [0, 0] },
  { code: "ME", name: "Maine", tile: [11, 0] },
  { code: "VT", name: "Vermont", tile: [10, 1] },
  { code: "NH", name: "New Hampshire", tile: [11, 1] },
  { code: "WA", name: "Washington", tile: [1, 2] },
  { code: "ID", name: "Idaho", tile: [2, 2] },
  { code: "MT", name: "Montana", tile: [3, 2] },
  { code: "ND", name: "North Dakota", tile: [4, 2] },
  { code: "MN", name: "Minnesota", tile: [5, 2] },
  { code: "IL", name: "Illinois", tile: [6, 2] },
  { code: "WI", name: "Wisconsin", tile: [7, 2] },
  { code: "MI", name: "Michigan", tile: [8, 2] },
  { code: "NY", name: "New York", tile: [9, 2] },
  { code: "RI", name: "Rhode Island", tile: [10, 2] },
  { code: "MA", name: "Massachusetts", tile: [11, 2] },
  { code: "OR", name: "Oregon", tile: [1, 3] },
  { code: "NV", name: "Nevada", tile: [2, 3] },
  { code: "WY", name: "Wyoming", tile: [3, 3] },
  { code: "SD", name: "South Dakota", tile: [4, 3] },
  { code: "IA", name: "Iowa", tile: [5, 3] },
  { code: "IN", name: "Indiana", tile: [6, 3] },
  { code: "OH", name: "Ohio", tile: [7, 3] },
  { code: "PA", name: "Pennsylvania", tile: [8, 3] },
  { code: "NJ", name: "New Jersey", tile: [9, 3] },
  { code: "CT", name: "Connecticut", tile: [10, 3] },
  { code: "CA", name: "California", tile: [1, 4] },
  { code: "UT", name: "Utah", tile: [2, 4] },
  { code: "CO", name: "Colorado", tile: [3, 4] },
  { code: "NE", name: "Nebraska", tile: [4, 4] },
  { code: "MO", name: "Missouri", tile: [5, 4] },
  { code: "KY", name: "Kentucky", tile: [6, 4] },
  { code: "WV", name: "West Virginia", tile: [7, 4] },
  { code: "VA", name: "Virginia", tile: [8, 4] },
  { code: "MD", name: "Maryland", tile: [9, 4] },
  { code: "DE", name: "Delaware", tile: [10, 4] },
  { code: "AZ", name: "Arizona", tile: [2, 5] },
  { code: "NM", name: "New Mexico", tile: [3, 5] },
  { code: "KS", name: "Kansas", tile: [4, 5] },
  { code: "AR", name: "Arkansas", tile: [5, 5] },
  { code: "TN", name: "Tennessee", tile: [6, 5] },
  { code: "NC", name: "North Carolina", tile: [7, 5] },
  { code: "SC", name: "South Carolina", tile: [8, 5] },
  { code: "DC", name: "District of Columbia", tile: [9, 5] },
  { code: "OK", name: "Oklahoma", tile: [4, 6] },
  { code: "LA", name: "Louisiana", tile: [5, 6] },
  { code: "MS", name: "Mississippi", tile: [6, 6] },
  { code: "AL", name: "Alabama", tile: [7, 6] },
  { code: "GA", name: "Georgia", tile: [8, 6] },
  { code: "HI", name: "Hawaii", tile: [0, 7] },
  { code: "TX", name: "Texas", tile: [4, 7] },
  { code: "FL", name: "Florida", tile: [9, 7] },
];

export const STATE_BY_CODE = new Map(US_STATES.map((s) => [s.code, s]));

/** Codes that are also common words/abbreviations; trusted only after a comma ("Indianapolis, IN"). */
const AMBIGUOUS_CODES = new Set(["IN", "OR", "ME", "OK", "HI", "DE", "LA", "AL", "CO", "MS", "PA", "MD", "GA", "ID", "MT"]);

/** GitHub location searches for a state: its name, plus its code when that code isn't ambiguous. */
export function stateSearchTerms(code: string): string[] {
  if (code === "DC") return ["Washington DC", "Washington, D.C."];
  const s = STATE_BY_CODE.get(code);
  if (!s) return [];
  return AMBIGUOUS_CODES.has(code) ? [s.name] : [s.name, code];
}

const CITY_SOURCES = (
  [
    ["san francisco|bay area|silicon valley|los angeles|san diego|san jose|oakland|palo alto|mountain view|sunnyvale|berkeley|santa monica|santa clara|cupertino|menlo park|redwood city|irvine|sacramento|pasadena|\\bsf\\b", "CA"],
    ["seattle|redmond|bellevue|tacoma|spokane", "WA"],
    ["portland", "OR"],
    ["new york|nyc|brooklyn|manhattan|queens", "NY"],
    ["boston|cambridge|somerville", "MA"],
    ["chicago", "IL"],
    ["austin|dallas|houston|san antonio|fort worth|plano", "TX"],
    ["denver|boulder", "CO"],
    ["atlanta", "GA"],
    ["miami|tampa|orlando|jacksonville", "FL"],
    ["phoenix|scottsdale|tempe", "AZ"],
    ["salt lake city|provo", "UT"],
    ["las vegas", "NV"],
    ["minneapolis|saint paul|st\\.? paul", "MN"],
    ["detroit|ann arbor", "MI"],
    ["pittsburgh|philadelphia", "PA"],
    ["baltimore", "MD"],
    ["raleigh|durham|charlotte", "NC"],
    ["nashville|memphis", "TN"],
    ["columbus|cleveland|cincinnati", "OH"],
    ["st\\.? louis|saint louis|kansas city", "MO"],
    ["indianapolis", "IN"],
    ["milwaukee", "WI"],
    ["new orleans", "LA"],
    ["honolulu", "HI"],
    ["anchorage", "AK"],
    ["albuquerque", "NM"],
    ["boise", "ID"],
    ["omaha", "NE"],
    ["richmond|arlington|alexandria", "VA"],
    ["providence", "RI"],
    ["hartford|new haven", "CT"],
    ["princeton|jersey city|hoboken|newark", "NJ"],
  ] as const
);

const CITIES: [RegExp, string][] = CITY_SOURCES.map(([re, code]) => [new RegExp(`\\b(${re})\\b`, "i"), code]);

/** Plain city names for a state ("San Francisco", "Bay Area"…), used as extra location searches. */
export function citySearchTerms(code: string): string[] {
  return CITY_SOURCES.filter(([, c]) => c === code)
    .flatMap(([re]) => re.split("|"))
    .filter((t) => /^[a-z ]+$/.test(t))
    .map((t) => t.replace(/\b\w/g, (ch) => ch.toUpperCase()));
}

// Locations that are clearly outside the US (checked before any state match).
const NON_US =
  /\b(canada|ontario|quebec|alberta|british columbia|toronto|vancouver|montreal|ottawa|calgary|india|bangalore|bengaluru|united kingdom|uk|england|scotland|wales|germany|deutschland|france|brazil|brasil|australia|mexico city|méxico|nigeria|pakistan|china|japan|tbilisi|philippines|indonesia|netherlands|spain|italy|poland|russia|ukraine|israel|singapore|kenya|egypt|turkey|argentina|colombia|chile|sweden|norway|ireland|portugal)\b/i;
const NON_US_MEXICO = /(?<!new )\bmexico\b/i;
const US_HINT = /\b(usa|u\.s\.a?\.?|united states|america)\b/i;

const STATE_NAMES = [...US_STATES]
  .filter((s) => s.code !== "DC")
  .sort((a, b) => b.name.length - a.name.length) // "West Virginia" before "Virginia"
  .map((s) => ({ code: s.code, re: new RegExp(`\\b${s.name}\\b`, "i") }));

/**
 * Best-effort US state from a free-text GitHub location ("Austin, TX", "Boston, Massachusetts",
 * "San Francisco Bay Area"). Returns a two-letter code, or null if not confidently in the US.
 */
export function parseUsState(location: string | null | undefined): string | null {
  if (!location) return null;
  const loc = location.trim();
  if (!loc) return null;
  const usHint = US_HINT.test(loc);
  if (!usHint && (NON_US.test(loc) || NON_US_MEXICO.test(loc))) return null;

  if (/\b(washington,?\s*d\.?\s?c\.?|district of columbia)(\b|$)/i.test(loc)) return "DC";

  // 1. A code right after a comma: "Austin, TX", "Indianapolis, IN", "Austin, Tx".
  for (const m of loc.matchAll(/,\s*([A-Za-z]{2})\b(?![a-z])/g)) {
    const code = m[1].toUpperCase();
    if (STATE_BY_CODE.has(code)) return code;
  }

  // 2. A full state name. "Georgia" alone is usually the country, so it needs a US hint.
  for (const { code, re } of STATE_NAMES) {
    if (!re.test(loc)) continue;
    if (code === "GA" && !usHint && !/\batlanta\b/i.test(loc)) continue;
    return code;
  }

  // 3. A standalone uppercase code that isn't also an ordinary word: "TX", "NYC area, NY".
  for (const m of loc.matchAll(/(?:^|[\s(/-])([A-Z]{2})(?=$|[\s.)/-])/g)) {
    if (m[1] === "LA") return "CA"; // standalone "LA" means Los Angeles far more often than Louisiana
    if (STATE_BY_CODE.has(m[1]) && !AMBIGUOUS_CODES.has(m[1])) return m[1];
  }

  // 4. Well-known cities.
  for (const [re, code] of CITIES) if (re.test(loc)) return code;
  return null;
}
