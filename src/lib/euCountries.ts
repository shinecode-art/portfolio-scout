import { parseUsState } from "./usStates";

export interface EuCountry {
  /** ISO 3166-1 alpha-2 code. */
  code: string;
  name: string;
  /** Other spellings people write in their GitHub location (native names, short forms). */
  names: string[];
  /** Major tech cities, searched during crawls and used to recognize a bare city as the location. */
  cities: string[];
  /** Alternate city spellings; matched but not searched. */
  cityAliases?: string[];
  /** Position in the square tile map: [column, row]. */
  tile: [number, number];
}

export const EU_COUNTRIES: EuCountry[] = [
  { code: "SE", name: "Sweden", names: ["Sverige"], cities: ["Stockholm", "Gothenburg", "Malmö", "Uppsala"], cityAliases: ["Göteborg", "Goteborg", "Malmo"], tile: [3, 0] },
  { code: "FI", name: "Finland", names: ["Suomi"], cities: ["Helsinki", "Espoo", "Tampere", "Oulu", "Turku"], tile: [4, 0] },
  { code: "IE", name: "Ireland", names: ["Éire", "Eire"], cities: ["Dublin", "Cork", "Galway", "Limerick"], tile: [0, 1] },
  { code: "DK", name: "Denmark", names: ["Danmark"], cities: ["Copenhagen", "Aarhus", "Odense"], cityAliases: ["København", "Kobenhavn"], tile: [2, 1] },
  { code: "EE", name: "Estonia", names: ["Eesti"], cities: ["Tallinn", "Tartu"], tile: [5, 1] },
  { code: "NL", name: "Netherlands", names: ["Nederland", "Holland"], cities: ["Amsterdam", "Rotterdam", "The Hague", "Utrecht", "Eindhoven", "Delft", "Groningen"], cityAliases: ["Den Haag"], tile: [1, 2] },
  { code: "DE", name: "Germany", names: ["Deutschland"], cities: ["Berlin", "Munich", "Hamburg", "Frankfurt", "Cologne", "Stuttgart", "Düsseldorf", "Leipzig", "Karlsruhe", "Dresden"], cityAliases: ["München", "Muenchen", "Köln", "Koeln", "Dusseldorf", "Nuremberg", "Nürnberg"], tile: [2, 2] },
  { code: "PL", name: "Poland", names: ["Polska"], cities: ["Warsaw", "Kraków", "Wrocław", "Poznań", "Gdańsk", "Łódź"], cityAliases: ["Warszawa", "Krakow", "Cracow", "Wroclaw", "Poznan", "Gdansk", "Lodz"], tile: [3, 2] },
  { code: "LV", name: "Latvia", names: ["Latvija"], cities: ["Riga"], tile: [5, 2] },
  { code: "BE", name: "Belgium", names: ["Belgique", "België", "Belgie"], cities: ["Brussels", "Antwerp", "Ghent", "Leuven", "Liège"], cityAliases: ["Bruxelles", "Brussel", "Antwerpen", "Gent", "Liege"], tile: [1, 3] },
  { code: "LU", name: "Luxembourg", names: ["Lëtzebuerg", "Luxemburg"], cities: [], tile: [2, 3] },
  { code: "CZ", name: "Czechia", names: ["Czech Republic", "Česko", "Česká republika", "Cesko"], cities: ["Prague", "Brno", "Ostrava"], cityAliases: ["Praha"], tile: [3, 3] },
  { code: "SK", name: "Slovakia", names: ["Slovensko"], cities: ["Bratislava", "Košice"], cityAliases: ["Kosice"], tile: [4, 3] },
  { code: "LT", name: "Lithuania", names: ["Lietuva"], cities: ["Vilnius", "Kaunas"], tile: [5, 3] },
  { code: "FR", name: "France", names: [], cities: ["Paris", "Lyon", "Marseille", "Toulouse", "Bordeaux", "Lille", "Nantes", "Grenoble", "Montpellier", "Strasbourg", "Rennes"], tile: [0, 4] },
  { code: "AT", name: "Austria", names: ["Österreich", "Osterreich"], cities: ["Vienna", "Graz", "Linz", "Salzburg", "Innsbruck"], cityAliases: ["Wien"], tile: [2, 4] },
  { code: "HU", name: "Hungary", names: ["Magyarország", "Magyarorszag"], cities: ["Budapest", "Debrecen", "Szeged"], tile: [3, 4] },
  { code: "RO", name: "Romania", names: ["România"], cities: ["Bucharest", "Cluj-Napoca", "Iași", "Timișoara", "Brașov"], cityAliases: ["București", "Bucuresti", "Cluj", "Iasi", "Timisoara", "Brasov"], tile: [4, 4] },
  { code: "PT", name: "Portugal", names: [], cities: ["Lisbon", "Porto", "Braga", "Coimbra"], cityAliases: ["Lisboa"], tile: [0, 5] },
  { code: "ES", name: "Spain", names: ["España", "Espana"], cities: ["Madrid", "Barcelona", "Valencia", "Seville", "Málaga", "Bilbao", "Zaragoza"], cityAliases: ["Sevilla", "Malaga"], tile: [1, 5] },
  { code: "IT", name: "Italy", names: ["Italia"], cities: ["Milan", "Rome", "Turin", "Bologna", "Naples", "Florence"], cityAliases: ["Milano", "Roma", "Torino", "Napoli", "Firenze"], tile: [2, 5] },
  { code: "SI", name: "Slovenia", names: ["Slovenija"], cities: ["Ljubljana", "Maribor"], tile: [3, 5] },
  { code: "HR", name: "Croatia", names: ["Hrvatska"], cities: ["Zagreb", "Rijeka"], tile: [4, 5] },
  { code: "BG", name: "Bulgaria", names: ["България", "Balgariya"], cities: ["Sofia", "Plovdiv", "Varna"], cityAliases: ["София"], tile: [5, 5] },
  { code: "MT", name: "Malta", names: [], cities: ["Valletta"], tile: [2, 6] },
  { code: "GR", name: "Greece", names: ["Hellas", "Ελλάδα", "Ellada"], cities: ["Athens", "Thessaloniki"], cityAliases: ["Αθήνα"], tile: [4, 6] },
  { code: "CY", name: "Cyprus", names: ["Κύπρος"], cities: ["Nicosia", "Limassol"], tile: [5, 6] },
];

