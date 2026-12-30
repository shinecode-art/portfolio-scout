import assert from "node:assert/strict";
import { test } from "node:test";
import { filtersToQuery, parseFilters } from "../src/lib/filters";

test("a link keeps its filters when it is read and written again", () => {
  const query = "?q=mira&scheme=dark&region=US&state=TX&favorites=1&minStars=5&sort=stars&page=3";
  const again = new URLSearchParams(filtersToQuery(parseFilters(new URLSearchParams(query))));
  assert.deepEqual(Object.fromEntries(again), Object.fromEntries(new URLSearchParams(query)));
});

test("unknown values are dropped", () => {
  const f = parseFilters({ status: "broken", sort: "; DROP TABLE", scheme: "pink", region: "mars", minStars: "-4", page: "abc" });
  assert.equal(filtersToQuery(f), "");
});

test("codes are read in any case, and only the first of repeated values counts", () => {
  const f = parseFilters({ region: "eu", country: "hu", tag: ["one", "two"] });
  assert.equal(f.region, "EU");
  assert.equal(f.country, "HU");
  assert.equal(f.tag, "one");
});

test("changing a filter can clear the page", () => {
  assert.equal(filtersToQuery(parseFilters({ q: "mira", page: "4" }), { page: undefined }), "?q=mira");
});