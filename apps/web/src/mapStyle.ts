import type {
  Map as MapLibreMap,
  RasterSourceSpecification,
  SkySpecification,
  StyleSpecification,
} from "maplibre-gl";
import type { ThemeMode } from "./theme.ts";

export type BasemapMode = "map" | "satellite";

export const OPENFREEMAP_DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
export const OPENFREEMAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/positron";

export function getOpenFreeMapStyle(theme: ThemeMode): string {
  return theme === "light" ? OPENFREEMAP_LIGHT_STYLE : OPENFREEMAP_DARK_STYLE;
}

/**
 * Updates OpenFreeMap/OpenMapTiles symbol layers to prefer localized place names
 * (`name:<lang>`) while keeping graceful fallback to Latin and default names.
 */
export function applyBasemapLanguage(map: MapLibreMap, locale: string): void {
  const style = map.getStyle();
  if (!style?.layers) return;

  const baseLang = locale.trim().toLowerCase().split("-")[0] || "en";
  const textField: unknown =
    baseLang === "en"
      ? ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]
      : ["coalesce", ["get", `name:${baseLang}`], ["get", "name"], ["get", "name:latin"]];

  for (const layer of style.layers) {
    if (layer.type !== "symbol") continue;
    if (layer.id.startsWith("hexzone-")) continue;

    const layout = layer.layout as Record<string, unknown> | undefined;
    const rawField = layout?.["text-field"];
    if (!rawField) continue;

    const serialized = JSON.stringify(rawField);
    if (!serialized.includes("name")) continue;
    // Skip layers that intentionally format shields/refs without place names
    if (!serialized.includes('"name') && !serialized.includes("{name")) continue;

    try {
      map.setLayoutProperty(layer.id, "text-field", textField);
    } catch {
      // Ignore individual layer errors if a custom style uses incompatible expressions.
    }
  }
}

export const OPENFREEMAP_FONT_STACK = ["Noto Sans Regular"];

export const ARCGIS_IMAGERY_ATTRIBUTION =
  'Powered by <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a> | Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export const ARCGIS_IMAGERY_MAX_ZOOM = 19;

/**
 * Builds the ArcGIS Location Platform World Imagery raster tile URL template.
 * Note: ArcGIS REST tile endpoints use `{z}/{y}/{x}` order.
 */
export function getArcGisImageryTileUrl(apiKey: string): string {
  const token = encodeURIComponent(apiKey.trim());
  return `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${token}`;
}

export function createSatelliteImagerySource(tileUrlTemplate: string): RasterSourceSpecification {
  return {
    type: "raster",
    tiles: [tileUrlTemplate.trim()],
    tileSize: 256,
    maxzoom: ARCGIS_IMAGERY_MAX_ZOOM,
    attribution: ARCGIS_IMAGERY_ATTRIBUTION,
  };
}

/**
 * Resolves the satellite tile URL template.
 * Prefers the keyless proxy URL (`VITE_SATELLITE_TILE_URL`, e.g. the Cloudflare Worker at
 * `https://tiles.hexzone.org/tiles/{z}/{y}/{x}`) so no API key ships in the browser bundle,
 * falling back to direct ArcGIS key URLs (`VITE_ARCGIS_API_KEY`) for local development.
 */
export function resolveSatelliteTileUrl(
  proxyTileUrl: string | undefined,
  arcGisApiKey: string | undefined,
): string {
  const proxy = (proxyTileUrl ?? "").trim();
  if (proxy.length > 0) return proxy;

  const key = (arcGisApiKey ?? "").trim();
  if (key.length > 0) return getArcGisImageryTileUrl(key);

  return "";
}

export function createArcGisImagerySource(apiKey: string): RasterSourceSpecification {
  return createSatelliteImagerySource(getArcGisImageryTileUrl(apiKey));
}

export interface MapPalette {
  canvas: string;
  graticuleMajor: string;
  graticuleMinor: string;
  gridFill: string;
  gridLine: string;
  gridLineSatellite: string;
  selectedFill: string;
  selectedLine: string;
  edgeFill: string;
  edgeLine: string;
  vertexFill: string;
  vertexLine: string;
  parentFill: string;
  parentLine: string;
  hoverFill: string;
  hoverLine: string;
  labelText: string;
  labelHalo: string;
}

/**
 * Shared Earth-inspired dark palette (ocean blues, coastal greens, cloud white)
 * for MapLibre layers, globe sky, and offline fallback styling.
 */
export const MAP_PALETTE: MapPalette = {
  canvas: "#0b1218",
  graticuleMajor: "#6f8e9f",
  graticuleMinor: "#4a6778",
  gridFill: "#4b9cd3",
  gridLine: "#b4cbd8",
  gridLineSatellite: "#d8ecf7",
  selectedFill: "#2fb88c",
  selectedLine: "#58d6ad",
  edgeFill: "#4b9cd3",
  edgeLine: "#6cb6e8",
  vertexFill: "#8ab4c9",
  vertexLine: "#a7cadb",
  parentFill: "#edf4f7",
  parentLine: "#f2f6f8",
  hoverFill: "#e4eff5",
  hoverLine: "#f2f6f8",
  labelText: "#f0f5f7",
  labelHalo: "rgba(11, 18, 24, 0.92)",
};