/** The United Kingdom: not in the EU, so it is a region of its own. */
export const UK: Omit<EuCountry, "tile"> = {
  code: "GB",
  name: "United Kingdom",
  names: ["UK", "U.K.", "Great Britain", "Britain", "England", "Scotland", "Wales", "Northern Ireland"],
  cities: [
    "London", "Manchester", "Edinburgh", "Glasgow", "Birmingham", "Bristol", "Leeds", "Oxford", "Belfast",
    "Cardiff", "Liverpool", "Sheffield", "Nottingham", "Brighton", "Newcastle upon Tyne", "Cambridge",
  ],
};

/** Canada: a region of its own. Provinces count as names, so "Toronto, Ontario" or a bare "Alberta" is recognized. */
export const CANADA: Omit<EuCountry, "tile"> = {
  code: "CA",
  name: "Canada",
  names: [
    "Ontario", "Quebec", "Québec", "British Columbia", "Alberta", "Manitoba", "Saskatchewan", "Nova Scotia",
    "New Brunswick", "Newfoundland", "Prince Edward Island", "Yukon", "Nunavut", "Northwest Territories",
  ],
  cities: [
    "Toronto", "Vancouver", "Montreal", "Ottawa", "Calgary", "Edmonton", "Waterloo", "Kitchener", "Mississauga",
    "Winnipeg", "Halifax", "Quebec City", "Burnaby", "Markham", "Saskatoon",
  ],
  cityAliases: ["Montréal"],
};

/** Every country outside the US that the app knows: the EU members, the UK and Canada. */
export const COUNTRY_BY_CODE = new Map<string, Omit<EuCountry, "tile">>([...EU_COUNTRIES, UK, CANADA].map((c) => [c.code, c]));
export const EU_CODES = EU_COUNTRIES.map((c) => c.code);

export type Region = "US" | "EU" | "UK" | "CA" | "OTHER";
export const REGIONS: Region[] = ["US", "EU", "UK", "CA", "OTHER"];
export const REGION_LABEL: Record<Region, string> = {
  US: "United States",
  EU: "European Union",
  UK: "United Kingdom",
  CA: "Canada",
  OTHER: "Other / unknown",
};

export function regionOf(country: string | null | undefined): Region {
  if (country === "US") return "US";
  if (country === UK.code) return "UK";
  if (country === CANADA.code) return "CA";
  return country && EU_CODES.includes(country) ? "EU" : "OTHER";
}

