import type { StyleSpecification } from "maplibre-gl";

export const OPENFREEMAP_POSITRON_STYLE = "https://tiles.openfreemap.org/styles/positron";

export const OPENFREEMAP_FONT_STACK = ["Noto Sans Regular"];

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
          "background-color": "#e9eff5",
        },
      },
      {
        id: "fallback-graticule-minor",
        type: "line",
        source: "hexzone-fallback-graticule",
        filter: ["==", ["get", "kind"], "parallel"],
        paint: {
          "line-color": "#94a3b8",
          "line-width": 0.75,
          "line-opacity": 0.45,
          "line-dasharray": [3, 3],
        },
      },
      {
        id: "fallback-graticule-major",
        type: "line",
        source: "hexzone-fallback-graticule",
        filter: ["in", ["get", "kind"], ["literal", ["equator", "meridian"]]],
        paint: {
          "line-color": "#64748b",
          "line-width": 1.0,
          "line-opacity": 0.45,
        },
      },
    ],
  };
}
