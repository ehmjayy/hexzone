import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatArea,
  formatLength,
  getZoneInfo,
  toIntHex,
  zoneAreaSqMeters,
  zoneEdgeMeters,
} from "../src/zoneInfo.ts";

describe("zoneAreaSqMeters and zoneEdgeMeters", () => {
  it("matches docs/COMPARISONS.md §4 reference values across p=1..16", () => {
    // p=1 octant area ~ 63,758,235 km² and edge ~ 10,008 km
    const a1Km2 = zoneAreaSqMeters(1) / 1e6;
    const e1Km = zoneEdgeMeters(1) / 1e3;
    assert.ok(Math.abs(a1Km2 - 63_758_235) / 63_758_235 < 0.001, `p=1 area ${a1Km2}`);
    assert.ok(Math.abs(e1Km - 10_007.54) / 10_007.54 < 0.001, `p=1 edge ${e1Km}`);

    // Spot-check key tiers from docs/COMPARISONS.md §4
    const expected: Array<[p: number, areaSqM: number, edgeM: number]> = [
      [5, 972.9e6, 47.4e3],
      [6, 60.8e6, 11.9e3],
      [8, 0.24e6, 741],
      [10, 928, 46.3],
      [11, 58.0, 11.6],
      [12, 3.62, 2.89],
      [14, 141.6e-4, 0.181],
      [16, 0.553e-4, 0.0113],
    ];

    for (const [p, targetArea, targetEdge] of expected) {
      const area = zoneAreaSqMeters(p);
      const edge = zoneEdgeMeters(p);
      assert.ok(
        Math.abs(area - targetArea) / targetArea < 0.02,
        `p=${p} area ${area} vs ${targetArea}`,
      );
      assert.ok(
        Math.abs(edge - targetEdge) / targetEdge < 0.02,
        `p=${p} edge ${edge} vs ${targetEdge}`,
      );
    }

    // Exact 16× area and 4× edge scaling per step for p >= 2
    for (let p = 2; p < 16; p++) {
      assert.ok(Math.abs(zoneAreaSqMeters(p) / zoneAreaSqMeters(p + 1) - 16) < 1e-9);
      assert.ok(Math.abs(zoneEdgeMeters(p) / zoneEdgeMeters(p + 1) - 4) < 1e-9);
    }
  });

  it("rejects invalid precision values", () => {
    assert.throws(() => zoneAreaSqMeters(0), RangeError);
    assert.throws(() => zoneAreaSqMeters(2.5), RangeError);
    assert.throws(() => zoneEdgeMeters(-1), RangeError);
  });
});

describe("formatArea and formatLength", () => {
  it("formats across km², ha, m², cm², mm²", () => {
    assert.equal(formatArea(63_758_235e6), "63,758,235 km²");
    assert.equal(formatArea(972.9e6), "972.9 km²");
    assert.equal(formatArea(3.8e6), "3.80 km²");
    assert.equal(formatArea(23.8e4), "23.8 ha");
    assert.equal(formatArea(1.48e4), "1.48 ha");
    assert.equal(formatArea(928), "928.0 m²");
    assert.equal(formatArea(58), "58.0 m²");
    assert.equal(formatArea(3.62), "3.62 m²");
    assert.equal(formatArea(141.6e-4), "141.6 cm²");
    assert.equal(formatArea(0.553e-4), "55.3 mm²");
  });

  it("formats across km, m, cm, mm", () => {
    assert.equal(formatLength(10_008e3), "10,008 km");
    assert.equal(formatLength(47.4e3), "47.4 km");
    assert.equal(formatLength(2.96e3), "2.96 km");
    assert.equal(formatLength(741), "741.0 m");
    assert.equal(formatLength(46.3), "46.3 m");
    assert.equal(formatLength(2.89), "2.89 m");
    assert.equal(formatLength(0.181), "18.1 cm");
    assert.equal(formatLength(0.0113), "1.13 cm");
    assert.equal(formatLength(0.00283), "2.83 mm");
  });

  it("formats numbers using the provided locale", () => {
    assert.equal(formatArea(3.62, "es"), "3,62 m²");
    assert.equal(formatLength(10_008e3, "es"), "10.008 km");
  });
});

describe("toIntHex and getZoneInfo", () => {
  it("returns 0x hex string for p <= 16 and null for p > 16", () => {
    assert.equal(toIntHex("1"), "0x1");
    assert.equal(toIntHex("1A4C9-E2"), "0x1a4c9e2");
    assert.equal(toIntHex("8fffffffffffffff"), "0x8fffffffffffffff");
    assert.equal(toIntHex("8ffffffffffffffff"), null);
    assert.equal(toIntHex("1a4c9e2b3456789012"), null);
  });

  it("wraps hierarchy, neighbors, and metrics cleanly", () => {
    const root = getZoneInfo("2");
    assert.equal(root.parent, null);
    assert.equal(root.uri, "hexzone:2");
    assert.equal(root.precision, 1);
    assert.equal(root.intHex, "0x2");
    assert.equal(root.children.length, 16);
    assert.equal(root.edgeNeighbors.length, 3);
    assert.equal(root.allNeighbors.length, 6);

    const deep = getZoneInfo("2A5C9-E2");
    assert.equal(deep.canonical, "2a5c9e2");
    assert.equal(deep.formatted, "\u25b32a5c9-e2");
    assert.equal(deep.uri, "hexzone:2a5c9e2");
    assert.equal(deep.precision, 7);
    assert.equal(deep.parent, "2a5c9e");
    assert.equal(deep.intHex, "0x2a5c9e2");
    assert.equal(deep.children[0], "2a5c9e20");
    assert.equal(deep.children[15], "2a5c9e2f");
    assert.equal(deep.edgeNeighbors.length, 3);
    assert.ok(deep.vertexNeighbors.length > 0);
    assert.equal(deep.allNeighbors.length, deep.edgeNeighbors.length + deep.vertexNeighbors.length);
  });
});
