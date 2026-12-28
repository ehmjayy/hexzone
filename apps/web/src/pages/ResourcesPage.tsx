import { type FormEvent, type MouseEvent, useEffect, useMemo, useState } from "react";
import {
  bounds,
  format,
  fromInt,
  fromLatLon,
  isValid,
  normalize,
  toInt,
  toLatLon,
  toXyz,
} from "hexzone";
import tsReadmeMarkdown from "../../../../implementations/ts/README.md?raw";
import pythonReadmeMarkdown from "../../../../implementations/python/README.md?raw";
import vectorsReadmeMarkdown from "../../../../test-vectors/README.md?raw";
import { parseMarkdown } from "../markdownParser.ts";
import { MarkdownView } from "../components/MarkdownView.tsx";
import { parseSearchInput } from "../search.ts";
import { formatArea, formatLength, getZoneInfo, zoneAreaSqMeters, zoneEdgeMeters } from "../zoneInfo.ts";
import {
  GITHUB_BLOB_BASE,
  GITHUB_TREE_BASE,
  RESOURCE_ROUTES,
  buildFullPath,
  type ResourceSectionId,
} from "../routes.ts";

interface ResourcesPageProps {
  section: ResourceSectionId;
  hashAnchor: string;
  baseUrl: string;
  onNavigate: (path: string, hash?: string) => void;
}

const SCALE_NOTES: ReadonlyArray<{ precision: number; scale: string }> = [
  { precision: 1, scale: "Hemisphere quadrant" },
  { precision: 2, scale: "Sub-continent / large country" },
  { precision: 3, scale: "Country / large state" },
  { precision: 4, scale: "Region / small state" },
  { precision: 5, scale: "Large city / metro area" },
  { precision: 6, scale: "Average city / large borough" },
  { precision: 7, scale: "Neighborhood / district" },
  { precision: 8, scale: "Small neighborhood / several blocks" },
  { precision: 9, scale: "City block / large complex" },
  { precision: 10, scale: "Large building" },
  { precision: 11, scale: "House / small building" },
  { precision: 12, scale: "Room / front door / parking spot (everyday max)" },
  { precision: 13, scale: "Sub-meter patch (extended)" },
  { precision: 14, scale: "Textbook / floor tile (extended)" },
  { precision: 15, scale: "Cup / coaster (extended)" },
  { precision: 16, scale: "Fingertip / stamp (uint64 limit)" },
];

const TEST_VECTOR_FILES: ReadonlyArray<{
  name: string;
  kind: string;
  summary: string;
}> = [
  {
    name: "coordinates.json",
    kind: "JSON",
    summary: "from_lat_lon, from_xyz, to_lat_lon, to_xyz across poles, equator, meridians, and p=1..16.",
  },
  {
    name: "geometry.json",
    kind: "JSON",
    summary: "bounds, bounds_xyz, boundary, boundary_xyz, outward CCW winding, and shared-edge symmetry.",
  },
  {
    name: "neighbors.json",
    kind: "JSON",
    summary: "parent, children, edge_neighbors, vertex_neighbors, and all_neighbors across octants & corners.",
  },
  {
    name: "codec.json",
    kind: "JSON",
    summary: "normalize, is_valid, format (5-5-2 + -4), and FR-12 uint64 to_int / from_int.",
  },
  {
    name: "invalid.json",
    kind: "JSON",
    summary: "Out-of-range coordinates, malformed codes, non-strings, and invalid uint64 bounds.",
  },
  {
    name: "verify.mjs",
    kind: "Node.js",
    summary: "Zero-dependency independent spec verifier passing 3,672/3,672 canonical checks.",
  },
  {
    name: "generate.py",
    kind: "Python",
    summary: "Deterministic Python stdlib generator for all five canonical test vector JSON files.",
  },
];

