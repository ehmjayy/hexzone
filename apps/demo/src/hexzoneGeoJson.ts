/**
 * Pure, framework-free adapter converting Hexzone boundaries into RFC 7946 GeoJSON.
 *
 * Implements the SPEC.md §4.1 projection rules:
 * - Swaps Hexzone `[lat, lon]` tuples to GeoJSON `[lon, lat]` and closes rings.
 * - Expands pole-touching zones (`10..0`–`80..0`) across `[lonMin, lonMax]` as a quad
 *   in both `mercator` and `globe` modes so meridians stay straight into the poles
 *   under Web Mercator GeoJSON tiling (MapLibre GL JS v5 rasterizes globe overlays
 *   in Web Mercator space, clamping `±90°` to `±85.0511°`).
 * - Relies on the SDK's closed `[lonMin, lonMax]` octant intervals inside `[-180, 180]`.
 */

import { boundary, format, normalize, toLatLon } from "hexzone";

export type ProjectionMode = "globe" | "mercator";

export type LonLat = [lon: number, lat: number];

export interface GeoJsonPolygon {
  type: "Polygon";
  coordinates: [LonLat[]];
}

export interface GeoJsonPoint {
  type: "Point";
  coordinates: LonLat;
}

export interface GeoJsonFeature<
  G = GeoJsonPolygon,
  P = Record<string, unknown>,
> {
  type: "Feature";
  id?: string | number;
  geometry: G;
  properties: P;
}

export interface GeoJsonFeatureCollection<
  G = GeoJsonPolygon,
  P = Record<string, unknown>,
> {
  type: "FeatureCollection";
  features: GeoJsonFeature<G, P>[];
}

export type ZoneRole = "grid" | "hover" | "selected" | "edge" | "vertex" | "parent";

export interface ZoneFeatureProperties {
  code: string;
  formatted: string;
  precision: number;
  role: ZoneRole;
  polar: boolean;
  centroidLat: number;
  centroidLon: number;
}

export interface ZoneLabelProperties {
  code: string;
  formatted: string;
  precision: number;
}

export interface ZoneToPolygonOptions {
  projection: ProjectionMode;
  segmentsPerEdge?: number;
}

const POLAR_CODE_RE = /^[1-8]0*$/;

/**
 * Adaptive edge-sampling density based on Hexzone precision.
 */
export function segmentsForPrecision(precision: number): number {
  if (!Number.isInteger(precision) || precision < 1) {
    throw new RangeError(`precision must be a positive integer, got ${precision}`);
  }
  if (precision === 1) return 8;
  if (precision === 2) return 6;
  if (precision <= 4) return 4;
  if (precision <= 7) return 2;
  return 1;
}

/**
 * Returns true for pole-touching zones (`1..8` followed exclusively by `0` digits).
 */
export function isPolarZone(code: string): boolean {
  const c = normalize(code);
  return POLAR_CODE_RE.test(c);
}

/**
 * Returns the closed longitude span `[lonMin, lonMax]` for octant `1..8`.
 */
export function octantLonSpan(octant: number): [lonMin: number, lonMax: number] {
  if (!Number.isInteger(octant) || octant < 1 || octant > 8) {
    throw new RangeError(`octant must be an integer in 1..8, got ${octant}`);
  }
  const q = octant >= 5 ? octant - 5 : octant - 1;
  const lonMin = -180 + 90 * q;
  return [lonMin, lonMin + 90];
}

/**
 * Converts a Hexzone zone code into a closed RFC 7946 GeoJSON Polygon (`[lon, lat]`).
 *
 * Pole-touching zones (`10..0`–`80..0`) expand their polar apex (`[±90, 0]`) into two
 * corners spanning `[lonMin, lonMax]` at `±90°`, producing a CCW quad (4 vertices + closing
 * vertex when `segmentsPerEdge === 1`). Doing this in both `mercator` and `globe` modes
 * prevents MapLibre GL JS v5 from bending meridians sideways toward `lon = 0°` when it
 * tiles GeoJSON in Web Mercator space.
 */
export function zoneToPolygon(
  code: string,
  options: ZoneToPolygonOptions,
): GeoJsonPolygon {
  const canonical = normalize(code);
  const precision = canonical.length;
  const segments = options.segmentsPerEdge ?? segmentsForPrecision(precision);
  const verts = boundary(canonical, segments); // [lat, lon], unclosed, apex first, CCW

  if (isPolarZone(canonical)) {
    const poleLat = verts[0][0];
    // For polar zones, edge 0 runs apex -> v1 (index `segments`) along the first meridian,
    // edge 1 runs along the base parallel to v2 (index `2 * segments`), and
    // edge 2 runs back to the apex along the second meridian.
    // Both v1 and v2 are non-pole corners with exact octant-boundary longitudes
    // (preserving CCW winding for both northern and southern hemispheres).
    const firstLon = verts[segments][1];
    const lastLon = verts[2 * segments][1];

    const ring: LonLat[] = [[firstLon, poleLat]];
    for (let i = 1; i < verts.length; i++) {
      ring.push([verts[i][1], verts[i][0]]);
    }
    ring.push([lastLon, poleLat]);
    ring.push([firstLon, poleLat]);

    return {
      type: "Polygon",
      coordinates: [ring],
    };
  }

  const ring: LonLat[] = verts.map(([lat, lon]) => [lon, lat]);
  const [firstLon, firstLat] = ring[0];
  ring.push([firstLon, firstLat]);

  return {
    type: "Polygon",
    coordinates: [ring],
  };
}

/**
 * Converts a Hexzone zone code into a GeoJSON Polygon Feature.
 */
export function zoneToFeature(
  code: string,
  options: ZoneToPolygonOptions & { role?: ZoneRole },
): GeoJsonFeature<GeoJsonPolygon, ZoneFeatureProperties> {
  const canonical = normalize(code);
  const [centroidLat, centroidLon] = toLatLon(canonical);
  return {
    type: "Feature",
    id: canonical,
    geometry: zoneToPolygon(canonical, options),
    properties: {
      code: canonical,
      formatted: format(canonical),
      precision: canonical.length,
      role: options.role ?? "grid",
      polar: isPolarZone(canonical),
      centroidLat,
      centroidLon,
    },
  };
}

/**
 * Converts a list of Hexzone zone codes into a GeoJSON FeatureCollection of Polygons.
 */
export function zonesToFeatureCollection(
  codes: readonly string[],
  options: ZoneToPolygonOptions & {
    role?: ZoneRole;
    roleForCode?: (code: string) => ZoneRole;
  },
): GeoJsonFeatureCollection<GeoJsonPolygon, ZoneFeatureProperties> {
  const features = codes.map((code) => {
    const role = options.roleForCode ? options.roleForCode(code) : options.role ?? "grid";
    return zoneToFeature(code, {
      projection: options.projection,
      segmentsPerEdge: options.segmentsPerEdge,
      role,
    });
  });
  return {
    type: "FeatureCollection",
    features,
  };
}

/**
 * Builds a Point FeatureCollection placed at each zone's centroid for crisp label rendering.
 */
export function zonesToLabelCollection(
  features: readonly GeoJsonFeature<GeoJsonPolygon, ZoneFeatureProperties>[],
): GeoJsonFeatureCollection<GeoJsonPoint, ZoneLabelProperties> {
  return {
    type: "FeatureCollection",
    features: features.map((f) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [f.properties.centroidLon, f.properties.centroidLat],
      },
      properties: {
        code: f.properties.code,
        formatted: f.properties.formatted,
        precision: f.properties.precision,
      },
    })),
  };
}
