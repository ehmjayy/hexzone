import { type FormEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import maplibregl from "maplibre-gl";
import type { GeoJSONSource, IControl, Map as MapLibreMap } from "maplibre-gl";
import { format, fromLatLon, toLatLon } from "hexzone";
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
} from "../hexzoneGeoJson.ts";
import {
  DEFAULT_MAX_CELLS,
  MAX_AUTO_PRECISION,
  MAX_PRECISION,
  MIN_PRECISION,
  autoPrecisionForZoom,
  computeViewportGrid,
} from "../viewportGrid.ts";
import {
  MAP_PALETTE,
  OPENFREEMAP_FONT_STACK,
  applyBasemapLanguage,
  createFallbackStyle,
  createSatelliteImagerySource,
  getGlobeSky,
  getMapPalette,
  getOpenFreeMapStyle,
  resolveSatelliteTileUrl,
  type BasemapMode,
} from "../mapStyle.ts";
import { LOCALE_META, getLocaleDir, type LocaleCode } from "../locale.ts";
import type { ThemeMode } from "../theme.ts";
import { parseSearchInput, type SearchErrorCode, type SearchErrorParams } from "../search.ts";
import {
  GeocoderError,
  defaultGeocoder,
  type GeocodeResult,
} from "../geocoder.ts";
import { getZoneInfo } from "../zoneInfo.ts";
import {
  parseHashState,
  serializeHashState,
  zoomForPrecision,
} from "../urlState.ts";

const GRID_SOURCE_ID = "hexzone-grid";
const HIGHLIGHT_SOURCE_ID = "hexzone-highlight";
const LABEL_SOURCE_ID = "hexzone-labels";
const SATELLITE_SOURCE_ID = "hexzone-satellite";

const GRID_FILL_LAYER_ID = "hexzone-grid-fill";
const GRID_LINE_LAYER_ID = "hexzone-grid-line";
const HIGHLIGHT_FILL_LAYER_ID = "hexzone-highlight-fill";
const HIGHLIGHT_LINE_LAYER_ID = "hexzone-highlight-line";
const LABEL_LAYER_ID = "hexzone-labels-text";
const SATELLITE_LAYER_ID = "hexzone-satellite-layer";

const SATELLITE_TILE_URL = resolveSatelliteTileUrl(
  import.meta.env.VITE_SATELLITE_TILE_URL,
  import.meta.env.VITE_ARCGIS_API_KEY,
);
const HAS_SATELLITE_KEY = SATELLITE_TILE_URL.length > 0;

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
const COPY_FEEDBACK_MS = 1600;
const EDGE_LABELS = ["W", "E", "B"] as const;
const EDGE_NAME_KEYS = ["map.edgeWest", "map.edgeEast", "map.edgeBase"] as const;

type BasemapStatus = "loading" | "online" | "fallback" | "tile-error" | "satellite-error";
type CopyTarget = "code" | "canonical" | "uri" | "latlon" | "link" | null;

type SearchErrorState =
  | { kind: "search"; code: SearchErrorCode; params?: SearchErrorParams }
  | { kind: "noPlaces"; query: string }
  | { kind: "geocoder"; key: "geocoderErrors.timeout" | "geocoderErrors.network" | "geocoderErrors.rateLimit" | "geocoderErrors.http" | "geocoderErrors.invalidResponse" | "geocoderErrors.fallback"; status?: number };

interface HoverState {
  code: string;
  formatted: string;
  x: number;
  y: number;
}

interface MapExplorerProps {
  theme: ThemeMode;
  locale: LocaleCode;
  initialMapHash: string;
  onMapHashChange: (hash: string) => void;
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

function shortTrailingSegment(code: string): string {
  const formatted = format(code);
  const parts = formatted.split("-");
  return parts.length > 1 ? `…-${parts[parts.length - 1]}` : formatted;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy (e.g. non-HTTPS localhost contexts).
    }
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function ensureOverlayLayers(map: MapLibreMap, theme: ThemeMode): void {
  const palette = getMapPalette(theme);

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
        "fill-color": palette.gridFill,
        "fill-opacity": theme === "light" ? 0.035 : 0.025,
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
        "line-color": palette.gridLine,
        "line-width": 0.85,
        "line-opacity": theme === "light" ? 0.34 : 0.28,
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
          palette.selectedFill,
          "edge",
          palette.edgeFill,
          "vertex",
          palette.vertexFill,
          "parent",
          palette.parentFill,
          "hover",
          palette.hoverFill,
          "transparent",
        ],
        "fill-opacity": [
          "match",
          ["get", "role"],
          "selected",
          0.26,
          "edge",
          0.16,
          "vertex",
          0.09,
          "parent",
          0.06,
          "hover",
          0.12,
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
          palette.selectedLine,
          "edge",
          palette.edgeLine,
          "vertex",
          palette.vertexLine,
          "parent",
          palette.parentLine,
          "hover",
          palette.hoverLine,
          palette.gridLine,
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
          "parent",
          2.3,
          "hover",
          1.9,
          1.0,
        ],
        "line-opacity": [
          "match",
          ["get", "role"],
          "selected",
          0.96,
          "edge",
          0.84,
          "vertex",
          0.52,
          "parent",
          0.9,
          "hover",
          0.78,
          0.45,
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
        "text-color": palette.labelText,
        "text-halo-color": palette.labelHalo,
        "text-halo-width": 1.6,
      },
    });
  }
}