const CONVERTER_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "San Francisco", value: "37.7749, -122.4194" },
  { label: "Tokyo", value: "35.6762, 139.6503" },
  { label: "Null Island", value: "0, 0" },
  { label: "North Pole", value: "90, 0" },
  { label: "Sample uint64", value: "0x270c7e83f96d" },
];

function parseInspectorQuery(rawInput: string, precision: number): {
  code: string | null;
  error: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { code: null, error: "Enter a Hexzone code, lat/lon coordinates, or a uint64 ID." };
  }

  // Support uint64 hex (`0x...`) or decimal integer (`>= 1`) when explicitly formatted as 0x or > 16 digits/non-octant
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    try {
      const code = fromInt(BigInt(trimmed));
      return { code, error: null };
    } catch (err) {
      return {
        code: null,
        error: err instanceof Error ? err.message : "Invalid uint64 Hexzone ID.",
      };
    }
  }

  const parsed = parseSearchInput(trimmed);
  if (parsed.kind === "hexzone") {
    return { code: parsed.canonical, error: null };
  }
  if (parsed.kind === "latlon") {
    try {
      return { code: fromLatLon(parsed.lat, parsed.lon, precision), error: null };
    } catch (err) {
      return {
        code: null,
        error: err instanceof Error ? err.message : "Invalid coordinates.",
      };
    }
  }
  if (parsed.kind === "error") {
    return { code: null, error: parsed.message };
  }

  // Also check pure decimal integer > 8 (e.g., uint64 ID in decimal)
  if (/^\d+$/.test(trimmed)) {
    try {
      return { code: fromInt(BigInt(trimmed)), error: null };
    } catch (err) {
      return {
        code: null,
        error: err instanceof Error ? err.message : "Invalid Hexzone code or uint64 ID.",
      };
    }
  }

  return {
    code: null,
    error: `Could not parse "${trimmed}" as a Hexzone code, lat/lon pair, or 0x uint64 ID.`,
  };
}

