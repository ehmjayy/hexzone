import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GeocoderError,
  NOMINATIM_ATTRIBUTION,
  createNominatimGeocoder,
  parseNominatimResponse,
} from "../src/geocoder.ts";

describe("parseNominatimResponse", () => {
  it("keeps valid in-range coordinates and drops malformed entries", () => {
    const parsed = parseNominatimResponse([
      { display_name: "Paris, France", lat: "48.8566", lon: "2.3522", type: "city" },
      { display_name: "Bad Lat", lat: "95.0", lon: "2.0" },
      { display_name: "Bad Lon", lat: "10.0", lon: "-190.0" },
      { display_name: "NaN", lat: "nope", lon: "2.0" },
      null,
    ]);
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0], {
      displayName: "Paris, France",
      lat: 48.8566,
      lon: 2.3522,
      type: "city",
      category: undefined,
    });
  });

  it("throws invalid-response for non-array payloads", () => {
    assert.throws(
      () => parseNominatimResponse({ error: "boom" }),
      (err: unknown) => err instanceof GeocoderError && err.code === "invalid-response",
    );
  });
});

describe("createNominatimGeocoder", () => {
  it("requests jsonv2 with limit=5 and encodes the query", async () => {
    let seenUrl = "";
    const geocoder = createNominatimGeocoder({
      fetchFn: async (input) => {
        seenUrl = String(input);
        return new Response(
          JSON.stringify([
            { display_name: "Tokyo, Japan", lat: "35.6762", lon: "139.6503" },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    assert.equal(geocoder.attribution, NOMINATIM_ATTRIBUTION);
    const results = await geocoder.search("Tokyo Tower", { acceptLanguage: "es" });
    assert.equal(results.length, 1);
    assert.equal(results[0].displayName, "Tokyo, Japan");
    assert.match(seenUrl, /format=jsonv2/);
    assert.match(seenUrl, /limit=5/);
    assert.match(seenUrl, /accept-language=es/);
    assert.match(seenUrl, /q=Tokyo\+Tower|q=Tokyo%20Tower/);
  });

  it("maps HTTP errors and network failures cleanly", async () => {
    const rateLimited = createNominatimGeocoder({
      fetchFn: async () => new Response("Too many requests", { status: 429 }),
    });
    await assert.rejects(
      () => rateLimited.search("London"),
      (err: unknown) => err instanceof GeocoderError && err.code === "http" && err.status === 429,
    );

    const offline = createNominatimGeocoder({
      fetchFn: async () => {
        throw new TypeError("fetch failed");
      },
    });
    await assert.rejects(
      () => offline.search("London"),
      (err: unknown) => err instanceof GeocoderError && err.code === "network",
    );
  });

  it("distinguishes caller abort from timeout", async () => {
    const controller = new AbortController();
    controller.abort();
    const geocoder = createNominatimGeocoder({
      fetchFn: async () => new Response("[]", { status: 200 }),
    });
    await assert.rejects(
      () => geocoder.search("Berlin", { signal: controller.signal }),
      (err: unknown) => err instanceof GeocoderError && err.code === "aborted",
    );

    const slow = createNominatimGeocoder({
      timeoutMs: 25,
      fetchFn: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    });
    await assert.rejects(
      () => slow.search("Berlin"),
      (err: unknown) => err instanceof GeocoderError && err.code === "timeout",
    );
  });
});
