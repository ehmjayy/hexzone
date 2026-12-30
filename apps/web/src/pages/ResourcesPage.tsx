import { type FormEvent, type MouseEvent, useEffect, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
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
import rustReadmeMarkdown from "../../../../implementations/rust/README.md?raw";
import goReadmeMarkdown from "../../../../implementations/go/README.md?raw";
import kotlinReadmeMarkdown from "../../../../implementations/kotlin/README.md?raw";
import vectorsReadmeMarkdown from "../../../../test-vectors/README.md?raw";
import {
  getCachedLocalizedDoc,
  hasLocalizedDoc,
  loadLocalizedDoc,
} from "../docLoader.ts";
import { LOCALE_META, getLocaleDir, type LocaleCode } from "../locale.ts";
import { parseMarkdown } from "../markdownParser.ts";
import { MarkdownView } from "../components/MarkdownView.tsx";
import { parseSearchInput, type SearchErrorCode, type SearchErrorParams } from "../search.ts";
import { formatArea, formatLength, getZoneInfo, zoneAreaSqMeters, zoneEdgeMeters } from "../zoneInfo.ts";
import {
  GITHUB_BLOB_BASE,
  GITHUB_TREE_BASE,
  RESOURCE_ROUTES,
  buildFullPath,
  type ResourceSectionId,
} from "../routes.ts";
import { SPEC_VERSION_TAG } from "../version.ts";

const REGISTRY_LINKS: Partial<Record<ResourceSectionId, { label: string; url: string }>> = {
  ts: { label: "npm", url: "https://www.npmjs.com/package/hexzone" },
  python: { label: "PyPI", url: "https://pypi.org/project/hexzone/" },
  rust: { label: "crates.io", url: "https://crates.io/crates/hexzone" },
  go: { label: "pkg.go.dev", url: "https://pkg.go.dev/github.com/ehmjayy/hexzone/implementations/go/hexzone" },
};

interface ResourcesPageProps {
  section: ResourceSectionId;
  hashAnchor: string;
  baseUrl: string;
  locale: LocaleCode;
  onNavigate: (path: string, hash?: string) => void;
}

const SCALE_PRECISIONS = Array.from({ length: 16 }, (_, idx) => idx + 1);

const TEST_VECTOR_FILES: ReadonlyArray<{
  name:
    | "coordinates.json"
    | "geometry.json"
    | "neighbors.json"
    | "codec.json"
    | "invalid.json"
    | "verify.mjs"
    | "generate.py";
  kind: string;
}> = [
  { name: "coordinates.json", kind: "JSON" },
  { name: "geometry.json", kind: "JSON" },
  { name: "neighbors.json", kind: "JSON" },
  { name: "codec.json", kind: "JSON" },
  { name: "invalid.json", kind: "JSON" },
  { name: "verify.mjs", kind: "Node.js" },
  { name: "generate.py", kind: "Python" },
];

const CONVERTER_PRESETS: ReadonlyArray<{
  labelKey:
    | "resources.converter.presetSanFrancisco"
    | "resources.converter.presetTokyo"
    | "resources.converter.presetNullIsland"
    | "resources.converter.presetNorthPole"
    | "resources.converter.presetSampleInt";
  value: string;
}> = [
  { labelKey: "resources.converter.presetSanFrancisco", value: "37.7749, -122.4194" },
  { labelKey: "resources.converter.presetTokyo", value: "35.6762, 139.6503" },
  { labelKey: "resources.converter.presetNullIsland", value: "0, 0" },
  { labelKey: "resources.converter.presetNorthPole", value: "90, 0" },
  { labelKey: "resources.converter.presetSampleInt", value: "0x270c7e83f96d" },
];

type InspectorError =
  | { kind: "key"; key: "resources.converter.emptyError" | "resources.converter.invalidIntError" | "resources.converter.invalidCoordsError" | "resources.converter.invalidCodeOrIntError" | "resources.converter.unparsedError"; input?: string }
  | { kind: "search"; code: SearchErrorCode; params?: SearchErrorParams }
  | { kind: "raw"; message: string };

function parseInspectorQuery(rawInput: string, precision: number): {
  code: string | null;
  error: InspectorError | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { code: null, error: { kind: "key", key: "resources.converter.emptyError" } };
  }

  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    try {
      const code = fromInt(BigInt(trimmed));
      return { code, error: null };
    } catch (err) {
      return {
        code: null,
        error:
          err instanceof Error && err.message
            ? { kind: "raw", message: err.message }
            : { kind: "key", key: "resources.converter.invalidIntError" },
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
        error:
          err instanceof Error && err.message
            ? { kind: "raw", message: err.message }
            : { kind: "key", key: "resources.converter.invalidCoordsError" },
      };
    }
  }
  if (parsed.kind === "error") {
    return {
      code: null,
      error: { kind: "search", code: parsed.errorCode, params: parsed.errorParams },
    };
  }

  if (/^\d+$/.test(trimmed)) {
    try {
      return { code: fromInt(BigInt(trimmed)), error: null };
    } catch (err) {
      return {
        code: null,
        error:
          err instanceof Error && err.message
            ? { kind: "raw", message: err.message }
            : { kind: "key", key: "resources.converter.invalidCodeOrIntError" },
      };
    }
  }

  return {
    code: null,
    error: { kind: "key", key: "resources.converter.unparsedError", input: trimmed },
  };
}