function CodeConverterWidget({
  baseUrl,
  onNavigate,
}: {
  baseUrl: string;
  onNavigate: (path: string, hash?: string) => void;
}) {
  const [query, setQuery] = useState("37.7749, -122.4194");
  const [precision, setPrecision] = useState(12);
  const [activeCode, setActiveCode] = useState(() => fromLatLon(37.7749, -122.4194, 12));
  const [error, setError] = useState<string | null>(null);

  const runConversion = (nextQuery: string, nextPrecision: number) => {
    const res = parseInspectorQuery(nextQuery, nextPrecision);
    if (res.error || !res.code) {
      setError(res.error ?? "Invalid input.");
      return;
    }
    setError(null);
    setActiveCode(res.code);
  };

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    runConversion(query, precision);
  };

  const details = useMemo(() => {
    const canonical = normalize(activeCode);
    const info = getZoneInfo(canonical);
    const xyz = toXyz(canonical);
    const corners = bounds(canonical);
    const intVal = canonical.length <= 16 ? toInt(canonical) : null;
    const valid = isValid(canonical);
    return { info, xyz, corners, intVal, valid };
  }, [activeCode]);

  const mapHash = `code=${details.info.canonical}&proj=globe${
    details.info.precision > 12 ? `&p=${details.info.precision}` : ""
  }`;

  return (
    <section className="tool-card" aria-labelledby="converter-heading">
      <div className="tool-card-header">
        <div>
          <span className="article-badge mono">Live TypeScript SDK</span>
          <h2 id="converter-heading" className="tool-card-title">
            Interactive Code & Coordinate Inspector
          </h2>
          <p className="tool-card-subtitle">
            Powered directly by <code className="md-inline-code mono">implementations/ts</code>:
            runs 100% locally in your browser.
          </p>
        </div>
        <a
          href={`${buildFullPath("/", baseUrl)}#${mapHash}`}
          className="primary-cta-btn"
          onClick={(ev) => {
            if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
            ev.preventDefault();
            onNavigate("/", mapHash);
          }}
        >
          View on Map →
        </a>
      </div>

      <form className="converter-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="converter-input mono"
          value={query}
          aria-label="Hexzone code, latitude and longitude, or uint64 ID"
          placeholder="e.g. 37.7749, -122.4194 or 1a4c9-e2b70-f3 or 0x..."
          onChange={(ev) => setQuery(ev.target.value)}
        />
        <label className="converter-precision">
          <span className="control-label">Precision</span>
          <select
            className="precision-select"
            value={precision}
            aria-label="Target encoding precision for lat/lon inputs"
            onChange={(ev) => {
              const p = Number(ev.target.value);
              setPrecision(p);
              const parsed = parseSearchInput(query);
              if (parsed.kind === "latlon") {
                runConversion(query, p);
              }
            }}
          >
            {Array.from({ length: 16 }, (_, idx) => idx + 1).map((p) => (
              <option key={p} value={p}>
                p={p}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="search-submit-btn">
          Inspect
        </button>
      </form>

      <div className="converter-presets" role="group" aria-label="Example inputs">
        {CONVERTER_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="preset-chip"
            onClick={() => {
              setQuery(preset.value);
              runConversion(preset.value, precision);
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="search-feedback search-error" role="alert">
          {error}
        </div>
      )}

      <div className="converter-grid">
        <div className="converter-stat">
          <span className="converter-label">Human-readable (△ 5-5-2)</span>
          <span className="converter-value mono">{format(details.info.canonical)}</span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">Canonical</span>
          <span className="converter-value mono">{details.info.canonical}</span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">URI (hexzone:)</span>
          <span className="converter-value mono">{details.info.uri}</span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">uint64 ID (FR-12)</span>
          <span className="converter-value mono">
            {details.intVal !== null
              ? `${details.info.intHex} (${details.intVal.toString()})`
              : "N/A (p > 16)"}
          </span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">Centroid (lat, lon)</span>
          <span className="converter-value mono">
            {details.info.centroid[0].toFixed(6)}, {details.info.centroid[1].toFixed(6)}
          </span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">Unit Sphere (x, y, z)</span>
          <span className="converter-value mono">
            {details.xyz.map((v) => v.toFixed(6)).join(", ")}
          </span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">Approx. Earth Scale</span>
          <span className="converter-value mono">
            p={details.info.precision} · {details.info.areaLabel} · ~{details.info.edgeLabel}
          </span>
        </div>
      </div>

      <div className="converter-subgrid">
        <div className="converter-subbox">
          <div className="section-label">Corner Vertices (CCW from apex)</div>
          <ul className="converter-list mono">
            {details.corners.map(([lat, lon], idx) => (
              <li key={idx}>
                v{idx}: {lat.toFixed(6)}°, {lon.toFixed(6)}°
              </li>
            ))}
          </ul>
        </div>
        <div className="converter-subbox">
          <div className="section-label">Edge Neighbors (W / E / B)</div>
          <div className="converter-neighbor-row">
            {(["W", "E", "B"] as const).map((dir, idx) => {
              const code = details.info.edgeNeighbors[idx];
              return (
                <button
                  key={dir}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    const formatted = format(code);
                    setQuery(formatted);
                    setError(null);
                    setActiveCode(code);
                  }}
                >
                  <span className="chip-dir">{dir}</span>
                  <span className="mono">{format(code)}</span>
                </button>
              );
            })}
          </div>
          <div className="converter-parent-note mono">
            Parent: {details.info.parent ? format(details.info.parent) : "None (octant root)"} ·
            Valid: {String(details.valid)}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ResourcesPage({
  section,
  hashAnchor,
  baseUrl,
  onNavigate,
}: ResourcesPageProps) {
  const activeRoute = RESOURCE_ROUTES.find((r) => r.id === section) ?? RESOURCE_ROUTES[0];

  const markdownSource = useMemo(() => {
    if (section === "ts") return parseMarkdown(tsReadmeMarkdown);
    if (section === "python") return parseMarkdown(pythonReadmeMarkdown);
    if (section === "test-vectors") return parseMarkdown(vectorsReadmeMarkdown);
    return null;
  }, [section]);

  useEffect(() => {
    if (!hashAnchor) {
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    const timer = window.requestAnimationFrame(() => {
      const target = document.getElementById(hashAnchor);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    return () => window.cancelAnimationFrame(timer);
  }, [section, hashAnchor]);

  const handleNavClick = (ev: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) {
      return;
    }
    ev.preventDefault();
    onNavigate(path);
  };

  return (
    <main className="page-shell">
      <div className="page-layout page-layout-resources">
        <aside className="page-sidebar" aria-label="Resources navigation">
          <div className="sidebar-section">
            <div className="sidebar-kicker">Resources</div>
            <nav className="sidebar-nav">
              {RESOURCE_ROUTES.map((item) => {
                const active = item.id === section;
                return (
                  <a
                    key={item.id}
                    href={buildFullPath(item.path, baseUrl)}
                    className={`sidebar-link${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={(ev) => handleNavClick(ev, item.path)}
                  >
                    <span className="sidebar-link-title">{item.shortTitle}</span>
                    <span className="sidebar-badge mono">{item.badge}</span>
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="sidebar-cta-card">
            <div className="sidebar-cta-title">Normative Spec</div>
            <p className="sidebar-cta-text">
              Read the v0.1.0 math formulas, Collignon projection, and neighbor rules.
            </p>
            <a
              href={buildFullPath("/docs/spec", baseUrl)}
              className="sidebar-cta-btn"
              onClick={(ev) => handleNavClick(ev, "/docs/spec")}
            >
              Read SPEC.md →
            </a>
          </div>
        </aside>

        <div className="page-article">
          {section === "overview" ? (
            <div className="resources-overview">
              <header className="resources-hero">
                <div className="article-breadcrumbs">
                  <span className="article-badge mono">v0.1.0</span>
                  <span className="article-repo-path">Implementations, Tools & Test Vectors</span>
                </div>
                <h1 className="resources-h1">Hexzone Resources & Implementations</h1>
                <p className="resources-lead">
                  Everything needed to integrate, test, or implement the Hexzone base-16
                  spherical coordinate system in your own stack: zero-dependency SDKs, canonical
                  JSON test vectors, and live inspection tools.
                </p>
              </header>

              <div className="resource-card-grid">
                <a
                  href={buildFullPath("/resources/ts", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/ts")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">TypeScript SDK</span>
                    <span className="sidebar-badge mono">Zero-dep</span>
                  </div>
                  <p className="resource-card-desc">
                    Browser-safe TypeScript implementation with <code>BigInt</code> FR-12 packing,
                    iterative neighbor walks, and erasable syntax.
                  </p>
                  <span className="resource-card-link mono">implementations/ts →</span>
                </a>

                <a
                  href={buildFullPath("/resources/python", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/python")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">Python Reference</span>
                    <span className="sidebar-badge mono">39/39 tests</span>
                  </div>
                  <p className="resource-card-desc">
                    Zero-dependency Python 3.10+ stdlib reference implementation validating the
                    complete v0.1.0 specification.
                  </p>
                  <span className="resource-card-link mono">implementations/python →</span>
                </a>

                <a
                  href={buildFullPath("/resources/test-vectors", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/test-vectors")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">Canonical Test Vectors</span>
                    <span className="sidebar-badge mono">3,672 checks</span>
                  </div>
                  <p className="resource-card-desc">
                    Schema 1.0 language-agnostic JSON vectors plus independent Node.js cross-language
                    verifier (<code>verify.mjs</code>).
                  </p>
                  <span className="resource-card-link mono">test-vectors/ →</span>
                </a>

                <a
                  href={buildFullPath("/docs/spec", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/docs/spec")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">Formal Specification</span>
                    <span className="sidebar-badge mono">SPEC v0.1.0</span>
                  </div>
                  <p className="resource-card-desc">
                    Closed-form forward/inverse equations, boundary tie-breaking, CCW winding, and
                    floating-point tolerances.
                  </p>
                  <span className="resource-card-link mono">SPEC.md →</span>
                </a>
              </div>

              <CodeConverterWidget baseUrl={baseUrl} onNavigate={onNavigate} />

              <section className="tool-card" aria-labelledby="scale-table-heading">
                <div className="tool-card-header">
                  <div>
                    <span className="article-badge mono">R = 6,371.0088 km</span>
                    <h2 id="scale-table-heading" className="tool-card-title">
                      Earth Precision & Granularity Reference
                    </h2>
                    <p className="tool-card-subtitle">
                      Each appended hexadecimal digit divides zone area by 16× and edge length by
                      ~4×. Precision 12 is recommended for everyday Earth addressing; 1–16 fit in an
                      unsigned 64-bit integer.
                    </p>
                  </div>
                </div>

                <div className="md-table-wrap">
                  <table className="md-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: "right" }}>Precision</th>
                        <th style={{ textAlign: "right" }}>Approx. Area</th>
                        <th style={{ textAlign: "right" }}>Approx. Edge</th>
                        <th>Typical Scale</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SCALE_NOTES.map((row) => (
                        <tr key={row.precision}>
                          <td className="mono" style={{ textAlign: "right" }}>
                            {row.precision}
                          </td>
                          <td className="mono" style={{ textAlign: "right" }}>
                            {formatArea(zoneAreaSqMeters(row.precision))}
                          </td>
                          <td className="mono" style={{ textAlign: "right" }}>
                            ~{formatLength(zoneEdgeMeters(row.precision))}
                          </td>
                          <td>{row.scale}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : (
            <>
              <div className="article-meta-bar">
                <div className="article-breadcrumbs">
                  <span className="article-badge mono">{activeRoute.badge}</span>
                  <span className="article-repo-path mono">{activeRoute.repoPath}</span>
                </div>
                <a
                  href={`${GITHUB_TREE_BASE}/${
                    activeRoute.repoPath?.replace(/\/README\.md$/, "") ?? ""
                  }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="article-source-link"
                >
                  Browse on GitHub ↗
                </a>
              </div>

              {section === "test-vectors" && (
                <section className="vector-downloads" aria-label="Download canonical test vectors">
                  <div className="vector-downloads-header">
                    <h2 className="vector-downloads-title">Published Vector Artifacts</h2>
                    <span className="vector-downloads-note">
                      Served directly with this site and tracked in Git
                    </span>
                  </div>
                  <div className="vector-file-grid">
                    {TEST_VECTOR_FILES.map((file) => {
                      const localHref = buildFullPath(`/test-vectors/${file.name}`, baseUrl);
                      const ghHref = `${GITHUB_BLOB_BASE}/test-vectors/${file.name}`;
                      return (
                        <div key={file.name} className="vector-file-card">
                          <div className="vector-file-top">
                            <span className="vector-file-name mono">{file.name}</span>
                            <span className="sidebar-badge mono">{file.kind}</span>
                          </div>
                          <p className="vector-file-desc">{file.summary}</p>
                          <div className="vector-file-actions">
                            <a
                              href={localHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="vector-link-btn"
                            >
                              Raw file ↗
                            </a>
                            <a
                              href={ghHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="vector-link-secondary"
                            >
                              GitHub
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {markdownSource && activeRoute.repoPath && (
                <MarkdownView
                  blocks={markdownSource.blocks}
                  sourceRepoPath={activeRoute.repoPath}
                  baseUrl={baseUrl}
                  onNavigate={onNavigate}
                />
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
