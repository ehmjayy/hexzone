import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseHashState,
  serializeHashState,
  zoomForPrecision,
} from "../src/urlState.ts";

describe("parseHashState and serializeHashState", () => {
  it("round-trips valid states with and without precision lock", () => {
    const withLock = { code: "1a4c9e2", proj: "mercator" as const, p: 9 };
    const hash1 = serializeHashState(withLock);
    assert.equal(hash1, "#code=1a4c9e2&proj=mercator&p=9");
    assert.deepEqual(parseHashState(hash1), withLock);

    const withoutLock = { code: "2b3", proj: "globe" as const, p: null };
    const hash2 = serializeHashState(withoutLock);
    assert.equal(hash2, "#code=2b3&proj=globe");
    assert.deepEqual(parseHashState(hash2), withoutLock);

    const noCode = { code: null, proj: "mercator" as const, p: null };
    const hash3 = serializeHashState(noCode);
    assert.equal(hash3, "#proj=mercator");
    assert.deepEqual(parseHashState(hash3), noCode);
  });

  it("normalizes uppercase and formatted codes in hashes", () => {
    assert.deepEqual(parseHashState("#code=1A4C9-E2&proj=globe"), {
      code: "1a4c9e2",
      proj: "globe",
      p: null,
    });
    assert.equal(
      serializeHashState({ code: "1A4C9-E2", proj: "globe" }),
      "#code=1a4c9e2&proj=globe",
    );
    assert.deepEqual(parseHashState("#code=hexzone:1A4C9-E2&proj=globe"), {
      code: "1a4c9e2",
      proj: "globe",
      p: null,
    });
    assert.equal(
      serializeHashState({ code: "HEXZONE:1A4C9-E2", proj: "globe" }),
      "#code=1a4c9e2&proj=globe",
    );
  });

  it("ignores invalid hash parameters safely without throwing", () => {
    assert.deepEqual(parseHashState(""), { code: null, proj: "globe", p: null });
    assert.deepEqual(parseHashState("#"), { code: null, proj: "globe", p: null });
    assert.deepEqual(
      parseHashState("#code=9zzz&proj=orthographic&p=99"),
      { code: null, proj: "globe", p: null },
    );
    assert.deepEqual(
      parseHashState("#code=0&proj=2d&p=0"),
      { code: null, proj: "globe", p: null },
    );
    assert.deepEqual(
      parseHashState("#code=1a&p=4.5"),
      { code: "1a", proj: "globe", p: null },
    );
    assert.deepEqual(
      parseHashState("#code=1a&p=-3"),
      { code: "1a", proj: "globe", p: null },
    );
    assert.deepEqual(
      parseHashState("#code=1a&p=16"),
      { code: "1a", proj: "globe", p: 16 },
    );
    assert.deepEqual(
      parseHashState("#code=1a&p=17"),
      { code: "1a", proj: "globe", p: null },
    );
  });
});

describe("zoomForPrecision", () => {
  it("returns sensible monotonically non-decreasing zoom targets", () => {
    assert.equal(zoomForPrecision(1), 1.5);
    let prev = zoomForPrecision(1);
    for (let p = 2; p <= 16; p++) {
      const z = zoomForPrecision(p);
      assert.ok(z >= prev && z <= 22, `p=${p} zoom=${z}`);
      prev = z;
    }
    assert.equal(zoomForPrecision(12), 22);
    assert.equal(zoomForPrecision(16), 22);
  });
});
