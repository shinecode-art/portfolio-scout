# Portfolio Scout

Finds developer portfolios through the GitHub API for design research. It reads each site's colors, fonts, light/dark theme and tech stack, and can take a screenshot. You can browse, filter, review, tag and annotate the collection, and see it by US state or EU country.

Built with Next.js, React, TypeScript, Tailwind CSS and SQLite.

![Gallery of portfolio cards with filters](docs/gallery.png)

The people and sites in these pictures are made up.

| One portfolio | US map |
|---|---|
| ![A portfolio page with its screenshot, palette and notes](docs/portfolio.png) | ![Tile map of portfolios per US state](docs/states.png) |

## Features

- **Gallery**: screenshot cards with a region switch (United States / European Union / United Kingdom / Canada / Other) and a state or country filter, plus review status, light/dark, source, tag and stars filters. Each card has review buttons, a favorite toggle, a GitHub profile link and a **Visit ↗** link. Exports to CSV/JSON.
- **Review flags**: every portfolio starts as *Not seen yet*; mark it *Checked* (approved) or *Not checked*.
- **US & EU**: tile maps and ranked tables of portfolios per US state and per EU country, read from each developer's GitHub location.
- **Crawl**:
  - *Developer profiles → US states / EU countries → All (full sweep)*: visits every developer GitHub lists for each US state (name, code and major cities) or EU country (English and local names, major cities). It uses the GraphQL API and splits searches by signup date to get past the 1,000-result limit. It waits out network outages of up to two hours, and can be resumed after a restart.
  - Quota crawls by state or custom locations, `portfolio`-tagged repos, and `username.github.io` sites.
- **Screenshots** (off by default, since they use a lot of disk space): headless Edge/Chrome, opted into per crawl.

## Setup (local)

```bash
npm install
cp .env.example .env.local   # then add your GITHUB_TOKEN
npm run dev                   # http://localhost:3000
```

Or, on Windows, double-click `start-scout.cmd`. It builds if needed and serves the production build at http://localhost:3005.

- **GITHUB_TOKEN**: a personal access token. The app only reads public data, so **no scopes are needed**. The full sweep requires a token (GraphQL).
- **Screenshots** use a locally installed Microsoft Edge or Google Chrome through `playwright-core`. Override with `BROWSER_CHANNEL` or `BROWSER_EXECUTABLE_PATH`.
- Requires **Node.js 22.13+**. It uses the built-in `node:sqlite`.

Data lives in `data/portfolios.db` (SQLite) and screenshots in `data/shots/`. Both are git-ignored. Delete the `data` folder to start over.

To label sites as personal, company, university and so on, run `node scripts/classify-sites.mjs --apply`.

## Tests

```bash
npm test
```

The tests cover reading a country or US state from free text, the gallery's filters, and reading a page's colors, fonts and tools. They use a small website on your own computer, so they need no internet and no token. They need Node.js 22.18 or newer. Crawling, the database and the screens have no automated tests yet.

## Deploying

The app is built to run on one machine. Before deploying to a serverless host such as Vercel:

- **The SQLite file and the `data/shots` folder** need persistent storage, for example a hosted database (Turso/libSQL, Postgres) and object storage (Cloudflare R2, Vercel Blob).
- **Crawls and screenshot jobs** run for hours or days in the server process. Serverless functions stop after minutes, and there is no browser available, so keep the crawler on a machine you control.
- **There is no login.** Add authentication before exposing it, because anyone with the URL could start crawls or delete data.

## Notes

- `dev`/`build` use `--webpack`, because the Turbopack native binary crashed on the development machine.
- Only public data is stored, and email addresses never are. Follow [GitHub's Acceptable Use Policies](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies): this is for research, not for contacting developers in bulk, and collected profile data should not be republished publicly. "Remove & exclude developer" deletes a person's entries and keeps them out of future crawls.

## About this project

I built this in October and November 2026 with the help of AI coding assistants, and published it here in December 2026 after cleaning it up and updating its packages.