/** GitHub location searches for an EU country, the UK or Canada: its English name, other names and big cities. */
export function countrySearchTerms(code: string): string[] {
  const c = COUNTRY_BY_CODE.get(code);
  // GitHub's location search matches ASCII spellings of non-Latin names poorly, so only Latin-script names are searched.
  return c ? [...new Set([c.name, ...c.names.filter((n) => /^[\p{Script=Latin}\s-]+$/u.test(n)), ...c.cities])] : [];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// JS \b is ASCII-only, so "Malmö" or "Łódź" need letter-aware boundaries.
const wordRe = (terms: string[]) => new RegExp(`(?<!\\p{L})(${terms.map(escape).join("|")})(?!\\p{L})`, "iu");

const KNOWN = [UK, CANADA, ...EU_COUNTRIES];
const BY_NAME = KNOWN.map((c) => ({ code: c.code, re: wordRe([c.name, ...c.names]) }));
const BY_CITY = KNOWN.filter((c) => c.cities.length).map((c) => ({ code: c.code, re: wordRe([...c.cities, ...(c.cityAliases ?? [])]) }));

// Places elsewhere whose names contain a UK/EU name.
const LOOKALIKES = /\b(new england|new south wales)\b/gi;
// Countries and provinces outside the US/EU/UK: a bare city next to one of these isn't ours ("London, Ontario").
const ELSEWHERE =
  /\b(canada|ontario|quebec|alberta|british columbia|nova scotia|australia|nsw|queensland|new zealand|south africa|india|nigeria|ghana|kenya|singapore|hong kong|jamaica|ukraine|russia|switzerland|norway|turkey|brazil|argentina|mexico)\b/i;
// Canadian province and territory codes, uppercase only so the word "on" doesn't count.
const PROVINCE_CODE = /,\s*(ON|BC|QC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU)\b/;
// US places named after Canadian ones, which the US parser rejects because they mention Canada-sounding names.
const US_TWINS: [RegExp, string][] = [
  [/\bvancouver,?\s*(wa|washington)\b/i, "WA"],
  [/\bontario,?\s*(ca|calif\.?|california)\b/i, "CA"],
];
const usTwin = (loc: string) => US_TWINS.find(([re]) => re.test(loc))?.[1] ?? null;

/**
 * Best-effort country from a free-text GitHub location. Returns "US" for a recognizable US location,
 * an EU member's ISO code ("DE", "FR"…), "GB" for the UK, "CA" for Canada, or null.
 *
 * Order matters: a city plus its own ISO code wins ("Berlin, DE" is Germany, not Delaware); then US states
 * ("Paris, TX", "Holland, MI"; the US parser already rejects locations naming a non-US country); then
 * country names; then bare cities ("Berlin", "London"), unless another country is named.
 * With several places ("Vienna, Austria / London, UK"), the one mentioned first wins.
 */
export function parseCountry(location: string | null | undefined): string | null {
  if (!location?.trim()) return null;
  const loc = location.replace(LOOKALIKES, " ");
  const cities = matches(BY_CITY, loc);
  const withCode = cities.find((code) => new RegExp(`,\\s*${code}(?![\\p{L}])`, "iu").test(loc));
  if (withCode) return withCode;
  if (usTwin(loc)) return "US";
  // A known city with a province code: "London, ON", "Paris, ON", "Vancouver, BC".
  if (cities.length && PROVINCE_CODE.test(loc)) return CANADA.code;
  if (parseUsState(loc)) return "US";
  const named = matches(BY_NAME, loc)[0];
  if (named) return named;
  return cities[0] && !ELSEWHERE.test(loc) ? cities[0] : null;
}

/** Codes whose pattern occurs in the text, ordered by where they first occur. */
function matches(list: { code: string; re: RegExp }[], text: string): string[] {
  return list
    .map(({ code, re }) => ({ code, at: text.search(re) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((m) => m.code);
}

/** State and country together, so they never disagree ("Berlin, DE" is Germany, with no US state). */
export function parseLocation(location: string | null | undefined): { us_state: string | null; country: string | null } {
  const country = parseCountry(location);
  const loc = location?.replace(LOOKALIKES, " ") ?? "";
  return { country, us_state: country === "US" ? (usTwin(loc) ?? parseUsState(loc)) : null };
}