function applyAtmosphere(map: MapLibreMap, projection: ProjectionMode, theme: ThemeMode): void {
  if (typeof map.setSky !== "function") return;
  try {
    map.setSky(projection === "globe" ? getGlobeSky(theme) : { "atmosphere-blend": 0 });
  } catch {
    // Gracefully skip sky styling if unsupported in the current renderer/style.
  }
}

function syncBasemapLayer(
  map: MapLibreMap,
  mode: BasemapMode,
  tileUrl: string,
  theme: ThemeMode,
): void {
  const palette = getMapPalette(theme);
  const isSatellite = mode === "satellite" && tileUrl.length > 0;

  if (isSatellite) {
    if (!map.getSource(SATELLITE_SOURCE_ID)) {
      map.addSource(SATELLITE_SOURCE_ID, createSatelliteImagerySource(tileUrl));
    }
    if (!map.getLayer(SATELLITE_LAYER_ID)) {
      map.addLayer(
        {
          id: SATELLITE_LAYER_ID,
          type: "raster",
          source: SATELLITE_SOURCE_ID,
          layout: {
            visibility: "visible",
          },
        },
        map.getLayer(GRID_FILL_LAYER_ID) ? GRID_FILL_LAYER_ID : undefined,
      );
    } else {
      map.setLayoutProperty(SATELLITE_LAYER_ID, "visibility", "visible");
    }
  } else if (map.getLayer(SATELLITE_LAYER_ID)) {
    map.setLayoutProperty(SATELLITE_LAYER_ID, "visibility", "none");
  }

  if (map.getLayer(GRID_LINE_LAYER_ID)) {
    map.setPaintProperty(
      GRID_LINE_LAYER_ID,
      "line-color",
      isSatellite ? palette.gridLineSatellite : palette.gridLine,
    );
    map.setPaintProperty(
      GRID_LINE_LAYER_ID,
      "line-opacity",
      isSatellite ? 0.48 : theme === "light" ? 0.34 : 0.28,
    );
  }
  if (map.getLayer(GRID_FILL_LAYER_ID)) {
    map.setPaintProperty(
      GRID_FILL_LAYER_ID,
      "fill-opacity",
      isSatellite ? 0.03 : theme === "light" ? 0.035 : 0.025,
    );
  }
  if (map.getLayer(LABEL_LAYER_ID)) {
    map.setPaintProperty(
      LABEL_LAYER_ID,
      "text-color",
      isSatellite ? MAP_PALETTE.labelText : palette.labelText,
    );
    map.setPaintProperty(
      LABEL_LAYER_ID,
      "text-halo-color",
      isSatellite ? MAP_PALETTE.labelHalo : palette.labelHalo,
    );
    map.setPaintProperty(LABEL_LAYER_ID, "text-halo-width", isSatellite ? 2.0 : 1.6);
  }
}

