export type PortfolioSource = "pages" | "topic" | "profile";
export type PortfolioStatus = "pending" | "live" | "dead" | "error";
export type ReviewFlag = "unseen" | "approved" | "rejected";
export const SITE_TYPES = ["personal", "company", "edu", "other", "parked", "github-profile"] as const;
export type SiteType = (typeof SITE_TYPES)[number];

export interface ColorSwatch {
  hex: string;
  count: number;
}

export interface Portfolio {
  id: number;
  developer_id: number;
  url: string;
  source: PortfolioSource;
  repo_full_name: string | null;
  repo_description: string | null;
  repo_language: string | null;
  repo_topics: string[];
  repo_stars: number;
  repo_pushed_at: string | null;
  status: PortfolioStatus;
  http_status: number | null;
  final_url: string | null;
  title: string | null;
  description: string | null;
  og_image: string | null;
  favicon: string | null;
  theme_color: string | null;
  generator: string | null;
  frameworks: string[];
  fonts: string[];
  colors: ColorSwatch[];
  color_scheme: "light" | "dark" | null;
  screenshot: string | null;
  inspect_error: string | null;
  checked_at: string | null;
  review: ReviewFlag;
  favorite: boolean;
  rating: number;
  tags: string[];
  notes: string;
  discovered_at: string;
}

export interface Developer {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string | null;
  html_url: string | null;
  bio: string | null;
  location: string | null;
  company: string | null;
  blog: string | null;
  followers: number | null;
  public_repos: number | null;
  us_state: string | null;
  country: string | null; // "US" or an EU member's ISO code
}

export type PortfolioWithDev = Portfolio & { dev: Developer };

export interface CrawlParams {
  kind: "discover" | "inspect" | "screenshots"; // inspect = re-check pending; screenshots = fill missing screenshots
  source: PortfolioSource;
  usStates?: string[]; // profile mode: search these US states one by one (two-letter codes)
  euCountries?: string[]; // profile mode: search these countries one by one (ISO codes: EU members, GB for the UK, CA for Canada)
  perState?: number; // quota per US state or EU country
  exhaustive?: boolean;
  skipEmpty?: boolean;
  recheckErrors?: boolean; // inspect job: re-check sites whose last check errored // full sweep: ignore accounts with no public repos and no followers // US mode: sweep every matching developer (GraphQL + date slicing) instead of a per-state quota
  sort: "stars" | "updated" | "best";
  language?: string;
  minStars?: number;
  pushedAfter?: string; // YYYY-MM-DD
  joinedAfter?: string; // YYYY-MM-DD: profile mode, only accounts created on or after this day
  joinedBefore?: string; // YYYY-MM-DD: profile mode, only accounts created on or before this day
  location?: string; // users only
  minFollowers?: number; // users only
  extraQuery?: string;
  maxResults: number;
  skipTemplates: boolean; // ignore repos that are templates/themes rather than personal sites
  inspect: boolean;
  screenshots: boolean;
}

export interface CrawlJob {
  id: number;
  params: CrawlParams;
  status: "running" | "done" | "failed" | "cancelled";
  phase: string | null;
  total: number;
  processed: number;
  added: number;
  inspected: number;
  log: string;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface PortfolioFilters {
  q?: string;
  status?: PortfolioStatus | "all";
  source?: PortfolioSource;
  language?: string;
  framework?: string;
  font?: string;
  tag?: string;
  site?: SiteType; // from the "site:*" tag scripts/classify-sites.mjs sets
  scheme?: "light" | "dark";
  review?: ReviewFlag;
  region?: "US" | "EU" | "UK" | "CA" | "OTHER";
  state?: string; // two-letter US state code
  country?: string; // EU member ISO code
  favorites?: boolean;
  minStars?: number;
  sort?: "discovered" | "stars" | "followers" | "pushed" | "rating";
  page?: number;
}
