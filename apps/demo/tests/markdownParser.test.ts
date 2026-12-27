import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseMarkdown, slugifyHeading } from "../src/markdownParser.ts";

describe("slugifyHeading", () => {
  it("matches GitHub heading anchor slugification", () => {
    assert.equal(slugifyHeading("2.3 Sub-Triangle Ordering"), "23-sub-triangle-ordering");
    assert.equal(
      slugifyHeading("4.1 Zone Bounds & Boundary Sampling"),
      "41-zone-bounds--boundary-sampling",
    );
    assert.equal(
      slugifyHeading("4. Estimated Granularity by Character Count"),
      "4-estimated-granularity-by-character-count",
    );
  });
});

describe("parseMarkdown", () => {
  it("parses headings, TOC, code blocks, blockquotes, lists, and tables", () => {
    const sample = [
      "# Hexzone Spec",
      "",
      "> **Status:** v0.1.0 with [link](REQUIREMENTS.md) and `from_lat_lon`.",
      "",
      "## 2.1 Octants",
      "",
      "| Octant | Range |",
      "| --- | ---: |",
      "| `1` | `[-180, -90)` |",
      "",
      "- Item one with **bold** and *italic*",
      "- Item two with $R^2$ math",
      "",
      "```python",
      "code = hexzone.from_lat_lon(0, 0, 4)",
      "```",
    ].join("\n");

    const parsed = parseMarkdown(sample);
    assert.equal(parsed.title, "Hexzone Spec");
    assert.equal(parsed.toc.length, 2);
    assert.equal(parsed.toc[1]?.id, "21-octants");

    assert.equal(parsed.blocks[0]?.type, "heading");
    assert.equal(parsed.blocks[1]?.type, "blockquote");
    assert.equal(parsed.blocks[2]?.type, "heading");
    assert.equal(parsed.blocks[3]?.type, "table");
    assert.equal(parsed.blocks[4]?.type, "list");
    assert.equal(parsed.blocks[5]?.type, "code");
  });

  it("does not split snake_case identifiers on underscores", () => {
    const parsed = parseMarkdown("Call `from_lat_lon` or vertex_neighbors(code) cleanly.");
    const para = parsed.blocks[0];
    assert.equal(para?.type, "paragraph");
    if (para?.type === "paragraph") {
      assert.ok(para.children.every((n) => n.type !== "em"));
    }
  });

  it("strips HTML comments in prose while keeping them inside inline code", () => {
    const parsed = parseMarkdown(
      "# Hexzone Specification (v0.1.0) <!-- x-release-please-version -->\n\nUse `<!-- ok -->` literally.",
    );
    const heading = parsed.blocks[0];
    assert.equal(heading?.type, "heading");
    if (heading?.type === "heading") {
      assert.equal(heading.text, "Hexzone Specification (v0.1.0)");
      assert.equal(heading.id, "hexzone-specification-v010");
    }
    const para = parsed.blocks[1];
    assert.equal(para?.type, "paragraph");
    if (para?.type === "paragraph") {
      assert.deepEqual(para.children[1], { type: "code", value: "<!-- ok -->" });
    }
  });
});
