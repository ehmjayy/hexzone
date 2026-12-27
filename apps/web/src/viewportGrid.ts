/**
 * Pure, framework-free viewport BFS grid generator for Hexzone.
 *
 * Maps MapLibre zoom levels to Hexzone precision levels (1..12 auto, 1..16 manual)
 * and collects visible zones outward from the viewport center using BFS over
 * `allNeighbors`, staying safe across poles, the antimeridian, and wide globe views.
 */

import { allNeighbors, bounds, fromLatLon } from "hexzone";
import { isPolarZone } from "./hexzoneGeoJson.ts";

export const ALL_OCTANTS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;
export const DEFAULT_MAX_CELLS = 1500;
export const MIN_PRECISION = 1;
export const MAX_PRECISION = 16;
export const MAX_AUTO_PRECISION = 12;

export interface ViewportBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface ViewportCenter {
  lat: number;
  lon: number;
}

export interface ViewportQuery {
  bounds: ViewportBounds;
  center: ViewportCenter;
  zoom: number;
  precisionOverride?: number | null;
  maxCells?: number;
}

export interface ViewportGridResult {
  codes: string[];
  precision: number;
  capped: boolean;
}

type LonInterval = [min: number, max: number];

/**
 * Maps MapLibre zoom level to Hexzone precision (`1..12`).
 *
 * Every +2 zoom levels halves pixel span twice (4× smaller linear scale),
 * matching Hexzone's 4× linear subdivision per precision level.
 */
export function autoPrecisionForZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) {
    return MIN_PRECISION;
  }
  if (zoom < 2.2) {
    return MIN_PRECISION;
  }
  const p = Math.floor((zoom - 2.0) / 2.0) + 2;
  return Math.max(MIN_PRECISION, Math.min(MAX_AUTO_PRECISION, p));
}

/**
 * Clamps a manual precision override to `1..16`, or returns `null` for Auto.
 */
export function clampPrecision(precision: number): number {
  if (!Number.isFinite(precision)) {
    return MIN_PRECISION;
  }
  return Math.max(MIN_PRECISION, Math.min(MAX_PRECISION, Math.round(precision)));
}

/**
 * Wraps any finite longitude into `[-180, 180)`.
 */
function wrapLon(lon: number): number {
  const shifted = (lon + 180) % 360;
  return (shifted < 0 ? shifted + 360 : shifted) - 180;
}

/**
 * Clamps latitude into `[-90, 90]`.
 */
function clampLat(lat: number): number {
  if (lat < -90) return -90;
  if (lat > 90) return 90;
  return lat;
}

/**
 * Decomposes a viewport longitude range `[west, east]` into 1 or 2 closed intervals
 * within `[-180, 180]`, handling full-globe spans, wrapped values outside `[-180, 180]`,
 * and explicit antimeridian crossings where `west > east`.
 */
function viewportLonIntervals(west: number, east: number): LonInterval[] {
  if (!Number.isFinite(west) || !Number.isFinite(east)) {
    return [[-180, 180]];
  }
  // Explicitly crossing the antimeridian (e.g., west = 170, east = -170)
  if (west > east) {
    const w = wrapLon(west);
    const e = wrapLon(east);
    if (w <= e) {
      return [[-180, 180]];
    }
    return [
      [w, 180],
      [-180, e],
    ];
  }
  if (east - west >= 360) {
    return [[-180, 180]];
  }
  // Shift the interval so w lies in [-180, 180)
  const w = wrapLon(west);
  const e = w + (east - west);
  if (e <= 180) {
    return [[w, e]];
  }
  return [
    [w, 180],
    [-180, e - 360],
  ];
}

/**
 * Computes the exact closed lat/lon bounding box of a Hexzone zone.
 *
 * For pole-touching zones, the apex vertex reports dummy longitude `0.0`,
 * so the longitude span is taken from the two non-pole base corners.
 * Because Collignon edges are monotonic in latitude and longitude between corners,
 * corner extrema are exact bounds for the curved spherical triangle.
 */
export function zoneLatLonBounds(code: string): {
  latMin: number;
  latMax: number;
  lonMin: number;
  lonMax: number;
} {
  const [v0, v1, v2] = bounds(code);
  const latMin = Math.min(v0[0], v1[0], v2[0]);
  const latMax = Math.max(v0[0], v1[0], v2[0]);
  if (isPolarZone(code)) {
    return {
      latMin,
      latMax,
      lonMin: Math.min(v1[1], v2[1]),
      lonMax: Math.max(v1[1], v2[1]),
    };
  }
  return {
    latMin,
    latMax,
    lonMin: Math.min(v0[1], v1[1], v2[1]),
    lonMax: Math.max(v0[1], v1[1], v2[1]),
  };
}

/**
 * Tests whether a Hexzone zone intersects the given viewport bounds.
 */
export function zoneIntersectsViewport(
  code: string,
  vpBounds: ViewportBounds,
  lonIntervals: readonly LonInterval[] = viewportLonIntervals(vpBounds.west, vpBounds.east),
): boolean {
  const z = zoneLatLonBounds(code);
  const south = clampLat(vpBounds.south);
  const north = clampLat(vpBounds.north);
  if (z.latMax < south || z.latMin > north) {
    return false;
  }
  for (const [segMin, segMax] of lonIntervals) {
    if (z.lonMin <= segMax && z.lonMax >= segMin) {
      return true;
    }
  }
  return false;
}

/**
 * Generates the list of visible Hexzone codes for the given viewport using BFS.
 *
 * - At precision `1`, always returns all 8 octants (`"1".."8"`).
 * - At precision `>= 2`, expands outward from `fromLatLon(center.lat, center.lon, p)`
 *   over `allNeighbors` (so diagonal polar and equatorial corner transitions are never skipped),
 *   keeping zones that intersect the viewport bounds up to `maxCells`.
 */
export function computeViewportGrid(query: ViewportQuery): ViewportGridResult {
  const precision =
    query.precisionOverride != null
      ? clampPrecision(query.precisionOverride)
      : autoPrecisionForZoom(query.zoom);

  if (precision === 1) {
    return {
      codes: [...ALL_OCTANTS],
      precision: 1,
      capped: false,
    };
  }

  const maxCells =
    query.maxCells != null && Number.isInteger(query.maxCells) && query.maxCells >= 1
      ? query.maxCells
      : DEFAULT_MAX_CELLS;

  const seedLat = clampLat(query.center.lat);
  const seedLon = wrapLon(query.center.lon);
  const seed = fromLatLon(seedLat, seedLon, precision);

  const lonIntervals = viewportLonIntervals(query.bounds.west, query.bounds.east);
  const visited = new Set<string>([seed]);
  const queue: string[] = [seed];
  const codes: string[] = [seed];
  let capped = false;

  for (let head = 0; head < queue.length; head++) {
    const curr = queue[head];
    const neighbors = allNeighbors(curr);
    for (let i = 0; i < neighbors.length; i++) {
      const next = neighbors[i];
      if (visited.has(next)) {
        continue;
      }
      visited.add(next);
      if (zoneIntersectsViewport(next, query.bounds, lonIntervals)) {
        if (codes.length >= maxCells) {
          capped = true;
          break;
        }
        codes.push(next);
        queue.push(next);
      }
    }
    if (capped) {
      break;
    }
  }

  return {
    codes,
    precision,
    capped,
  };
}
