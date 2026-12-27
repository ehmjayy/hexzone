import type { RasterSourceSpecification, SkySpecification, StyleSpecification } from "maplibre-gl";

export type BasemapMode = "map" | "satellite";

export const OPENFREEMAP_DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";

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

export function createArcGisImagerySource(apiKey: string): RasterSourceSpecification {
  return {
    type: "raster",
    tiles: [getArcGisImageryTileUrl(apiKey)],
    tileSize: 256,
    maxzoom: ARCGIS_IMAGERY_MAX_ZOOM,
    attribution: ARCGIS_IMAGERY_ATTRIBUTION,
  };
}

/**
 * Shared Earth-inspired dark palette (ocean blues, coastal greens, cloud white)
 * for MapLibre layers, globe sky, and offline fallback styling.
 */
export const MAP_PALETTE = {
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
} as const;

export const HEXZONE_GLOBE_SKY: SkySpecification = {
  "sky-color": "#0b1218",
  "horizon-color": "#1d3a4d",
  "fog-color": "#132633",
  "sky-horizon-blend": 0.55,
  "horizon-fog-blend": 0.65,
  "fog-ground-blend": 0.5,
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.72, 6, 0.25, 10, 0],
};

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
export function createFallbackStyle(): StyleSpecification {
  return {
    version: 8,
    name: "Hexzone Offline Fallback",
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
          "background-color": MAP_PALETTE.canvas,
        },
      },
      {
        id: "fallback-graticule-minor",
        type: "line",
        source: "hexzone-fallback-graticule",
        filter: ["==", ["get", "kind"], "parallel"],
        paint: {
          "line-color": MAP_PALETTE.graticuleMinor,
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
          "line-color": MAP_PALETTE.graticuleMajor,
          "line-width": 1.0,
          "line-opacity": 0.48,
        },
      },
    ],
  };
}
