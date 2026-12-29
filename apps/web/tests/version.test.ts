import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { STATIC_ROUTE_META } from "../src/routes.ts";
import { SPEC_VERSION, SPEC_VERSION_TAG } from "../src/version.ts";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, "../../..");

const SEMVER_PATTERN =
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

describe("spec version parity", () => {
  it("keeps version.txt aligned with SPEC.md", () => {
    const versionTxt = fs.readFileSync(path.join(REPO_ROOT, "version.txt"), "utf-8").trim();
    const specMd = fs.readFileSync(path.join(REPO_ROOT, "SPEC.md"), "utf-8");

    assert.match(versionTxt, SEMVER_PATTERN, "version.txt must contain a valid SemVer string");

    const headingMatch = specMd.match(/^# Hexzone Specification \(v([^)\s]+)\)/m);
    assert.ok(headingMatch, "SPEC.md heading must include (v<version>)");
    assert.equal(headingMatch[1], versionTxt, "SPEC.md heading version must match version.txt");

    const tableMatch = specMd.match(/^\| \*\*Version\*\* \| v([^\s|]+)/m);
    assert.ok(tableMatch, "SPEC.md metadata table must include a Version row");
    assert.equal(tableMatch[1], versionTxt, "SPEC.md metadata table version must match version.txt");

    const markedLines = specMd
      .split(/\r?\n/)
      .filter((line) => line.includes("<!-- x-release-please-version -->"));
    assert.ok(markedLines.length >= 2, "SPEC.md must retain x-release-please-version markers");
    for (const line of markedLines) {
      assert.ok(
        line.includes(`v${versionTxt}`),
        `SPEC.md release-please marker line must contain v${versionTxt}: ${line}`,
      );
    }
  });

  it("uses matching placeholders when Vite define is absent", () => {
    assert.equal(SPEC_VERSION, "%HEXZONE_SPEC_VERSION%");
    assert.equal(SPEC_VERSION_TAG, "%HEXZONE_SPEC_VERSION_TAG%");

    const specRoute = STATIC_ROUTE_META.find((meta) => meta.path === "/docs/spec");
    assert.ok(specRoute, "STATIC_ROUTE_META must contain /docs/spec");
    assert.ok(specRoute.title.includes("%HEXZONE_SPEC_VERSION_TAG%"));
    assert.ok(specRoute.description.includes("%HEXZONE_SPEC_VERSION_TAG%"));
    assert.ok(!specRoute.title.includes("v%HEXZONE_SPEC_VERSION%"));
    assert.ok(!specRoute.description.includes("v%HEXZONE_SPEC_VERSION%"));
  });
});
