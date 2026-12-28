import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFullPath,
  parseAppRoute,
  resolveDocLink,
  routeToPath,
} from "../src/routes.ts";

describe("parseAppRoute and buildFullPath", () => {
  it("parses root and documentation routes with optional base path", () => {
    assert.deepEqual(parseAppRoute("/"), { page: "explorer" });
    assert.deepEqual(parseAppRoute("/docs"), { page: "docs", docId: "concepts" });
    assert.deepEqual(parseAppRoute("/docs/concepts"), { page: "docs", docId: "concepts" });
    assert.deepEqual(parseAppRoute("/docs/spec"), { page: "docs", docId: "spec" });
    assert.deepEqual(parseAppRoute("/docs/comparisons/"), { page: "docs", docId: "comparisons" });
    assert.deepEqual(parseAppRoute("/docs/requirements"), { page: "docs", docId: "requirements" });

    assert.deepEqual(parseAppRoute("/hexzone/", "/hexzone/"), { page: "explorer" });
    assert.deepEqual(parseAppRoute("/hexzone/docs/spec", "/hexzone/"), {
      page: "docs",
      docId: "spec",
    });
    assert.deepEqual(parseAppRoute("/hexzone/resources/ts", "/hexzone/"), {
      page: "resources",
      section: "ts",
    });
  });

  it("parses resource routes and builds full paths cleanly", () => {
    assert.deepEqual(parseAppRoute("/resources"), { page: "resources", section: "overview" });
    assert.deepEqual(parseAppRoute("/resources/ts"), { page: "resources", section: "ts" });
    assert.deepEqual(parseAppRoute("/resources/python"), { page: "resources", section: "python" });
    assert.deepEqual(parseAppRoute("/resources/rust"), { page: "resources", section: "rust" });
    assert.deepEqual(parseAppRoute("/resources/go"), { page: "resources", section: "go" });
    assert.deepEqual(parseAppRoute("/resources/kotlin"), { page: "resources", section: "kotlin" });
    assert.deepEqual(parseAppRoute("/resources/test-vectors"), {
      page: "resources",
      section: "test-vectors",
    });

    assert.equal(routeToPath({ page: "explorer" }), "/");
    assert.equal(routeToPath({ page: "docs", docId: "spec" }), "/docs/spec");
    assert.equal(routeToPath({ page: "resources", section: "python" }), "/resources/python");
    assert.equal(routeToPath({ page: "resources", section: "rust" }), "/resources/rust");
    assert.equal(routeToPath({ page: "resources", section: "go" }), "/resources/go");
    assert.equal(routeToPath({ page: "resources", section: "kotlin" }), "/resources/kotlin");

    assert.equal(buildFullPath("/docs/spec", "/"), "/docs/spec");
    assert.equal(buildFullPath("/", "/hexzone/"), "/hexzone/");
    assert.equal(buildFullPath("/resources/ts", "/hexzone/"), "/hexzone/resources/ts");
  });
});

describe("resolveDocLink", () => {
  it("maps relative repo doc links to internal website routes and anchors", () => {
    assert.deepEqual(resolveDocLink("../SPEC.md#23-sub-triangle-ordering", "docs/CONCEPTS.md"), {
      kind: "internal",
      path: "/docs/spec",
      hash: "23-sub-triangle-ordering",
    });

    assert.deepEqual(resolveDocLink("COMPARISONS.md#4-estimated-granularity-by-character-count", "docs/CONCEPTS.md"), {
      kind: "internal",
      path: "/docs/comparisons",
      hash: "4-estimated-granularity-by-character-count",
    });

    assert.deepEqual(resolveDocLink("implementations/python/README.md", "SPEC.md"), {
      kind: "internal",
      path: "/resources/python",
      hash: "",
    });

    assert.deepEqual(resolveDocLink("implementations/rust/README.md", "SPEC.md"), {
      kind: "internal",
      path: "/resources/rust",
      hash: "",
    });

    assert.deepEqual(resolveDocLink("implementations/go/README.md", "SPEC.md"), {
      kind: "internal",
      path: "/resources/go",
      hash: "",
    });

    assert.deepEqual(resolveDocLink("implementations/kotlin/README.md", "SPEC.md"), {
      kind: "internal",
      path: "/resources/kotlin",
      hash: "",
    });

    assert.deepEqual(resolveDocLink("../test-vectors/README.md", "docs/CONCEPTS.md"), {
      kind: "internal",
      path: "/resources/test-vectors",
      hash: "",
    });
  });

  it("handles same-page anchors and non-doc repo files cleanly", () => {
    assert.deepEqual(resolveDocLink("#41-zone-bounds--boundary-sampling", "SPEC.md"), {
      kind: "anchor",
      hash: "41-zone-bounds--boundary-sampling",
    });

    assert.deepEqual(resolveDocLink("generate.py", "test-vectors/README.md"), {
      kind: "external",
      url: "https://github.com/ehmjayy/hexzone/blob/main/test-vectors/generate.py",
    });

    assert.deepEqual(resolveDocLink("https://example.com/docs", "SPEC.md"), {
      kind: "external",
      url: "https://example.com/docs",
    });
  });
});