function CodeConverterWidget({
  baseUrl,
  locale,
  onNavigate,
}: {
  baseUrl: string;
  locale: LocaleCode;
  onNavigate: (path: string, hash?: string) => void;
}) {
  const { t } = useTranslation();
  const intlLocale = LOCALE_META[locale].intlLocale;
  const forwardArrow = getLocaleDir(locale) === "rtl" ? "←" : "→";

  const [query, setQuery] = useState("37.7749, -122.4194");
  const [precision, setPrecision] = useState(12);
  const [activeCode, setActiveCode] = useState(() => fromLatLon(37.7749, -122.4194, 12));
  const [error, setError] = useState<InspectorError | null>(null);

  const runConversion = (nextQuery: string, nextPrecision: number) => {
    const res = parseInspectorQuery(nextQuery, nextPrecision);
    if (res.error || !res.code) {
      setError(res.error ?? { kind: "key", key: "resources.converter.invalidCodeOrIntError" });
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
    const info = getZoneInfo(canonical, intlLocale);
    const xyz = toXyz(canonical);
    const corners = bounds(canonical);
    const intVal = canonical.length <= 16 ? toInt(canonical) : null;
    const valid = isValid(canonical);
    return { info, xyz, corners, intVal, valid };
  }, [activeCode, intlLocale]);

  const errorMessage = error
    ? error.kind === "raw"
      ? error.message
      : error.kind === "search"
        ? t(`searchErrors.${error.code}`, { ...error.params })
        : t(error.key, error.input !== undefined ? { input: error.input } : {})
    : null;

  const mapHash = `code=${details.info.canonical}&proj=globe${
    details.info.precision > 12 ? `&p=${details.info.precision}` : ""
  }`;

  return (
    <section className="tool-card" aria-labelledby="converter-heading">
      <div className="tool-card-header">
        <div>
          <span className="article-badge mono">{t("resources.converter.badge")}</span>
          <h2 id="converter-heading" className="tool-card-title">
            {t("resources.converter.title")}
          </h2>
          <p className="tool-card-subtitle">
            <Trans
              i18nKey="resources.converter.subtitle"
              components={{ code: <code className="md-inline-code mono" /> }}
            />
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
          {t("resources.converter.viewOnMap")} {forwardArrow}
        </a>
      </div>

      <form className="converter-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="converter-input mono"
          dir="ltr"
          value={query}
          aria-label={t("resources.converter.inputAria")}
          placeholder={t("resources.converter.inputPlaceholder")}
          onChange={(ev) => setQuery(ev.target.value)}
        />
        <label className="converter-precision">
          <span className="control-label">{t("common.precision")}</span>
          <select
            className="precision-select"
            value={precision}
            aria-label={t("resources.converter.precisionAria")}
            onChange={(ev) => {
              const p = Number(ev.target.value);
              setPrecision(p);
              const parsed = parseSearchInput(query);
              if (parsed.kind === "latlon") {
                runConversion(query, p);
              }
            }}
          >
            {SCALE_PRECISIONS.map((p) => (
              <option key={p} value={p}>
                p={p}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="search-submit-btn">
          {t("resources.converter.submit")}
        </button>
      </form>

      <div className="converter-presets" role="group" aria-label={t("resources.converter.presetsAria")}>
        {CONVERTER_PRESETS.map((preset) => (
          <button
            key={preset.labelKey}
            type="button"
            className="preset-chip"
            onClick={() => {
              setQuery(preset.value);
              runConversion(preset.value, precision);
            }}
          >
            {t(preset.labelKey)}
          </button>
        ))}
      </div>

      {errorMessage && (
        <div className="search-feedback search-error" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="converter-grid">
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelHuman")}</span>
          <span className="converter-value mono" dir="ltr">{format(details.info.canonical)}</span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelCanonical")}</span>
          <span className="converter-value mono" dir="ltr">{details.info.canonical}</span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelUri")}</span>
          <span className="converter-value mono" dir="ltr">{details.info.uri}</span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelUint64")}</span>
          <span className="converter-value mono" dir="ltr">
            {details.intVal !== null
              ? `${details.info.intHex} (${details.intVal.toString()})`
              : t("resources.converter.notAvailable")}
          </span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelCentroid")}</span>
          <span className="converter-value mono" dir="ltr">
            {details.info.centroid[0].toFixed(6)}, {details.info.centroid[1].toFixed(6)}
          </span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelUnitSphere")}</span>
          <span className="converter-value mono" dir="ltr">
            {details.xyz.map((v) => v.toFixed(6)).join(", ")}
          </span>
        </div>
        <div className="converter-stat">
          <span className="converter-label">{t("resources.converter.labelEarthScale")}</span>
          <span className="converter-value mono">
            p={details.info.precision} · {details.info.areaLabel} · ~{details.info.edgeLabel}
          </span>
        </div>
      </div>

      <div className="converter-subgrid">
        <div className="converter-subbox">
          <div className="section-label">{t("resources.converter.cornerVertices")}</div>
          <ul className="converter-list mono" dir="ltr">
            {details.corners.map(([lat, lon], idx) => (
              <li key={idx}>
                v{idx}: {lat.toFixed(6)}°, {lon.toFixed(6)}°
              </li>
            ))}
          </ul>
        </div>
        <div className="converter-subbox">
          <div className="section-label">{t("resources.converter.edgeNeighbors")}</div>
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
                  <span className="mono" dir="ltr">{format(code)}</span>
                </button>
              );
            })}
          </div>
          <div className="converter-parent-note mono">
            {t("resources.converter.parentNote", {
              parent: details.info.parent
                ? format(details.info.parent)
                : t("resources.converter.noneOctantRoot"),
              valid: String(details.valid),
            })}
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
  locale,
  onNavigate,
}: ResourcesPageProps) {
  const { t } = useTranslation();
  const intlLocale = LOCALE_META[locale].intlLocale;
  const forwardArrow = getLocaleDir(locale) === "rtl" ? "←" : "→";
  const activeRoute = RESOURCE_ROUTES.find((r) => r.id === section) ?? RESOURCE_ROUTES[0];

  const docKey = section === "overview" ? null : section;
  const isLocalizedAvailable = docKey !== null && hasLocalizedDoc(locale, docKey);
  const [localizedMarkdown, setLocalizedMarkdown] = useState<string | null>(() =>
    docKey ? getCachedLocalizedDoc(locale, docKey) : null,
  );

  useEffect(() => {
    if (!docKey || !isLocalizedAvailable) {
      setLocalizedMarkdown(null);
      return;
    }
    const cached = getCachedLocalizedDoc(locale, docKey);
    if (cached !== null) {
      setLocalizedMarkdown(cached);
      return;
    }
    let cancelled = false;
    void loadLocalizedDoc(locale, docKey).then((content) => {
      if (!cancelled) {
        setLocalizedMarkdown(content);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [locale, docKey, isLocalizedAvailable]);

  const showingTranslation = locale !== "en" && docKey !== null && localizedMarkdown !== null;
  const contentLang = showingTranslation ? locale : "en";
  const contentDir = showingTranslation ? getLocaleDir(locale) : "ltr";

  const markdownSource = useMemo(() => {
    if (section === "overview") return null;
    if (showingTranslation) return parseMarkdown(localizedMarkdown);
    if (section === "ts") return parseMarkdown(tsReadmeMarkdown);
    if (section === "python") return parseMarkdown(pythonReadmeMarkdown);
    if (section === "rust") return parseMarkdown(rustReadmeMarkdown);
    if (section === "go") return parseMarkdown(goReadmeMarkdown);
    if (section === "kotlin") return parseMarkdown(kotlinReadmeMarkdown);
    if (section === "test-vectors") return parseMarkdown(vectorsReadmeMarkdown);
    return null;
  }, [section, showingTranslation, localizedMarkdown]);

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
  }, [section, hashAnchor, markdownSource]);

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
        <aside className="page-sidebar" aria-label={t("resources.navAria")}>
          <div className="sidebar-section">
            <div className="sidebar-kicker">{t("resources.kicker")}</div>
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
                    <span className="sidebar-link-title">
                      {t(`resources.items.${item.id}.shortTitle`)}
                    </span>
                    <span className="sidebar-badge mono">
                      {t(`resources.items.${item.id}.badge`)}
                    </span>
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="sidebar-cta-card">
            <div className="sidebar-cta-title">{t("resources.ctaTitle")}</div>
            <p className="sidebar-cta-text">{t("resources.ctaBody")}</p>
            <a
              href={buildFullPath("/docs/spec", baseUrl)}
              className="sidebar-cta-btn"
              onClick={(ev) => handleNavClick(ev, "/docs/spec")}
            >
              {t("resources.ctaButton")} {forwardArrow}
            </a>
          </div>
        </aside>

        <div className="page-article">
          {section === "overview" ? (
            <div className="resources-overview">
              <header className="resources-hero">
                <div className="article-breadcrumbs">
                  <span className="article-badge mono">{SPEC_VERSION_TAG}</span>
                  <span className="article-repo-path">{t("resources.heroPath")}</span>
                </div>
                <h1 className="resources-h1">{t("resources.heroTitle")}</h1>
                <p className="resources-lead">{t("resources.heroLead")}</p>
              </header>

              <div className="resource-card-grid">
                <a
                  href={buildFullPath("/resources/ts", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/ts")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.tsTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.tsBadge")}</span>
                  </div>
                  <p className="resource-card-desc">
                    <Trans i18nKey="resources.cards.tsDesc" components={{ code: <code /> }} />
                  </p>
                  <span className="resource-card-link mono" dir="ltr">
                    implementations/ts →
                  </span>
                </a>

                <a
                  href={buildFullPath("/resources/python", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/python")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.pythonTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.pythonBadge")}</span>
                  </div>
                  <p className="resource-card-desc">{t("resources.cards.pythonDesc")}</p>
                  <span className="resource-card-link mono" dir="ltr">
                    implementations/python →
                  </span>
                </a>

                <a
                  href={buildFullPath("/resources/rust", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/rust")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.rustTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.rustBadge")}</span>
                  </div>
                  <p className="resource-card-desc">
                    <Trans i18nKey="resources.cards.rustDesc" components={{ code: <code /> }} />
                  </p>
                  <span className="resource-card-link mono" dir="ltr">
                    implementations/rust →
                  </span>
                </a>

                <a
                  href={buildFullPath("/resources/go", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/go")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.goTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.goBadge")}</span>
                  </div>
                  <p className="resource-card-desc">
                    <Trans i18nKey="resources.cards.goDesc" components={{ code: <code /> }} />
                  </p>
                  <span className="resource-card-link mono" dir="ltr">
                    implementations/go →
                  </span>
                </a>

                <a
                  href={buildFullPath("/resources/kotlin", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/kotlin")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.kotlinTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.kotlinBadge")}</span>
                  </div>
                  <p className="resource-card-desc">
                    <Trans i18nKey="resources.cards.kotlinDesc" components={{ code: <code /> }} />
                  </p>
                  <span className="resource-card-link mono" dir="ltr">
                    implementations/kotlin →
                  </span>
                </a>

                <a
                  href={buildFullPath("/resources/test-vectors", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/resources/test-vectors")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.vectorsTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.vectorsBadge")}</span>
                  </div>
                  <p className="resource-card-desc">
                    <Trans i18nKey="resources.cards.vectorsDesc" components={{ code: <code /> }} />
                  </p>
                  <span className="resource-card-link mono" dir="ltr">
                    test-vectors/ →
                  </span>
                </a>

                <a
                  href={buildFullPath("/docs/spec", baseUrl)}
                  className="resource-card"
                  onClick={(ev) => handleNavClick(ev, "/docs/spec")}
                >
                  <div className="resource-card-top">
                    <span className="resource-card-title">{t("resources.cards.specTitle")}</span>
                    <span className="sidebar-badge mono">{t("resources.cards.specBadge")}</span>
                  </div>
                  <p className="resource-card-desc">{t("resources.cards.specDesc")}</p>
                  <span className="resource-card-link mono" dir="ltr">
                    SPEC.md →
                  </span>
                </a>
              </div>

              <CodeConverterWidget baseUrl={baseUrl} locale={locale} onNavigate={onNavigate} />

              <section className="tool-card" aria-labelledby="scale-table-heading">
                <div className="tool-card-header">
                  <div>
                    <span className="article-badge mono" dir="ltr">R = 6,371.0088 km</span>
                    <h2 id="scale-table-heading" className="tool-card-title">
                      {t("resources.scaleTable.title")}
                    </h2>
                    <p className="tool-card-subtitle">{t("resources.scaleTable.subtitle")}</p>
                  </div>
                </div>

                <div className="md-table-wrap">
                  <table className="md-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: "end" }}>{t("resources.scaleTable.colPrecision")}</th>
                        <th style={{ textAlign: "end" }}>{t("resources.scaleTable.colArea")}</th>
                        <th style={{ textAlign: "end" }}>{t("resources.scaleTable.colEdge")}</th>
                        <th>{t("resources.scaleTable.colScale")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SCALE_PRECISIONS.map((precision) => (
                        <tr key={precision}>
                          <td className="mono" style={{ textAlign: "end" }}>
                            {precision}
                          </td>
                          <td className="mono" style={{ textAlign: "end" }} dir="ltr">
                            {formatArea(zoneAreaSqMeters(precision), intlLocale)}
                          </td>
                          <td className="mono" style={{ textAlign: "end" }} dir="ltr">
                            ~{formatLength(zoneEdgeMeters(precision), intlLocale)}
                          </td>
                          <td>{t(`resources.scaleTable.notes.${precision}` as `resources.scaleTable.notes.1`)}</td>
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
                  <span className="article-badge mono">
                    {t(`resources.items.${activeRoute.id}.badge`)}
                  </span>
                  <span className="article-repo-path mono">{activeRoute.repoPath}</span>
                </div>
                <div className="article-meta-links">
                  {REGISTRY_LINKS[section] && (
                    <a
                      href={REGISTRY_LINKS[section]!.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="article-source-link"
                      dir="ltr"
                    >
                      {REGISTRY_LINKS[section]!.label} ↗
                    </a>
                  )}
                  <a
                    href={`${GITHUB_TREE_BASE}/${
                      activeRoute.repoPath?.replace(/\/README\.md$/, "") ?? ""
                    }`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="article-source-link"
                  >
                    {t("resources.browseOnGithub")}
                  </a>
                </div>
              </div>

              {section === "test-vectors" && (
                <section className="vector-downloads" aria-label={t("resources.vectors.aria")}>
                  <div className="vector-downloads-header">
                    <h2 className="vector-downloads-title">{t("resources.vectors.title")}</h2>
                    <span className="vector-downloads-note">{t("resources.vectors.note")}</span>
                  </div>
                  <div className="vector-file-grid">
                    {TEST_VECTOR_FILES.map((file) => {
                      const localHref = buildFullPath(`/test-vectors/${file.name}`, baseUrl);
                      const ghHref = `${GITHUB_BLOB_BASE}/test-vectors/${file.name}`;
                      return (
                        <div key={file.name} className="vector-file-card">
                          <div className="vector-file-top">
                            <span className="vector-file-name mono" dir="ltr">{file.name}</span>
                            <span className="sidebar-badge mono">{file.kind}</span>
                          </div>
                          <p className="vector-file-desc">
                            {t(`resources.vectors.files.${file.name}`)}
                          </p>
                          <div className="vector-file-actions">
                            <a
                              href={localHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="vector-link-btn"
                            >
                              {t("resources.vectors.rawFile")}
                            </a>
                            <a
                              href={ghHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="vector-link-secondary"
                            >
                              {t("resources.vectors.github")}
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {markdownSource && activeRoute.repoPath && (
                <>
                  {locale !== "en" && (
                    <div className="doc-locale-notice" role="note">
                      {showingTranslation
                        ? t("common.translatedDocNotice")
                        : t("common.englishOnlyNotice")}
                    </div>
                  )}
                  <div lang={contentLang} dir={contentDir}>
                    <MarkdownView
                      blocks={markdownSource.blocks}
                      sourceRepoPath={activeRoute.repoPath}
                      baseUrl={baseUrl}
                      onNavigate={onNavigate}
                    />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