/**
 * Complementary Earth-inspired light palette using the exact same color family
 * (cloud white, glacier mist, deep ocean slate, coastal emerald, ocean cerulean).
 */
export const LIGHT_MAP_PALETTE: MapPalette = {
  canvas: "#f2f6f8",
  graticuleMajor: "#6c8b9e",
  graticuleMinor: "#9db7c7",
  gridFill: "#4b9cd3",
  gridLine: "#47697e",
  gridLineSatellite: "#d8ecf7",
  selectedFill: "#2fb88c",
  selectedLine: "#16805e",
  edgeFill: "#4b9cd3",
  edgeLine: "#2374ab",
  vertexFill: "#6fa3bf",
  vertexLine: "#4c7f99",
  parentFill: "#132633",
  parentLine: "#0b1218",
  hoverFill: "#1d3a4d",
  hoverLine: "#132633",
  labelText: "#0b1218",
  labelHalo: "rgba(242, 246, 248, 0.92)",
};

export function getMapPalette(theme: ThemeMode): MapPalette {
  return theme === "light" ? LIGHT_MAP_PALETTE : MAP_PALETTE;
}

export const HEXZONE_GLOBE_SKY: SkySpecification = {
  "sky-color": "#0b1218",
  "horizon-color": "#1d3a4d",
  "fog-color": "#132633",
  "sky-horizon-blend": 0.55,
  "horizon-fog-blend": 0.65,
  "fog-ground-blend": 0.5,
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.72, 6, 0.25, 10, 0],
};

export const HEXZONE_GLOBE_SKY_LIGHT: SkySpecification = {
  "sky-color": "#e6eff5",
  "horizon-color": "#b4d4e8",
  "fog-color": "#d8eaf4",
  "sky-horizon-blend": 0.55,
  "horizon-fog-blend": 0.65,
  "fog-ground-blend": 0.5,
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.72, 6, 0.25, 10, 0],
};

export function getGlobeSky(theme: ThemeMode): SkySpecification {
  return theme === "light" ? HEXZONE_GLOBE_SKY_LIGHT : HEXZONE_GLOBE_SKY;
}

interface GraticuleLine {
  type: "Feature";
  geometry: {
    type: "LineString";
    coordinates: [number, number][];
  };
  properties: {
    kind: "equator" | "meridian" | "parallel";
  };
}

function buildFallbackGraticule(): { type: "FeatureCollection"; features: GraticuleLine[] } {
  const features: GraticuleLine[] = [];

  // Equator
  const eqCoords: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 5) {
    eqCoords.push([lon, 0]);
  }
  features.push({
    type: "Feature",
    geometry: { type: "LineString", coordinates: eqCoords },
    properties: { kind: "equator" },
  });

  // Parallels at ±30° and ±60°
  for (const lat of [-60, -30, 30, 60]) {
    const coords: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 5) {
      coords.push([lon, lat]);
    }
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: coords },
      properties: { kind: "parallel" },
    });
  }

  // Octant boundary meridians
  for (const lon of [-180, -90, 0, 90, 180]) {
    const coords: [number, number][] = [];
    for (let lat = -90; lat <= 90; lat += 5) {
      coords.push([lon, lat]);
    }
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: coords },
      properties: { kind: "meridian" },
    });
  }

  return { type: "FeatureCollection", features };
}

/**
 * Self-contained offline fallback style with no external tile or glyph dependencies.
 * Keeps the Hexzone grid legible and interactive even without network access.
 */
export function createFallbackStyle(theme: ThemeMode = "dark"): StyleSpecification {
  const palette = getMapPalette(theme);
  return {
    version: 8,
    name: theme === "light" ? "Hexzone Offline Fallback (Light)" : "Hexzone Offline Fallback",
    sources: {
      "hexzone-fallback-graticule": {
        type: "geojson",
        data: buildFallbackGraticule(),
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: {
          "background-color": palette.canvas,
        },
      },
      {
        id: "fallback-graticule-minor",
        type: "line",
        source: "hexzone-fallback-graticule",
        filter: ["==", ["get", "kind"], "parallel"],
        paint: {
          "line-color": palette.graticuleMinor,
          "line-width": 0.75,
          "line-opacity": 0.42,
          "line-dasharray": [3, 3],
        },
      },
      {
        id: "fallback-graticule-major",
        type: "line",
        source: "hexzone-fallback-graticule",
        filter: ["in", ["get", "kind"], ["literal", ["equator", "meridian"]]],
        paint: {
          "line-color": palette.graticuleMajor,
          "line-width": 1.0,
          "line-opacity": 0.48,
        },
      },
    ],
  };
}
