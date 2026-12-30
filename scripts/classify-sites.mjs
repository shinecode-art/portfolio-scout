// Classifies live portfolios as personal / company / edu / parked / github-profile / other, from data already in the DB
// (URL, page title and description, developer name/login/company/bio). No network.
// Usage: node scripts/classify-sites.mjs [projectDir] [--apply] [--sample N] [--country XX,YY]
//   default: dry run, prints counts (and N random examples per class with --sample)
//   --apply: writes one tag per portfolio: "site:personal", "site:company", … (replacing any earlier site:* tag)
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const args = process.argv.slice(2);
const projectDir = path.resolve(args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a) && !/^[A-Z,]+$/.test(a)) || ".");
const apply = args.includes("--apply");
const sampleN = Number(args[args.indexOf("--sample") + 1]) || (args.includes("--sample") ? 10 : 0);
const ci = args.indexOf("--country");
const countries = ci >= 0 ? args[ci + 1].split(",").map((c) => c.trim().toUpperCase()) : [];

const db = new DatabaseSync(path.join(projectDir, "data", "portfolios.db"));
db.exec("PRAGMA busy_timeout = 10000;");

const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/ł/g, "l").replace(/Ł/g, "L").replace(/ø/g, "o").replace(/ß/g, "ss").toLowerCase();
const alnum = (s) => fold(s).replace(/[^a-z0-9]/g, "");

