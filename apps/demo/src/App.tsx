import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { edgeNeighbors, format, fromLatLon, toLatLon, vertexNeighbors } from "hexzone";
import {
  zonesToFeatureCollection,
  zonesToLabelCollection,
  type GeoJsonFeature,
  type GeoJsonFeatureCollection,
  type GeoJsonPoint,
  type GeoJsonPolygon,
  type ProjectionMode,
  type ZoneFeatureProperties,
  type ZoneLabelProperties,
} from "./hexzoneGeoJson.ts";
import {
  DEFAULT_MAX_CELLS,
  MAX_PRECISION,
  MIN_PRECISION,
  autoPrecisionForZoom,
  computeViewportGrid,
} from "./viewportGrid.ts";
import {
  OPENFREEMAP_FONT_STACK,
  OPENFREEMAP_POSITRON_STYLE,
  createFallbackStyle,
} from "./mapStyle.ts";

const GRID_SOURCE_ID = "hexzone-grid";
const HIGHLIGHT_SOURCE_ID = "hexzone-highlight";
const LABEL_SOURCE_ID = "hexzone-labels";

const GRID_FILL_LAYER_ID = "hexzone-grid-fill";
const GRID_LINE_LAYER_ID = "hexzone-grid-line";
const HIGHLIGHT_FILL_LAYER_ID = "hexzone-highlight-fill";
const HIGHLIGHT_LINE_LAYER_ID = "hexzone-highlight-line";
const LABEL_LAYER_ID = "hexzone-labels-text";

const EMPTY_POLYGONS: GeoJsonFeatureCollection<GeoJsonPolygon, ZoneFeatureProperties> = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_POINTS: GeoJsonFeatureCollection<GeoJsonPoint, ZoneLabelProperties> = {
  type: "FeatureCollection",
  features: [],
};

const STYLE_LOAD_TIMEOUT_MS = 6500;
const MAX_LABEL_CELLS = 240;

type BasemapStatus = "loading" | "online" | "fallback" | "tile-error";

interface HoverState {
  code: string;
  formatted: string;
  x: number;
  y: number;
}

interface SelectionDetails {
  code: string;
  formatted: string;
  precision: number;
  centroidLat: number;
  centroidLon: number;
}

const PRECISION_OPTIONS = Array.from(
  { length: MAX_PRECISION - MIN_PRECISION + 1 },
  (_, idx) => MIN_PRECISION + idx,
);

function normalizeLon(lon: number): number {
  const shifted = (lon + 180) % 360;
  return (shifted < 0 ? shifted + 360 : shifted) - 180;
}

function formatCoord(value: number): string {
  return value.toFixed(5);
}

function ensureOverlayLayers(map: MapLibreMap): void {
  if (!map.getSource(GRID_SOURCE_ID)) {
    map.addSource(GRID_SOURCE_ID, { type: "geojson", data: EMPTY_POLYGONS });
  }
  if (!map.getSource(HIGHLIGHT_SOURCE_ID)) {
    map.addSource(HIGHLIGHT_SOURCE_ID, { type: "geojson", data: EMPTY_POLYGONS });
  }
  if (!map.getSource(LABEL_SOURCE_ID)) {
    map.addSource(LABEL_SOURCE_ID, { type: "geojson", data: EMPTY_POINTS });
  }

  if (!map.getLayer(GRID_FILL_LAYER_ID)) {
    map.addLayer({
      id: GRID_FILL_LAYER_ID,
      type: "fill",
      source: GRID_SOURCE_ID,
      paint: {
        "fill-color": "#0f766e",
        "fill-opacity": 0.03,
      },
    });
  }

  if (!map.getLayer(GRID_LINE_LAYER_ID)) {
    map.addLayer({
      id: GRID_LINE_LAYER_ID,
      type: "line",
      source: GRID_SOURCE_ID,
      layout: {
        "line-join": "round",
        "line-cap": "round",
      },
      paint: {
        "line-color": "#334155",
        "line-width": 0.85,
        "line-opacity": 0.42,
      },
    });
  }

  if (!map.getLayer(HIGHLIGHT_FILL_LAYER_ID)) {
    map.addLayer({
      id: HIGHLIGHT_FILL_LAYER_ID,
      type: "fill",
      source: HIGHLIGHT_SOURCE_ID,
      paint: {
        "fill-color": [
          "match",
          ["get", "role"],
          "selected",
          "#0d9488",
          "edge",
          "#2563eb",
          "vertex",
          "#6366f1",
          "hover",
          "#0f766e",
          "transparent",
        ],
        "fill-opacity": [
          "match",
          ["get", "role"],
          "selected",
          0.26,
          "edge",
          0.14,
          "vertex",
          0.08,
          "hover",
          0.15,
          0,
        ],
      },
    });
  }

  if (!map.getLayer(HIGHLIGHT_LINE_LAYER_ID)) {
    map.addLayer({
      id: HIGHLIGHT_LINE_LAYER_ID,
      type: "line",
      source: HIGHLIGHT_SOURCE_ID,
      layout: {
        "line-join": "round",
        "line-cap": "round",
      },
      paint: {
        "line-color": [
          "match",
          ["get", "role"],
          "selected",
          "#0f766e",
          "edge",
          "#2563eb",
          "vertex",
          "#6366f1",
          "hover",
          "#0d9488",
          "#334155",
        ],
        "line-width": [
          "match",
          ["get", "role"],
          "selected",
          2.6,
          "edge",
          1.8,
          "vertex",
          1.15,
          "hover",
          2.0,
          1.0,
        ],
        "line-opacity": [
          "match",
          ["get", "role"],
          "selected",
          0.95,
          "edge",
          0.8,
          "vertex",
          0.55,
          "hover",
          0.85,
          0.5,
        ],
      },
    });
  }

  // Only mount symbol labels when the active style defines a glyphs endpoint
  // (avoids 404 warnings when running on the offline fallback style).
  const hasGlyphs = Boolean(map.getStyle()?.glyphs);
  if (hasGlyphs && !map.getLayer(LABEL_LAYER_ID)) {
    map.addLayer({
      id: LABEL_LAYER_ID,
      type: "symbol",
      source: LABEL_SOURCE_ID,
      layout: {
        "text-field": ["get", "formatted"],
        "text-font": OPENFREEMAP_FONT_STACK,
        "text-size": ["interpolate", ["linear"], ["zoom"], 0, 12, 3, 11, 10, 11],
        "text-allow-overlap": false,
        "text-ignore-placement": false,
        "text-optional": true,
      },
      paint: {
        "text-color": "#0f172a",
        "text-halo-color": "rgba(255, 255, 255, 0.92)",
        "text-halo-width": 1.6,
      },
    });
  }
}

