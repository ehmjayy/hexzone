import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSearchInput } from "../src/search.ts";

describe("parseSearchInput", () => {
  it("returns empty for blank or whitespace-only input", () => {
    assert.deepEqual(parseSearchInput(""), { kind: "empty" });
    assert.deepEqual(parseSearchInput("   \t\n  "), { kind: "empty" });
  });

  it("parses raw, formatted, spaced, uppercase, triangle-prefixed, and hexzone: URI codes", () => {
    assert.deepEqual(parseSearchInput("1a4c9e2"), {
      kind: "hexzone",
      canonical: "1a4c9e2",
      formatted: "\u25b31a4c9-e2",
      uri: "hexzone:1a4c9e2",
      explicitUri: false,
      raw: "1a4c9e2",
    });

    assert.deepEqual(parseSearchInput("1A4C9-E2"), {
      kind: "hexzone",
      canonical: "1a4c9e2",
      formatted: "\u25b31a4c9-e2",
      uri: "hexzone:1a4c9e2",
      explicitUri: false,
      raw: "1A4C9-E2",
    });

    assert.deepEqual(parseSearchInput("  1A4C9 E2B34  56  "), {
      kind: "hexzone",
      canonical: "1a4c9e2b3456",
      formatted: "\u25b31a4c9-e2b34-56",
      uri: "hexzone:1a4c9e2b3456",
      explicitUri: false,
      raw: "1A4C9 E2B34  56",
    });

    assert.deepEqual(parseSearchInput("12-34"), {
      kind: "hexzone",
      canonical: "1234",
      formatted: "\u25b31234",
      uri: "hexzone:1234",
      explicitUri: false,
      raw: "12-34",
    });

    assert.deepEqual(parseSearchInput("\u25b31a4c9-e2"), {
      kind: "hexzone",
      canonical: "1a4c9e2",
      formatted: "\u25b31a4c9-e2",
      uri: "hexzone:1a4c9e2",
      explicitUri: true,
      raw: "\u25b31a4c9-e2",
    });

    assert.deepEqual(parseSearchInput("\u25b3 1a4c9-e2"), {
      kind: "hexzone",
      canonical: "1a4c9e2",
      formatted: "\u25b31a4c9-e2",
      uri: "hexzone:1a4c9e2",
      explicitUri: true,
      raw: "\u25b3 1a4c9-e2",
    });

    assert.deepEqual(parseSearchInput("\u0394 100"), {
      kind: "hexzone",
      canonical: "100",
      formatted: "\u25b3100",
      uri: "hexzone:100",
      explicitUri: true,
      raw: "\u0394 100",
    });

    assert.deepEqual(parseSearchInput("hexzone:1A4C9-E2"), {
      kind: "hexzone",
      canonical: "1a4c9e2",
      formatted: "\u25b31a4c9-e2",
      uri: "hexzone:1a4c9e2",
      explicitUri: true,
      raw: "hexzone:1A4C9-E2",
    });

    assert.deepEqual(parseSearchInput("HEXZONE:100"), {
      kind: "hexzone",
      canonical: "100",
      formatted: "\u25b3100",
      uri: "hexzone:100",
      explicitUri: true,
      raw: "HEXZONE:100",
    });

    assert.deepEqual(parseSearchInput("hexzone:12 34"), {
      kind: "hexzone",
      canonical: "1234",
      formatted: "\u25b31234",
      uri: "hexzone:1234",
      explicitUri: true,
      raw: "hexzone:12 34",
    });
  });

  it("matches ambiguous short numeric strings as hexzone first", () => {
    assert.deepEqual(parseSearchInput("100"), {
      kind: "hexzone",
      canonical: "100",
      formatted: "\u25b3100",
      uri: "hexzone:100",
      explicitUri: false,
      raw: "100",
    });

    assert.deepEqual(parseSearchInput("42"), {
      kind: "hexzone",
      canonical: "42",
      formatted: "\u25b342",
      uri: "hexzone:42",
      explicitUri: false,
      raw: "42",
    });

    assert.deepEqual(parseSearchInput("12 34"), {
      kind: "hexzone",
      canonical: "1234",
      formatted: "\u25b31234",
      uri: "hexzone:1234",
      explicitUri: false,
      raw: "12 34",
    });
  });

  it("parses decimal, space-separated, signed, degree, and cardinal lat/lon formats", () => {
    assert.deepEqual(parseSearchInput("37.7749, -122.4194"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "37.7749, -122.4194",
    });

    assert.deepEqual(parseSearchInput("37.7749 -122.4194"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "37.7749 -122.4194",
    });

    assert.deepEqual(parseSearchInput("+37.7749, -122.4194"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "+37.7749, -122.4194",
    });

    assert.deepEqual(parseSearchInput("37.7749° N, 122.4194° W"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "37.7749° N, 122.4194° W",
    });

    assert.deepEqual(parseSearchInput("37.7749N 122.4194W"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "37.7749N 122.4194W",
    });

    assert.deepEqual(parseSearchInput("S 33.8688°, E 151.2093°"), {
      kind: "latlon",
      lat: -33.8688,
      lon: 151.2093,
      raw: "S 33.8688°, E 151.2093°",
    });

    assert.deepEqual(parseSearchInput("122.4194° W, 37.7749° N"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "122.4194° W, 37.7749° N",
    });

    assert.deepEqual(parseSearchInput("12 -34"), {
      kind: "latlon",
      lat: 12,
      lon: -34,
      raw: "12 -34",
    });

    assert.deepEqual(parseSearchInput("0 0"), {
      kind: "latlon",
      lat: 0,
      lon: 0,
      raw: "0 0",
    });

    assert.deepEqual(parseSearchInput("90, 180"), {
      kind: "latlon",
      lat: 90,
      lon: 180,
      raw: "90, 180",
    });

    assert.deepEqual(parseSearchInput("-90, -180"), {
      kind: "latlon",
      lat: -90,
      lon: -180,
      raw: "-90, -180",
    });

    // Unicode minus sign
    assert.deepEqual(parseSearchInput("37.7749, \u2212122.4194"), {
      kind: "latlon",
      lat: 37.7749,
      lon: -122.4194,
      raw: "37.7749, \u2212122.4194",
    });
  });

  it("returns error for out-of-range or conflicting coordinates", () => {
    const highLat = parseSearchInput("91, 10");
    assert.equal(highLat.kind, "error");
    assert.equal(highLat.errorCode, "lat-out-of-range");
    assert.deepEqual(highLat.errorParams, { lat: 91 });
    assert.match(highLat.message, /latitude/i);

    const lowLat = parseSearchInput("-90.1, 0");
    assert.equal(lowLat.kind, "error");
    assert.equal(lowLat.errorCode, "lat-out-of-range");
    assert.match(lowLat.message, /latitude/i);

    const highLon = parseSearchInput("37.7, 181");
    assert.equal(highLon.kind, "error");
    assert.equal(highLon.errorCode, "lon-out-of-range");
    assert.match(highLon.message, /longitude/i);

    const bothBad = parseSearchInput("95, -200");
    assert.equal(bothBad.kind, "error");
    assert.equal(bothBad.errorCode, "lat-and-lon-out-of-range");
    assert.match(bothBad.message, /latitude/i);
    assert.match(bothBad.message, /longitude/i);

    const cardinalBad = parseSearchInput("91° N, 10° E");
    assert.equal(cardinalBad.kind, "error");
    assert.equal(cardinalBad.errorCode, "lat-out-of-range");

    const spaceBad = parseSearchInput("95 20");
    assert.equal(spaceBad.kind, "error");
    assert.equal(spaceBad.errorCode, "lat-out-of-range");

    const dupLat = parseSearchInput("37N 12S");
    assert.equal(dupLat.kind, "error");
    assert.equal(dupLat.errorCode, "duplicate-lat-cardinal");

    const dupLon = parseSearchInput("10E 20W");
    assert.equal(dupLon.kind, "error");
    assert.equal(dupLon.errorCode, "duplicate-lon-cardinal");

    const signAndCardinal = parseSearchInput("-37° S, 122° W");
    assert.equal(signAndCardinal.kind, "error");
    assert.equal(signAndCardinal.errorCode, "sign-and-cardinal-negative");
  });

  it("falls back to address queries for place names and invalid hex strings", () => {
    assert.deepEqual(parseSearchInput("San Francisco"), {
      kind: "address",
      query: "San Francisco",
    });

    assert.deepEqual(parseSearchInput("1600 Pennsylvania Ave NW"), {
      kind: "address",
      query: "1600 Pennsylvania Ave NW",
    });

    assert.deepEqual(parseSearchInput("9z"), {
      kind: "address",
      query: "9z",
    });

    assert.deepEqual(parseSearchInput("0"), {
      kind: "address",
      query: "0",
    });
  });
});
