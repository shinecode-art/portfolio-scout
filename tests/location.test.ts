import assert from "node:assert/strict";
import { test } from "node:test";
import { countrySearchTerms, parseLocation, regionOf } from "../src/lib/euCountries";
import { stateSearchTerms } from "../src/lib/usStates";

// [what someone wrote on GitHub, country, US state]
const cases: [string | null, string | null, string | null][] = [
  // United States
  ["Austin, TX", "US", "TX"],
  ["Indianapolis, IN", "US", "IN"],
  ["Boston, Massachusetts", "US", "MA"],
  ["Charleston, West Virginia", "US", "WV"],
  ["San Francisco Bay Area", "US", "CA"],
  ["LA", "US", "CA"],
  ["Washington, D.C.", "US", "DC"],
  ["Albuquerque, New Mexico", "US", "NM"],
  // US places that share a name with somewhere else
  ["Paris, TX", "US", "TX"],
  ["Birmingham, AL", "US", "AL"],
  ["Vancouver, WA", "US", "WA"],
  ["Ontario, California", "US", "CA"],
  // European Union
  ["Berlin", "DE", null],
  ["Berlin, DE", "DE", null], // Germany, not Delaware
  ["München", "DE", null],
  ["Łódź, Polska", "PL", null],
  ["Budapest, Hungary", "HU", null],
  ["Vienna, Austria / London, UK", "AT", null], // the first place wins
  // United Kingdom and Canada
  ["London", "GB", null],
  ["Cambridge, UK", "GB", null],
  ["London, Ontario", "CA", null],
  ["London, ON", "CA", null],
  ["Vancouver, BC", "CA", null],
  ["Toronto, CA", "CA", null], // Canada, not California
  // Elsewhere, unclear or empty
  ["Tbilisi, Georgia", null, null],
  ["Georgia", null, null],
  ["Mexico City, Mexico", null, null],
  ["Newcastle, New South Wales", null, null],
  ["Bangalore, India", null, null],
  ["on the internet", null, null],
  ["   ", null, null],
  [null, null, null],
];

for (const [text, country, us_state] of cases) {
  test(`location ${JSON.stringify(text)} is ${us_state ?? country ?? "unknown"}`, () => {
    assert.deepEqual(parseLocation(text), { country, us_state });
  });
}

test("each country belongs to one region", () => {
  assert.equal(regionOf("US"), "US");
  assert.equal(regionOf("HU"), "EU");
  assert.equal(regionOf("GB"), "UK");
  assert.equal(regionOf("CA"), "CA");
  assert.equal(regionOf("JP"), "OTHER");
  assert.equal(regionOf(null), "OTHER");
});

test("state codes that are also words are not searched", () => {
  assert.deepEqual(stateSearchTerms("TX"), ["Texas", "TX"]);
  assert.deepEqual(stateSearchTerms("IN"), ["Indiana"]);
  assert.deepEqual(stateSearchTerms("ZZ"), []);
});

test("country searches leave out names in other alphabets", () => {
  const greece = countrySearchTerms("GR");
  assert.ok(greece.includes("Greece") && greece.includes("Hellas") && greece.includes("Athens"));
  assert.ok(!greece.includes("Ελλάδα"));
});