function buildHighlightCollection(
  projection: ProjectionMode,
  selectedCode: string | null,
  hoverCode: string | null,
): GeoJsonFeatureCollection<GeoJsonPolygon, ZoneFeatureProperties> {
  const features: GeoJsonFeature<GeoJsonPolygon, ZoneFeatureProperties>[] = [];
  const included = new Set<string>();

  if (selectedCode) {
    const vNeighbors = vertexNeighbors(selectedCode);
    const eNeighbors = edgeNeighbors(selectedCode);

    // Draw vertex neighbors first, then edge neighbors, hover, and selected on top.
    for (const code of vNeighbors) {
      if (included.has(code)) continue;
      included.add(code);
      const fc = zonesToFeatureCollection([code], { projection, role: "vertex" });
      features.push(fc.features[0]);
    }
    for (const code of eNeighbors) {
      if (included.has(code)) continue;
      included.add(code);
      const fc = zonesToFeatureCollection([code], { projection, role: "edge" });
      features.push(fc.features[0]);
    }
  }

  if (hoverCode && hoverCode !== selectedCode) {
    const fc = zonesToFeatureCollection([hoverCode], { projection, role: "hover" });
    features.push(fc.features[0]);
  }

  if (selectedCode) {
    const fc = zonesToFeatureCollection([selectedCode], { projection, role: "selected" });
    features.push(fc.features[0]);
  }

  return { type: "FeatureCollection", features };
}

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const [projection, setProjection] = useState<ProjectionMode>("globe");
  const [precisionOverride, setPrecisionOverride] = useState<number | null>(null);
  const [activePrecision, setActivePrecision] = useState<number>(1);
  const [gridCount, setGridCount] = useState<number>(8);
  const [capped, setCapped] = useState<boolean>(false);
  const [hoverInfo, setHoverInfo] = useState<HoverState | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [basemapStatus, setBasemapStatus] = useState<BasemapStatus>("loading");

  // Keep latest values accessible inside MapLibre event listeners without re-creating the map.
  const projectionRef = useRef<ProjectionMode>(projection);
  const precisionOverrideRef = useRef<number | null>(precisionOverride);
  const activePrecisionRef = useRef<number>(activePrecision);
  const selectedCodeRef = useRef<string | null>(selectedCode);
  const hoverCodeRef = useRef<string | null>(null);
  const usingFallbackRef = useRef<boolean>(false);
  const styleReadyRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);

  projectionRef.current = projection;
  precisionOverrideRef.current = precisionOverride;
  activePrecisionRef.current = activePrecision;
  selectedCodeRef.current = selectedCode;

  const syncHighlights = () => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource(HIGHLIGHT_SOURCE_ID) as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(
      buildHighlightCollection(projectionRef.current, selectedCodeRef.current, hoverCodeRef.current),
    );
  };

  const syncGrid = () => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const gridSrc = map.getSource(GRID_SOURCE_ID) as GeoJSONSource | undefined;
    const labelSrc = map.getSource(LABEL_SOURCE_ID) as GeoJSONSource | undefined;
    if (!gridSrc || !labelSrc) return;

    const mapBounds = map.getBounds();
    const mapCenter = map.getCenter();
    const zoom = map.getZoom();

    const result = computeViewportGrid({
      bounds: {
        west: mapBounds.getWest(),
        south: mapBounds.getSouth(),
        east: mapBounds.getEast(),
        north: mapBounds.getNorth(),
      },
      center: {
        lat: mapCenter.lat,
        lon: mapCenter.lng,
      },
      zoom,
      precisionOverride: precisionOverrideRef.current,
      maxCells: DEFAULT_MAX_CELLS,
    });

    activePrecisionRef.current = result.precision;
    setActivePrecision(result.precision);
    setGridCount(result.codes.length);
    setCapped(result.capped);

    const collection = zonesToFeatureCollection(result.codes, {
      projection: projectionRef.current,
      role: "grid",
    });
    gridSrc.setData(collection);

    if (!result.capped && result.codes.length <= MAX_LABEL_CELLS && map.getLayer(LABEL_LAYER_ID)) {
      labelSrc.setData(zonesToLabelCollection(collection.features));
    } else {
      labelSrc.setData(EMPTY_POINTS);
    }

    syncHighlights();
  };

  const scheduleSyncGrid = () => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      syncGrid();
    });
  };

  // Initialize MapLibre once on mount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: OPENFREEMAP_POSITRON_STYLE,
      center: [0, 20],
      zoom: 1.5,
      minZoom: 0.8,
      maxZoom: 22,
      attributionControl: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    const switchToFallback = () => {
      if (usingFallbackRef.current) return;
      usingFallbackRef.current = true;
      styleReadyRef.current = false;
      setBasemapStatus("fallback");
      map.setStyle(createFallbackStyle());
    };

    const loadTimer = window.setTimeout(() => {
      if (!styleReadyRef.current && !usingFallbackRef.current) {
        switchToFallback();
      }
    }, STYLE_LOAD_TIMEOUT_MS);

    map.on("style.load", () => {
      window.clearTimeout(loadTimer);
      styleReadyRef.current = true;
      map.setProjection({ type: projectionRef.current });
      ensureOverlayLayers(map);
      if (!usingFallbackRef.current) {
        setBasemapStatus("online");
      }
      syncGrid();
    });

    map.on("error", (ev) => {
      if (!styleReadyRef.current && !usingFallbackRef.current) {
        window.clearTimeout(loadTimer);
        switchToFallback();
        return;
      }
      const sourceId = (ev as { sourceId?: string }).sourceId;
      if (
        !usingFallbackRef.current &&
        sourceId &&
        sourceId !== GRID_SOURCE_ID &&
        sourceId !== HIGHLIGHT_SOURCE_ID &&
        sourceId !== LABEL_SOURCE_ID
      ) {
        setBasemapStatus((prev) => (prev === "online" ? "tile-error" : prev));
      }
    });

    map.on("moveend", () => {
      scheduleSyncGrid();
    });

    map.on("zoom", () => {
      if (precisionOverrideRef.current === null) {
        const nextP = autoPrecisionForZoom(map.getZoom());
        if (nextP !== activePrecisionRef.current) {
          scheduleSyncGrid();
        }
      }
    });

    map.on("mousemove", (ev) => {
      const { lat, lng } = ev.lngLat;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90) {
        if (hoverCodeRef.current !== null) {
          hoverCodeRef.current = null;
          setHoverInfo(null);
          map.getCanvas().style.cursor = "";
          syncHighlights();
        }
        return;
      }
      const code = fromLatLon(lat, normalizeLon(lng), activePrecisionRef.current);
      const formatted = format(code);
      map.getCanvas().style.cursor = "pointer";
      if (code !== hoverCodeRef.current) {
        hoverCodeRef.current = code;
        syncHighlights();
      }
      setHoverInfo({ code, formatted, x: ev.point.x, y: ev.point.y });
    });

    const handleLeave = () => {
      if (hoverCodeRef.current !== null) {
        hoverCodeRef.current = null;
        setHoverInfo(null);
        map.getCanvas().style.cursor = "";
        syncHighlights();
      }
    };
    container.addEventListener("mouseleave", handleLeave);

    map.on("click", (ev) => {
      const { lat, lng } = ev.lngLat;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90) {
        return;
      }
      const code = fromLatLon(lat, normalizeLon(lng), activePrecisionRef.current);
      selectedCodeRef.current = code;
      setSelectedCode(code);
      syncHighlights();
    });

    return () => {
      window.clearTimeout(loadTimer);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      container.removeEventListener("mouseleave", handleLeave);
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Re-project overlay geometry whenever Globe <-> 2D Mercator changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    map.setProjection({ type: projection });
    syncGrid();
  }, [projection]);

  // Recompute grid when manual precision lock changes.
  useEffect(() => {
    if (!styleReadyRef.current) return;
    syncGrid();
  }, [precisionOverride]);

  // Re-sync highlight layers when selection changes (e.g., Clear button).
  useEffect(() => {
    if (!styleReadyRef.current) return;
    syncHighlights();
  }, [selectedCode]);

  const selectionDetails: SelectionDetails | null = selectedCode
    ? (() => {
        const [centroidLat, centroidLon] = toLatLon(selectedCode);
        return {
          code: selectedCode,
          formatted: format(selectedCode),
          precision: selectedCode.length,
          centroidLat,
          centroidLon,
        };
      })()
    : null;

  return (
    <div className="app-shell">
      <div ref={containerRef} className="map-container" aria-label="Hexzone interactive map" />

      <header className="hud-top-left">
        <div className="brand-card">
          <svg
            className="brand-mark"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M12 2.5L21 19H3L12 2.5Z"
              fill="rgba(13, 148, 136, 0.16)"
              stroke="#0f766e"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M7.5 10.75H16.5L12 19L7.5 10.75Z"
              fill="rgba(13, 148, 136, 0.25)"
              stroke="#0f766e"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
          <div className="brand-text">
            <span className="brand-title">Hexzone</span>
            <span className="brand-meta">
              <span className="mono">
                p={activePrecision}
                {precisionOverride === null ? " auto" : ""}
              </span>
              <span>·</span>
              <span className="mono">{gridCount} zones</span>
              {capped && <span className="badge-warn">capped</span>}
            </span>
          </div>
        </div>

        {basemapStatus === "fallback" && (
          <div className="status-pill" role="status">
            Offline basemap — Hexzone grid active
          </div>
        )}
        {basemapStatus === "tile-error" && (
          <div className="status-pill" role="status">
            Some map tiles failed to load
          </div>
        )}
      </header>

      <div className="hud-top-right">
        <div className="control-group" role="group" aria-label="Map projection">
          <button
            type="button"
            className={`seg-btn${projection === "globe" ? " active" : ""}`}
            aria-pressed={projection === "globe"}
            onClick={() => setProjection("globe")}
          >
            Globe
          </button>
          <button
            type="button"
            className={`seg-btn${projection === "mercator" ? " active" : ""}`}
            aria-pressed={projection === "mercator"}
            onClick={() => setProjection("mercator")}
          >
            2D
          </button>
        </div>

        <label className="control-group precision-control">
          <span className="control-label">Precision</span>
          <select
            className="precision-select"
            aria-label="Precision level"
            value={precisionOverride === null ? "auto" : String(precisionOverride)}
            onChange={(ev) => {
              const value = ev.target.value;
              setPrecisionOverride(value === "auto" ? null : Number(value));
            }}
          >
            <option value="auto">Auto</option>
            {PRECISION_OPTIONS.map((p) => (
              <option key={p} value={String(p)}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>

      {hoverInfo && (
        <div
          className="hover-tooltip"
          style={{ left: hoverInfo.x, top: hoverInfo.y }}
          aria-hidden="true"
        >
          {hoverInfo.formatted}
        </div>
      )}

      <aside className="hud-bottom-left" aria-live="polite">
        {selectionDetails ? (
          <div className="inspector-card">
            <div className="inspector-header">
              <div>
                <div className="inspector-kicker">Selected zone</div>
                <div className="inspector-code">{selectionDetails.formatted}</div>
              </div>
              <button
                type="button"
                className="clear-btn"
                onClick={() => setSelectedCode(null)}
              >
                Clear
              </button>
            </div>
            <dl className="inspector-rows">
              <dt>Canonical</dt>
              <dd className="mono">{selectionDetails.code}</dd>
              <dt>Precision</dt>
              <dd className="mono">
                {selectionDetails.precision}
                {capped && selectionDetails.precision === activePrecision ? " (grid capped)" : ""}
              </dd>
              <dt>Centroid</dt>
              <dd className="mono">
                {formatCoord(selectionDetails.centroidLat)}, {formatCoord(selectionDetails.centroidLon)}
              </dd>
            </dl>
            <div className="legend-row">
              <span className="legend-item">
                <span className="swatch swatch-selected" />
                Zone
              </span>
              <span className="legend-item">
                <span className="swatch swatch-edge" />
                Edge
              </span>
              <span className="legend-item">
                <span className="swatch swatch-vertex" />
                Vertex
              </span>
            </div>
          </div>
        ) : (
          <div className="hint-pill">Click any triangle to inspect its neighbors</div>
        )}
      </aside>
    </div>
  );
}