function buildHighlightCollection(
  projection: ProjectionMode,
  selectedCode: string | null,
  hoverCode: string | null,
  previewParentCode: string | null,
): GeoJsonFeatureCollection<GeoJsonPolygon, ZoneFeatureProperties> {
  const features: GeoJsonFeature<GeoJsonPolygon, ZoneFeatureProperties>[] = [];
  const included = new Set<string>();

  if (selectedCode) {
    const info = getZoneInfo(selectedCode);

    // Draw vertex neighbors first, then edge neighbors, parent outline, hover, and selected on top.
    for (const code of info.vertexNeighbors) {
      if (included.has(code)) continue;
      included.add(code);
      const fc = zonesToFeatureCollection([code], { projection, role: "vertex" });
      features.push(fc.features[0]);
    }
    for (const code of info.edgeNeighbors) {
      if (included.has(code)) continue;
      included.add(code);
      const fc = zonesToFeatureCollection([code], { projection, role: "edge" });
      features.push(fc.features[0]);
    }
  }

  if (previewParentCode) {
    const fc = zonesToFeatureCollection([previewParentCode], { projection, role: "parent" });
    features.push(fc.features[0]);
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

export function MapExplorer({ theme, locale, initialMapHash, onMapHashChange }: MapExplorerProps) {
  const { t } = useTranslation();
  const dir = getLocaleDir(locale);
  const intlLocale = LOCALE_META[locale].intlLocale;
  const initialHashRef = useRef(parseHashState(initialMapHash));
  const initialHash = initialHashRef.current;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const navControlRef = useRef<IControl | null>(null);
  const attribControlRef = useRef<IControl | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [projection, setProjection] = useState<ProjectionMode>(initialHash.proj);
  const [basemap, setBasemap] = useState<BasemapMode>("map");
  const [precisionOverride, setPrecisionOverride] = useState<number | null>(
    initialHash.p,
  );
  const [activePrecision, setActivePrecision] = useState<number>(
    initialHash.p ?? (initialHash.code ? Math.min(MAX_AUTO_PRECISION, initialHash.code.length) : 1),
  );
  const [gridCount, setGridCount] = useState<number>(8);
  const [capped, setCapped] = useState<boolean>(false);
  const [hoverInfo, setHoverInfo] = useState<HoverState | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(initialHash.code);
  const [basemapStatus, setBasemapStatus] = useState<BasemapStatus>("loading");

  // Search & geocoder state (submit-only for Nominatim).
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchError, setSearchError] = useState<SearchErrorState | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [geocodeResults, setGeocodeResults] = useState<GeocodeResult[] | null>(null);
  const [ambiguousHexQuery, setAmbiguousHexQuery] = useState<string | null>(null);

  // Rich inspector UI state.
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget>(null);
  const [copyErrorVisible, setCopyErrorVisible] = useState<boolean>(false);
  const [childrenOpen, setChildrenOpen] = useState<boolean>(false);
  const [detailsOpen, setDetailsOpen] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return true;
    }
    return !window.matchMedia("(max-width: 760px)").matches;
  });

  // Keep latest values accessible inside MapLibre event listeners without re-creating the map.
  const projectionRef = useRef<ProjectionMode>(projection);
  const basemapRef = useRef<BasemapMode>(basemap);
  const themeRef = useRef<ThemeMode>(theme);
  const localeRef = useRef<LocaleCode>(locale);
  const prevThemeRef = useRef<ThemeMode>(theme);
  const precisionOverrideRef = useRef<number | null>(precisionOverride);
  const activePrecisionRef = useRef<number>(activePrecision);
  const selectedCodeRef = useRef<string | null>(selectedCode);
  const hoverCodeRef = useRef<string | null>(null);
  const previewParentCodeRef = useRef<string | null>(null);
  const usingFallbackRef = useRef<boolean>(false);
  const styleReadyRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const styleLoadTimerRef = useRef<number | null>(null);

  projectionRef.current = projection;
  basemapRef.current = basemap;
  themeRef.current = theme;
  localeRef.current = locale;
  precisionOverrideRef.current = precisionOverride;
  activePrecisionRef.current = activePrecision;
  selectedCodeRef.current = selectedCode;

  const syncHighlights = () => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    const src = map.getSource(HIGHLIGHT_SOURCE_ID) as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(
      buildHighlightCollection(
        projectionRef.current,
        selectedCodeRef.current,
        hoverCodeRef.current,
        previewParentCodeRef.current,
      ),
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

  const flyToLatLon = (lat: number, lon: number, zoom: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [lon, lat],
      zoom,
      duration: 900,
      essential: true,
    });
  };

  const focusZone = (code: string, options?: { syncPrecisionLock?: boolean }) => {
    const [lat, lon] = toLatLon(code);
    const p = code.length;
    selectedCodeRef.current = code;
    previewParentCodeRef.current = null;
    setSelectedCode(code);

    if (options?.syncPrecisionLock) {
      if (p > MAX_AUTO_PRECISION) {
        precisionOverrideRef.current = p;
        setPrecisionOverride(p);
      } else if (precisionOverrideRef.current !== null && precisionOverrideRef.current !== p) {
        precisionOverrideRef.current = p;
        setPrecisionOverride(p);
      }
    }

    flyToLatLon(lat, lon, zoomForPrecision(p));
    syncHighlights();
  };

  const cancelPendingGeocode = () => {
    if (geocodeAbortRef.current) {
      geocodeAbortRef.current.abort();
      geocodeAbortRef.current = null;
    }
  };

  const runGeocode = async (query: string) => {
    cancelPendingGeocode();
    const controller = new AbortController();
    geocodeAbortRef.current = controller;

    setIsSearching(true);
    setSearchError(null);
    setGeocodeResults(null);
    setAmbiguousHexQuery(null);

    try {
      const results = await defaultGeocoder.search(query, {
        signal: controller.signal,
        limit: 5,
        acceptLanguage: localeRef.current,
      });
      if (geocodeAbortRef.current !== controller) return;
      if (results.length === 0) {
        setSearchError({ kind: "noPlaces", query });
        setGeocodeResults(null);
      } else {
        setGeocodeResults(results);
      }
    } catch (err) {
      if (geocodeAbortRef.current !== controller) return;
      if (err instanceof GeocoderError) {
        if (err.code === "aborted") {
          return;
        }
        if (err.code === "timeout") {
          setSearchError({ kind: "geocoder", key: "geocoderErrors.timeout" });
        } else if (err.code === "network") {
          setSearchError({ kind: "geocoder", key: "geocoderErrors.network" });
        } else if (err.code === "http" && err.status === 429) {
          setSearchError({ kind: "geocoder", key: "geocoderErrors.rateLimit" });
        } else if (err.code === "http") {
          setSearchError({ kind: "geocoder", key: "geocoderErrors.http", status: err.status });
        } else if (err.code === "invalid-response") {
          setSearchError({ kind: "geocoder", key: "geocoderErrors.invalidResponse" });
        } else {
          setSearchError({ kind: "geocoder", key: "geocoderErrors.fallback" });
        }
      } else {
        setSearchError({ kind: "geocoder", key: "geocoderErrors.fallback" });
      }
    } finally {
      if (geocodeAbortRef.current === controller) {
        geocodeAbortRef.current = null;
        setIsSearching(false);
      }
    }
  };

  const handleSearchSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    cancelPendingGeocode();
    setIsSearching(false);
    setSearchError(null);
    setGeocodeResults(null);
    setAmbiguousHexQuery(null);

    const parsed = parseSearchInput(searchQuery);

    if (parsed.kind === "empty") {
      return;
    }

    if (parsed.kind === "error") {
      setSearchError({
        kind: "search",
        code: parsed.errorCode,
        params: parsed.errorParams,
      });
      return;
    }

    if (parsed.kind === "hexzone") {
      focusZone(parsed.canonical, { syncPrecisionLock: true });
      if (!parsed.explicitUri) {
        setAmbiguousHexQuery(parsed.raw);
      }
      return;
    }

    if (parsed.kind === "latlon") {
      const map = mapRef.current;
      const currentZoom = map ? map.getZoom() : 1.5;
      const targetZoom = Math.max(currentZoom, 10);
      const targetPrecision =
        precisionOverrideRef.current ?? autoPrecisionForZoom(targetZoom);
      const code = fromLatLon(parsed.lat, parsed.lon, targetPrecision);
      selectedCodeRef.current = code;
      previewParentCodeRef.current = null;
      setSelectedCode(code);
      flyToLatLon(parsed.lat, parsed.lon, targetZoom);
      syncHighlights();
      return;
    }

    void runGeocode(parsed.query);
  };

  const handleSelectGeocodeResult = (result: GeocodeResult) => {
    const map = mapRef.current;
    const currentZoom = map ? map.getZoom() : 1.5;
    const targetZoom = Math.max(currentZoom, 11);
    const targetPrecision =
      precisionOverrideRef.current ?? autoPrecisionForZoom(targetZoom);
    const code = fromLatLon(result.lat, result.lon, targetPrecision);

    selectedCodeRef.current = code;
    previewParentCodeRef.current = null;
    setSelectedCode(code);
    setGeocodeResults(null);
    setSearchError(null);
    setAmbiguousHexQuery(null);
    setSearchQuery(result.displayName);
    flyToLatLon(result.lat, result.lon, targetZoom);
    syncHighlights();
  };

  const handleClearSearch = () => {
    cancelPendingGeocode();
    setSearchQuery("");
    setSearchError(null);
    setGeocodeResults(null);
    setAmbiguousHexQuery(null);
    setIsSearching(false);
    searchInputRef.current?.focus();
  };

  const handleSearchKeyDown = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === "Escape") {
      setGeocodeResults(null);
      setSearchError(null);
      setAmbiguousHexQuery(null);
    }
  };

  const handleCopy = async (target: Exclude<CopyTarget, null>, value: string) => {
    const ok = await copyTextToClipboard(value);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopyErrorVisible(false);
      setCopiedTarget(target);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTarget(null);
        copyTimerRef.current = null;
      }, COPY_FEEDBACK_MS);
    } else {
      setCopiedTarget(null);
      setCopyErrorVisible(true);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyErrorVisible(false);
        copyTimerRef.current = null;
      }, COPY_FEEDBACK_MS * 1.5);
    }
  };

  const handleHighlightPreview = (code: string | null, asParent = false) => {
    if (asParent) {
      previewParentCodeRef.current = code;
    } else {
      hoverCodeRef.current = code;
    }
    syncHighlights();
  };

  // Initialize MapLibre once on mount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const startHash = initialHashRef.current;
    const startCenter: [number, number] = startHash.code
      ? (() => {
          const [lat, lon] = toLatLon(startHash.code);
          return [lon, lat];
        })()
      : [0, 20];
    const startZoom = startHash.code ? zoomForPrecision(startHash.code.length) : 1.5;

    const map = new maplibregl.Map({
      container,
      style: getOpenFreeMapStyle(themeRef.current),
      center: startCenter,
      zoom: startZoom,
      minZoom: 0.8,
      maxZoom: 22,
      attributionControl: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;

    const controlPos = getLocaleDir(localeRef.current) === "rtl" ? "bottom-left" : "bottom-right";
    const navControl = new maplibregl.NavigationControl({ showCompass: false });
    const attribControl = new maplibregl.AttributionControl({ compact: true });
    navControlRef.current = navControl;
    attribControlRef.current = attribControl;
    map.addControl(navControl, controlPos);
    map.addControl(attribControl, controlPos);

    const clearStyleLoadTimer = () => {
      if (styleLoadTimerRef.current !== null) {
        window.clearTimeout(styleLoadTimerRef.current);
        styleLoadTimerRef.current = null;
      }
    };

    const switchToFallback = () => {
      if (usingFallbackRef.current) return;
      usingFallbackRef.current = true;
      styleReadyRef.current = false;
      setBasemapStatus("fallback");
      map.setStyle(createFallbackStyle(themeRef.current));
    };

    styleLoadTimerRef.current = window.setTimeout(() => {
      styleLoadTimerRef.current = null;
      if (!styleReadyRef.current && !usingFallbackRef.current) {
        switchToFallback();
      }
    }, STYLE_LOAD_TIMEOUT_MS);

    map.on("style.load", () => {
      clearStyleLoadTimer();
      styleReadyRef.current = true;
      map.setProjection({ type: projectionRef.current });
      applyAtmosphere(map, projectionRef.current, themeRef.current);
      ensureOverlayLayers(map, themeRef.current);
      syncBasemapLayer(map, basemapRef.current, SATELLITE_TILE_URL, themeRef.current);
      if (!usingFallbackRef.current) {
        applyBasemapLanguage(map, localeRef.current);
        setBasemapStatus("online");
      }
      syncGrid();
    });

    map.on("error", (ev) => {
      if (!styleReadyRef.current && !usingFallbackRef.current) {
        clearStyleLoadTimer();
        switchToFallback();
        return;
      }
      const sourceId = (ev as { sourceId?: string }).sourceId;
      if (sourceId === SATELLITE_SOURCE_ID) {
        if (basemapRef.current === "satellite") {
          setBasemapStatus("satellite-error");
        }
        return;
      }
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
      previewParentCodeRef.current = null;
      setSelectedCode(code);
      setGeocodeResults(null);
      syncHighlights();
    });

    return () => {
      clearStyleLoadTimer();
      cancelPendingGeocode();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      container.removeEventListener("mouseleave", handleLeave);
      styleReadyRef.current = false;
      navControlRef.current = null;
      attribControlRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Re-project overlay geometry whenever Globe <-> 2D Mercator changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    map.setProjection({ type: projection });
    applyAtmosphere(map, projection, themeRef.current);
    syncGrid();
  }, [projection]);

  // Swap OpenFreeMap style and grid palette when Dark <-> Light theme changes.
  useEffect(() => {
    if (prevThemeRef.current === theme) return;
    prevThemeRef.current = theme;

    const map = mapRef.current;
    if (!map) return;

    if (styleLoadTimerRef.current !== null) {
      window.clearTimeout(styleLoadTimerRef.current);
      styleLoadTimerRef.current = null;
    }

    usingFallbackRef.current = false;
    styleReadyRef.current = false;
    setBasemapStatus("loading");

    styleLoadTimerRef.current = window.setTimeout(() => {
      styleLoadTimerRef.current = null;
      if (!styleReadyRef.current && !usingFallbackRef.current) {
        usingFallbackRef.current = true;
        setBasemapStatus("fallback");
        map.setStyle(createFallbackStyle(themeRef.current));
      }
    }, STYLE_LOAD_TIMEOUT_MS);

    map.setStyle(getOpenFreeMapStyle(theme));
  }, [theme]);

  // Toggle optional ArcGIS satellite imagery layer without reloading the style.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncBasemapLayer(map, basemap, SATELLITE_TILE_URL, themeRef.current);
    setBasemapStatus((prev) => {
      if (prev === "satellite-error") {
        return usingFallbackRef.current ? "fallback" : "online";
      }
      return prev;
    });
  }, [basemap]);

  // Recompute grid when manual precision lock changes.
  useEffect(() => {
    if (!styleReadyRef.current) return;
    syncGrid();
  }, [precisionOverride]);

  // Update basemap label language and control placement when locale changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (styleReadyRef.current && !usingFallbackRef.current) {
      applyBasemapLanguage(map, locale);
    }

    const pos = getLocaleDir(locale) === "rtl" ? "bottom-left" : "bottom-right";
    if (navControlRef.current && attribControlRef.current) {
      try {
        map.removeControl(navControlRef.current);
        map.removeControl(attribControlRef.current);
      } catch {
        // Ignore if control was not attached yet.
      }
      map.addControl(navControlRef.current, pos);
      map.addControl(attribControlRef.current, pos);
    }
  }, [locale]);

  // Re-sync highlight layers when selection changes (e.g., Clear button).
  useEffect(() => {
    previewParentCodeRef.current = null;
    if (!styleReadyRef.current) return;
    syncHighlights();
  }, [selectedCode]);

  // Keep URL hash synchronized without pushing browser history entries.
  useEffect(() => {
    const nextHash = serializeHashState({
      code: selectedCode,
      proj: projection,
      p: precisionOverride,
    });
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
    onMapHashChange(nextHash);
  }, [selectedCode, projection, precisionOverride, onMapHashChange]);

  // Respond cleanly if the user edits the URL hash directly.
  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashState(window.location.hash);
      setProjection(next.proj);
      setPrecisionOverride(next.p);
      setSelectedCode(next.code);
      if (next.code) {
        const [lat, lon] = toLatLon(next.code);
        flyToLatLon(lat, lon, zoomForPrecision(next.code.length));
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Reset inspector details state to the viewport default when crossing the mobile/desktop breakpoint.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(max-width: 760px)");
    const onChange = (ev: MediaQueryListEvent) => {
      setDetailsOpen(!ev.matches);
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  const zoneInfo = useMemo(
    () => (selectedCode ? getZoneInfo(selectedCode, intlLocale) : null),
    [selectedCode, intlLocale],
  );

  const searchErrorMessage = searchError
    ? searchError.kind === "search"
      ? t(`searchErrors.${searchError.code}`, { ...searchError.params })
      : searchError.kind === "noPlaces"
        ? t("map.noPlacesFound", { query: searchError.query })
        : t(
            searchError.key,
            searchError.status !== undefined ? { status: searchError.status } : {},
          )
    : null;

  const shareableUrl = useMemo(() => {
    const hash = serializeHashState({
      code: selectedCode,
      proj: projection,
      p: precisionOverride,
    });
    return `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
  }, [selectedCode, projection, precisionOverride]);

  const handleZoomToChildren = () => {
    if (!zoneInfo || zoneInfo.precision >= MAX_PRECISION) return;
    const nextP = Math.min(MAX_PRECISION, zoneInfo.precision + 1);
    if (precisionOverrideRef.current !== null || nextP > MAX_AUTO_PRECISION) {
      precisionOverrideRef.current = nextP;
      setPrecisionOverride(nextP);
    }
    const [lat, lon] = zoneInfo.centroid;
    flyToLatLon(lat, lon, zoomForPrecision(nextP));
    setChildrenOpen(true);
  };

  const handleStepParent = () => {
    if (!zoneInfo?.parent) return;
    focusZone(zoneInfo.parent, {
      syncPrecisionLock: precisionOverrideRef.current !== null,
    });
  };

  return (
    <main className="map-stage">
      <div ref={containerRef} className="map-container" aria-label={t("map.mapAria")} />

      <div className="hud-top-bar">
        <div className="hud-top-left">
          <div className="telemetry-pill" aria-label={t("map.viewportStatusAria")}>
            <span className="telemetry-dot" aria-hidden="true" />
            <span className="mono">
              p={activePrecision} {precisionOverride === null ? t("map.modeAuto") : t("map.modeLocked")}
            </span>
            <span className="telemetry-sep">·</span>
            <span className="mono">{t("map.zoneCount", { count: gridCount })}</span>
            {capped && <span className="badge-warn">{t("map.capped")}</span>}
          </div>

          {basemapStatus === "fallback" && (
            <div className="status-pill" role="status">
              {t("map.statusFallback")}
            </div>
          )}
          {basemapStatus === "tile-error" && (
            <div className="status-pill" role="status">
              {t("map.statusTileError")}
            </div>
          )}
          {basemapStatus === "satellite-error" && (
            <div className="status-pill" role="status">
              {t("map.statusSatelliteError")}
            </div>
          )}
        </div>

        <div className="hud-search">
          <form className="search-form" onSubmit={handleSearchSubmit} role="search">
            <input
              ref={searchInputRef}
              type="text"
              className="search-input"
              value={searchQuery}
              placeholder={t("map.searchPlaceholder")}
              aria-label={t("map.searchAria")}
              autoComplete="off"
              spellCheck={false}
              onChange={(ev) => {
                setSearchQuery(ev.target.value);
                setSearchError(null);
                setGeocodeResults(null);
                setAmbiguousHexQuery(null);
              }}
              onKeyDown={handleSearchKeyDown}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label={t("map.clearSearchAria")}
                onClick={handleClearSearch}
              >
                ×
              </button>
            )}
            <button type="submit" className="search-submit-btn" disabled={isSearching}>
              {isSearching ? "…" : t("common.search")}
            </button>
          </form>

          {ambiguousHexQuery && (
            <div className="search-chip-row">
              <span className="search-chip-note">
                <Trans
                  i18nKey="map.matchedZone"
                  values={{ code: format(ambiguousHexQuery) }}
                  components={{ code: <span className="mono" dir="ltr" /> }}
                />
              </span>
              <button
                type="button"
                className="search-alt-chip"
                onClick={() => void runGeocode(ambiguousHexQuery)}
              >
                {t("map.searchAsAddress")}
              </button>
            </div>
          )}

          {searchErrorMessage && (
            <div className="search-feedback search-error" role="alert">
              {searchErrorMessage}
            </div>
          )}

          {geocodeResults && (
            <div className="search-results" role="listbox" aria-label={t("map.searchResultsAria")}>
              {geocodeResults.map((result, idx) => (
                <button
                  key={`${result.lat}-${result.lon}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="search-result-item"
                  onClick={() => handleSelectGeocodeResult(result)}
                >
                  <span className="search-result-name">{result.displayName}</span>
                  <span className="search-result-coords mono" dir="ltr">
                    {formatCoord(result.lat)}, {formatCoord(result.lon)}
                  </span>
                </button>
              ))}
              <div className="search-attribution">{defaultGeocoder.attribution}</div>
            </div>
          )}
        </div>

        <div className="hud-top-right">
          <div className="control-group" role="group" aria-label={t("map.projectionAria")}>
            <button
              type="button"
              className={`seg-btn${projection === "globe" ? " active" : ""}`}
              aria-pressed={projection === "globe"}
              onClick={() => setProjection("globe")}
            >
              {t("map.globe")}
            </button>
            <button
              type="button"
              className={`seg-btn${projection === "mercator" ? " active" : ""}`}
              aria-pressed={projection === "mercator"}
              onClick={() => setProjection("mercator")}
            >
              {t("map.flat2d")}
            </button>
          </div>

          {HAS_SATELLITE_KEY && (
            <div className="control-group" role="group" aria-label={t("map.basemapAria")}>
              <button
                type="button"
                className={`seg-btn${basemap === "map" ? " active" : ""}`}
                aria-pressed={basemap === "map"}
                onClick={() => setBasemap("map")}
              >
                {t("map.basemapMap")}
              </button>
              <button
                type="button"
                className={`seg-btn${basemap === "satellite" ? " active" : ""}`}
                aria-pressed={basemap === "satellite"}
                onClick={() => setBasemap("satellite")}
              >
                {t("map.basemapSatellite")}
              </button>
            </div>
          )}

          <label className="control-group precision-control">
            <span className="control-label">{t("common.precision")}</span>
            <select
              className="precision-select"
              aria-label={t("map.precisionAria")}
              value={precisionOverride === null ? "auto" : String(precisionOverride)}
              onChange={(ev) => {
                const value = ev.target.value;
                setPrecisionOverride(value === "auto" ? null : Number(value));
              }}
            >
              <option value="auto">{t("common.auto")}</option>
              {PRECISION_OPTIONS.map((p) => (
                <option key={p} value={String(p)}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {hoverInfo && (
        <div
          className="hover-tooltip"
          dir="ltr"
          style={{ left: hoverInfo.x, top: hoverInfo.y }}
          aria-hidden="true"
        >
          {hoverInfo.formatted}
        </div>
      )}

      <aside className="hud-bottom-left" aria-live="polite">
        {zoneInfo ? (
          <div className={`inspector-card${detailsOpen ? " details-open" : ""}`}>
            <div className="inspector-header">
              <div className="inspector-title-wrap">
                <div className="inspector-kicker">{t("map.selectedZone")}</div>
                <div className="inspector-code" dir="ltr">{zoneInfo.formatted}</div>
                <div className="inspector-summary-line mono">
                  p={zoneInfo.precision} · {zoneInfo.areaLabel} · ~{zoneInfo.edgeLabel}
                </div>
              </div>
              <button
                type="button"
                className="clear-btn"
                onClick={() => setSelectedCode(null)}
              >
                {t("common.clear")}
              </button>
            </div>

            <div className="copy-code-group" role="group" aria-label={t("map.copyCodeAria")}>
              <span className="copy-group-label">{t("map.copyCode")}</span>
              <div className="copy-code-row">
                <button
                  type="button"
                  className={`mini-btn${copiedTarget === "code" ? " copied" : ""}`}
                  title={t("map.copyHumanTitle", { value: zoneInfo.formatted })}
                  onClick={() => void handleCopy("code", zoneInfo.formatted)}
                >
                  {copiedTarget === "code" ? t("common.copied") : t("map.copyHumanLabel")}
                </button>
                <button
                  type="button"
                  className={`mini-btn${copiedTarget === "canonical" ? " copied" : ""}`}
                  title={t("map.copyCanonicalTitle", { value: zoneInfo.canonical })}
                  onClick={() => void handleCopy("canonical", zoneInfo.canonical)}
                >
                  {copiedTarget === "canonical" ? t("common.copied") : t("map.copyCanonicalLabel")}
                </button>
                <button
                  type="button"
                  className={`mini-btn${copiedTarget === "uri" ? " copied" : ""}`}
                  title={t("map.copyUriTitle", { value: zoneInfo.uri })}
                  onClick={() => void handleCopy("uri", zoneInfo.uri)}
                >
                  {copiedTarget === "uri" ? t("common.copied") : t("map.copyUriLabel")}
                </button>
              </div>
            </div>

            <div className="copy-bar" role="group" aria-label={t("map.copyLinksAria")}>
              <button
                type="button"
                className={`mini-btn${copiedTarget === "latlon" ? " copied" : ""}`}
                onClick={() =>
                  void handleCopy(
                    "latlon",
                    `${formatCoord(zoneInfo.centroid[0])}, ${formatCoord(zoneInfo.centroid[1])}`,
                  )
                }
              >
                {copiedTarget === "latlon" ? t("common.copied") : t("map.copyLatLon")}
              </button>
              <button
                type="button"
                className={`mini-btn${copiedTarget === "link" ? " copied" : ""}`}
                onClick={() => void handleCopy("link", shareableUrl)}
              >
                {copiedTarget === "link" ? t("common.copied") : t("map.copyLink")}
              </button>
            </div>

            {copyErrorVisible && <div className="copy-error">{t("map.copyError")}</div>}

            <button
              type="button"
              className="collapse-toggle details-toggle"
              aria-expanded={detailsOpen}
              aria-controls="inspector-details-body"
              onClick={() => setDetailsOpen((prev) => !prev)}
            >
              <span>{detailsOpen ? t("map.hideDetails") : t("map.showDetails")}</span>
              <span className="collapse-chevron">{detailsOpen ? "▾" : dir === "rtl" ? "◂" : "▸"}</span>
            </button>

            <div id="inspector-details-body" className="inspector-body">
              <dl className="inspector-rows">
                <dt>{t("map.canonical")}</dt>
                <dd className="mono" dir="ltr">{zoneInfo.canonical}</dd>
                <dt>{t("map.uri")}</dt>
                <dd className="mono" dir="ltr">{zoneInfo.uri}</dd>
                {zoneInfo.intHex && (
                  <>
                    <dt>{t("map.uint64Id")}</dt>
                    <dd className="mono" dir="ltr">{zoneInfo.intHex}</dd>
                  </>
                )}
                <dt>{t("common.precision")}</dt>
                <dd className="mono">
                  {zoneInfo.precision}
                  {capped && zoneInfo.precision === activePrecision ? t("map.gridCappedSuffix") : ""}
                </dd>
                <dt>{t("map.approxScale")}</dt>
                <dd className="mono">
                  {zoneInfo.areaLabel} · ~{zoneInfo.edgeLabel}
                </dd>
                <dt>{t("map.centroid")}</dt>
                <dd className="mono" dir="ltr">
                  {formatCoord(zoneInfo.centroid[0])}, {formatCoord(zoneInfo.centroid[1])}
                </dd>
              </dl>

              <div className="inspector-section">
                <div className="nav-btn-row">
                  <button
                    type="button"
                    className="nav-btn"
                    disabled={!zoneInfo.parent}
                    title={
                      zoneInfo.parent
                        ? t("map.parentTitle", { code: format(zoneInfo.parent) })
                        : t("map.topLevelOctant")
                    }
                    onClick={handleStepParent}
                    onMouseEnter={() => {
                      if (zoneInfo.parent) handleHighlightPreview(zoneInfo.parent, true);
                    }}
                    onMouseLeave={() => handleHighlightPreview(null, true)}
                  >
                    {zoneInfo.parent
                      ? t("map.parentBtnWithLevel", { level: zoneInfo.precision - 1 })
                      : t("map.parentBtn")}
                  </button>
                  <button
                    type="button"
                    className="nav-btn"
                    disabled={zoneInfo.precision >= MAX_PRECISION}
                    title={
                      zoneInfo.precision >= MAX_PRECISION
                        ? t("map.maxPrecisionReached")
                        : t("map.zoomChildrenTitle", { level: zoneInfo.precision + 1 })
                    }
                    onClick={handleZoomToChildren}
                  >
                    {t("map.zoomChildrenBtn")}
                  </button>
                </div>
              </div>

              <div className="inspector-section">
                <div className="section-label">{t("map.edgeNeighbors")}</div>
                <div className="edge-chips">
                  {zoneInfo.edgeNeighbors.map((neighbor, idx) => (
                    <button
                      key={`${EDGE_LABELS[idx]}-${neighbor}`}
                      type="button"
                      className="chip-btn"
                      title={t("map.edgeTitle", {
                        name: t(EDGE_NAME_KEYS[idx]),
                        code: format(neighbor),
                      })}
                      onClick={() => focusZone(neighbor)}
                      onMouseEnter={() => handleHighlightPreview(neighbor)}
                      onMouseLeave={() => handleHighlightPreview(null)}
                    >
                      <span className="chip-dir">{EDGE_LABELS[idx]}</span>
                      <span className="mono" dir="ltr">{shortTrailingSegment(neighbor)}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="inspector-section">
                <button
                  type="button"
                  className="collapse-toggle"
                  aria-expanded={childrenOpen}
                  onClick={() => setChildrenOpen((prev) => !prev)}
                >
                  <span>{t("map.childrenLabel")}</span>
                  <span className="collapse-chevron">{childrenOpen ? "▾" : dir === "rtl" ? "◂" : "▸"}</span>
                </button>
                {childrenOpen && (
                  <div className="children-grid" dir="ltr">
                    {zoneInfo.children.map((child) => {
                      const digit = child[child.length - 1];
                      return (
                        <button
                          key={child}
                          type="button"
                          className="child-chip mono"
                          title={t("map.selectChildTitle", { code: format(child) })}
                          onClick={() => focusZone(child, { syncPrecisionLock: true })}
                          onMouseEnter={() => handleHighlightPreview(child)}
                          onMouseLeave={() => handleHighlightPreview(null)}
                        >
                          {digit}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="legend-row">
                <span className="legend-item">
                  <span className="swatch swatch-selected" />
                  {t("map.legendZone")}
                </span>
                <span className="legend-item">
                  <span className="swatch swatch-edge" />
                  {t("map.legendEdge")}
                </span>
                <span className="legend-item">
                  <span className="swatch swatch-vertex" />
                  {t("map.legendVertex")}
                </span>
                <span className="legend-item">
                  <span className="swatch swatch-parent" />
                  {t("map.legendParent")}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="hint-pill">{t("map.emptyHint")}</div>
        )}
      </aside>
    </main>
  );
}
