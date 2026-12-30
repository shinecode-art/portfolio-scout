import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { parseLocation } from "./euCountries";

export const DATA_DIR = path.join(process.cwd(), "data");
export const SHOTS_DIR = path.join(DATA_DIR, "shots");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS developers (
  id            INTEGER PRIMARY KEY,          -- GitHub user id
  login         TEXT NOT NULL UNIQUE,
  name          TEXT,
  avatar_url    TEXT,
  html_url      TEXT,
  bio           TEXT,
  location      TEXT,
  company       TEXT,
  blog          TEXT,
  followers     INTEGER,
  public_repos  INTEGER,
  us_state      TEXT,                         -- two-letter code parsed from location
  country       TEXT,                         -- "US" or an EU member's ISO code, parsed from location
  fetched_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS portfolios (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  developer_id     INTEGER NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  url              TEXT NOT NULL UNIQUE,
  source           TEXT NOT NULL,             -- pages | topic | profile
  repo_full_name   TEXT,
  repo_description TEXT,
  repo_language    TEXT,
  repo_topics      TEXT NOT NULL DEFAULT '[]',
  repo_stars       INTEGER NOT NULL DEFAULT 0,
  repo_pushed_at   TEXT,

  status           TEXT NOT NULL DEFAULT 'pending', -- pending | live | dead | error
  http_status      INTEGER,
  final_url        TEXT,
  title            TEXT,
  description      TEXT,
  og_image         TEXT,
  favicon          TEXT,
  theme_color      TEXT,
  generator        TEXT,
  frameworks       TEXT NOT NULL DEFAULT '[]',
  fonts            TEXT NOT NULL DEFAULT '[]',
  colors           TEXT NOT NULL DEFAULT '[]',
  color_scheme     TEXT,                      -- light | dark | null
  screenshot       TEXT,                      -- file name inside data/shots
  inspect_error    TEXT,
  checked_at       TEXT,

  review           TEXT NOT NULL DEFAULT 'unseen', -- unseen | approved | rejected
  favorite         INTEGER NOT NULL DEFAULT 0,
  rating           INTEGER NOT NULL DEFAULT 0,
  tags             TEXT NOT NULL DEFAULT '[]',
  notes            TEXT NOT NULL DEFAULT '',
  discovered_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolios_status ON portfolios(status);
CREATE INDEX IF NOT EXISTS idx_portfolios_dev ON portfolios(developer_id);

CREATE TABLE IF NOT EXISTS blocked (
  login      TEXT PRIMARY KEY,
  blocked_at TEXT NOT NULL
);

-- Search slices a full sweep has finished, so an interrupted sweep can resume.
CREATE TABLE IF NOT EXISTS search_slices (
  key     TEXT PRIMARY KEY,
  done_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS crawl_jobs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  params      TEXT NOT NULL,
  status      TEXT NOT NULL,                  -- running | done | failed | cancelled
  phase       TEXT,
  total       INTEGER NOT NULL DEFAULT 0,
  processed   INTEGER NOT NULL DEFAULT 0,
  added       INTEGER NOT NULL DEFAULT 0,
  inspected   INTEGER NOT NULL DEFAULT 0,
  log         TEXT NOT NULL DEFAULT '',
  error       TEXT,
  started_at  TEXT NOT NULL,
  finished_at TEXT
);
`;

const globalForDb = globalThis as unknown as { portfolioDb?: DatabaseSync };

function open(): DatabaseSync {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "portfolios.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  migrate(db);
  // Jobs that were running when the server stopped can never finish.
  db.prepare(
    "UPDATE crawl_jobs SET status = 'failed', error = 'Server restarted', finished_at = ? WHERE status = 'running'",
  ).run(new Date().toISOString());
  return db;
}

/** Adds columns introduced after a database was first created. */
function migrate(db: DatabaseSync) {
  const cols = (db.prepare("PRAGMA table_info(portfolios)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("review")) db.exec("ALTER TABLE portfolios ADD COLUMN review TEXT NOT NULL DEFAULT 'unseen'");
  if (!cols.includes("screenshot_tried")) db.exec("ALTER TABLE portfolios ADD COLUMN screenshot_tried INTEGER NOT NULL DEFAULT 0");
  db.exec("CREATE INDEX IF NOT EXISTS idx_portfolios_review ON portfolios(review)");

  const devCols = (db.prepare("PRAGMA table_info(developers)").all() as { name: string }[]).map((c) => c.name);
  if (!devCols.includes("us_state")) db.exec("ALTER TABLE developers ADD COLUMN us_state TEXT");
  if (!devCols.includes("country")) db.exec("ALTER TABLE developers ADD COLUMN country TEXT");
  db.exec("CREATE INDEX IF NOT EXISTS idx_developers_state ON developers(us_state)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_developers_country ON developers(country)");
  // Re-derive state and country on every start so improvements to the parsers apply to existing rows.
  // One transaction, changed rows only: a commit per row blocks startup for minutes on a large table.
  const update = db.prepare("UPDATE developers SET us_state = ?, country = ? WHERE id = ?");
  const rows = db.prepare("SELECT id, location, us_state, country FROM developers").all() as {
    id: number;
    location: string | null;
    us_state: string | null;
    country: string | null;
  }[];
  db.exec("BEGIN");
  try {
    for (const row of rows) {
      const { us_state, country } = parseLocation(row.location);
      if (us_state !== row.us_state || country !== row.country) update.run(us_state, country, row.id);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function db(): DatabaseSync {
  return (globalForDb.portfolioDb ??= open());
}

export function now() {
  return new Date().toISOString();
}