const PARKED_RE = /one moment, please|domain default page|dns resolution error|domain not found|domain (name )?(is )?(reserved|parked|for sale)|has been registered (with|at)|this domain (may be|is) for sale|buy this domain|parked (free|domain)|strato - domain|default web site page|index of \/|website coming soon|under construction|welcome to nginx|apache2 .*default page|it works!|account suspended|site not found|hugedomains|sedo|godaddy|dan\.com/i;
const COMPANY_RE = /\b(b\.v\.?|bv|gmbh|sp\. ?z ?o\.? ?o\.?|ltd\.?|llc|inc\.|s\.r\.l\.|kft|s\.r\.o\.)(?![a-z])|\b(agency|agencja|software house|our (team|clients|services)|we (build|help|create|design|develop|are a)|wij (bouwen|maken|ontwikkelen|zijn)|onze|dla firm|nasz[ae]? |firma|bedrijven|solutions|services|consultancy|consulting|webdesign bureau|digital agency|platform that|request a (quote|demo)|get a quote|pricing|klanten|offerte|careers)\b/i;
const EDU_HOST_RE = /(^|\.)(edu|edu\.[a-z]{2}|ac\.[a-z]{2}|uni-[a-z-]+\.de|tudelft\.nl|uva\.nl|vu\.nl|uu\.nl|rug\.nl|leidenuniv\.nl|ru\.nl|tue\.nl|utwente\.nl|maastrichtuniversity\.nl|eur\.nl|tilburguniversity\.edu|wur\.nl|pw\.edu\.pl|uw\.edu\.pl|uj\.edu\.pl|agh\.edu\.pl|scholar\.[a-z.]+|researchgate\.net|orcid\.org)$/i;
const EDU_TEXT_RE = /\b(professor|lecturer|phd candidate|postdoc|research group|laboratory|lab at|university|universiteit|uniwersytet|universit[äa]t|faculty|department of)\b/i;
const PERSONAL_RE = /\b(portfolio|personal (web)?site|personal page|personal blog|homepage of|about me|my (blog|work|projects|website|site|portfolio)|resume|r[ée]sum[ée]|curriculum vitae|\bcv\b|hi,? i'?m|hello,? i'?m|i am a|i'?m an? |freelance(r)? (developer|designer|engineer)|software (engineer|developer)|full[- ]?stack|front[- ]?end|back[- ]?end|web developer|data (scientist|engineer)|developer|engineer|designer|moje portfolio|mijn portfolio|persoonlijke)\b/i;

const FREELANCE_RE = /\b(freelance|freelancer|zzp|portfolio|personal (web)?site|about me|resume|curriculum vitae)\b/i;
// Words that make an account name look like a business; they never count as a person's name.
const GENERIC = new Set(["dev", "devs", "official", "digital", "systems", "system", "software", "labs", "lab", "studio", "studios", "tech", "technologies", "solutions", "media", "design", "web", "group", "team", "apps", "app", "code", "coding", "consulting", "services", "online", "creative", "agency", "company", "project", "projects", "org", "hub", "cloud", "data", "games", "network", "poland", "polska", "netherlands", "nederland", "holland", "germany", "deutschland", "europe", "academy", "polish", "dutch", "german"]);
const SKIP = new Set(["the", "van", "der", "den", "von", ...GENERIC]);

function hostOf(u) {
  try { return new URL(u).host.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
}
function nameParts(name, login) {
  const parts = fold(name).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !SKIP.has(p));
  const l = alnum(login);
  return { parts, login: l.length >= 3 ? l : null };
}

export function classify(r) {
  const url = r.final_url || r.url;
  const host = hostOf(url);
  const hostCore = alnum(host.replace(/\.[a-z.]+$/, "").replace(/\.(github\.io|gitlab\.io|vercel\.app|netlify\.app|pages\.dev|web\.app|firebaseapp\.com|herokuapp\.com|wordpress\.com|blogspot\.com|wixsite\.com|carrd\.co|onrender\.com)$/, ""));
  const title = r.title || "";
  const desc = r.description || "";
  const text = `${title} ${desc}`;
  const ftext = fold(text);

  if (/^(github\.com|gitlab\.com|bitbucket\.org|linkedin\.com|twitter\.com|x\.com)$/.test(host)) return ["github-profile", "code host / social profile page"];
  if (PARKED_RE.test(text) || (!title.trim() && !desc.trim() && !/\.(github|gitlab)\.io$/.test(host))) return ["parked", "parking/placeholder page or empty"];

  const { parts, login } = nameParts(r.name, r.login);
  // An account whose display name is itself a business name ("JL Digital") isn't a person.
  const orgAccount = fold(r.name).split(/[^a-z0-9]+/).some((p) => GENERIC.has(p));
  const nameInHost = parts.some((p) => hostCore.includes(p)) || (login && (hostCore.includes(login) || login.includes(hostCore) && hostCore.length >= 4));
  const nameInTitle = parts.some((p) => new RegExp(`(?<![a-z])${p}(?![a-z])`).test(fold(title))) || (login && alnum(title).includes(login));
  const companyText = COMPANY_RE.test(text);
  const companyName = alnum(r.company).replace(/^(at)/, "");
  const hostIsCompany = companyName.length >= 4 && (hostCore.includes(companyName) || companyName.includes(hostCore) && hostCore.length >= 4) && !nameInHost;

  if (EDU_HOST_RE.test(host) || (EDU_TEXT_RE.test(text) && !nameInHost && !PERSONAL_RE.test(text))) {
    // A researcher's own page on a university server is still personal, but kept apart as "edu".
    return ["edu", "university/research host or text"];
  }
  if ((nameInHost || nameInTitle) && orgAccount && !FREELANCE_RE.test(text)) return ["company", "account name looks like a business"];
  if (nameInHost || nameInTitle) {
    // "Jan Kowalski — CEO at Acme" or "kowalski.dev" — personal even if it mentions a company.
    if (companyText && !nameInTitle && !PERSONAL_RE.test(text)) return ["company", "own-name domain but company copy"];
    return ["personal", nameInHost ? "developer's name/login in domain" : "developer's name in title"];
  }
  if (hostIsCompany && FREELANCE_RE.test(text) && !companyText) return ["personal", "freelancer brand"];
  if (hostIsCompany) return ["company", "domain matches developer's company"];
  if (companyText) return ["company", "company wording"];
  if (PERSONAL_RE.test(text)) return ["personal", "personal wording"];
  return ["other", "no clear signal (project, blog or tool site)"];
}

const where = countries.length ? `AND d.country IN (${countries.map(() => "?").join(",")})` : "";
const rows = db
  .prepare(`SELECT p.id, p.url, p.final_url, p.title, p.description, p.tags, d.login, d.name, d.company, d.country
            FROM portfolios p JOIN developers d ON d.id = p.developer_id WHERE p.status = 'live' ${where}`)
  .all(...countries);

const counts = {};
const byClass = {};
const results = rows.map((r) => {
  const [cls, why] = classify(r);
  counts[cls] = (counts[cls] || 0) + 1;
  (byClass[cls] ??= []).push({ r, why });
  return { id: r.id, cls };
});
console.log(`live portfolios: ${rows.length}${countries.length ? ` in ${countries.join(",")}` : ""}`);
for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(15)} ${String(v).padStart(7)}  ${((v / rows.length) * 100).toFixed(1)}%`);

if (sampleN) {
  for (const [cls, list] of Object.entries(byClass)) {
    console.log(`\n=== ${cls} (sample) ===`);
    for (const { r, why } of list.sort(() => Math.random() - 0.5).slice(0, sampleN))
      console.log(`  ${String(r.final_url || r.url).slice(0, 50).padEnd(50)} | ${String(r.title ?? "").slice(0, 45).padEnd(45)} | ${String(r.name ?? r.login).slice(0, 22)} | ${why}`);
  }
}

if (apply) {
  // One atomic statement per row, so it can't clobber a tag someone adds in the app at the same moment.
  const stmt = db.prepare(
    `UPDATE portfolios SET tags = (
       SELECT json_insert(COALESCE((SELECT json_group_array(value) FROM json_each(portfolios.tags) WHERE value NOT LIKE 'site:%'), '[]'), '$[#]', ?)
     ) WHERE id = ?`,
  );
  db.exec("BEGIN");
  for (const { id, cls } of results) stmt.run(`site:${cls}`, id);
  db.exec("COMMIT");
  console.log(`\napplied site:* tags to ${results.length} portfolios`);
}
