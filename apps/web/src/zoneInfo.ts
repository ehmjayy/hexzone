/**
 * Pure, framework-free zone scale, formatting, and hierarchy/neighbor helpers.
 *
 * Uses Earth mean radius R = 6,371.0088 km (matching docs/COMPARISONS.md §4).
 */

import {
  allNeighbors,
  children,
  edgeNeighbors,
  format,
  normalize,
  parent,
  toInt,
  toLatLon,
  toUri,
  vertexNeighbors,
  type EdgeNeighbors,
  type LatLon,
} from "hexzone";

export { allNeighbors, children, edgeNeighbors, parent, vertexNeighbors };
export type { EdgeNeighbors, LatLon };

export const EARTH_MEAN_RADIUS_KM = 6371.0088;
export const EARTH_MEAN_RADIUS_M = EARTH_MEAN_RADIUS_KM * 1000;
export const OCTANT_AREA_SQ_METERS = (4 * Math.PI * EARTH_MEAN_RADIUS_M * EARTH_MEAN_RADIUS_M) / 8;

/**
 * Approximate equal-area zone area on Earth in square meters for `precision >= 1`.
 */
export function zoneAreaSqMeters(precision: number): number {
  if (!Number.isInteger(precision) || precision < 1) {
    throw new RangeError(`precision must be a positive integer, got ${precision}`);
  }
  return OCTANT_AREA_SQ_METERS / 16 ** (precision - 1);
}

/**
 * Approximate zone edge length on Earth in meters for `precision >= 1`.
 *
 * At precision 1, uses the exact spherical quarter-circumference `(π / 2) * R`.
 * At higher precisions, approximates via an equal-area flat equilateral triangle.
 */
export function zoneEdgeMeters(precision: number): number {
  if (!Number.isInteger(precision) || precision < 1) {
    throw new RangeError(`precision must be a positive integer, got ${precision}`);
  }
  if (precision === 1) {
    return (Math.PI / 2) * EARTH_MEAN_RADIUS_M;
  }
  const area = zoneAreaSqMeters(precision);
  return Math.sqrt((4 * area) / Math.sqrt(3));
}

function formatScaled(value: number, unit: string, locale = "en-US"): string {
  if (value >= 1000) {
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
    return `${formatted} ${unit}`;
  }
  if (value >= 10) {
    const formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value);
    return `${formatted} ${unit}`;
  }
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${formatted} ${unit}`;
}

/**
 * Formats an area in square meters into a human-readable string (`km²`, `ha`, `m²`, `cm²`, `mm²`).
 */
export function formatArea(sqMeters: number, locale = "en-US"): string {
  if (!Number.isFinite(sqMeters) || sqMeters < 0) {
    throw new RangeError(`sqMeters must be a non-negative finite number, got ${sqMeters}`);
  }
  if (sqMeters >= 1_000_000) {
    return formatScaled(sqMeters / 1_000_000, "km²", locale);
  }
  if (sqMeters >= 10_000) {
    return formatScaled(sqMeters / 10_000, "ha", locale);
  }
  if (sqMeters >= 1) {
    return formatScaled(sqMeters, "m²", locale);
  }
  if (sqMeters >= 1e-4) {
    return formatScaled(sqMeters * 1e4, "cm²", locale);
  }
  return formatScaled(sqMeters * 1e6, "mm²", locale);
}

/**
 * Formats a length in meters into a human-readable string (`km`, `m`, `cm`, `mm`).
 */
export function formatLength(meters: number, locale = "en-US"): string {
  if (!Number.isFinite(meters) || meters < 0) {
    throw new RangeError(`meters must be a non-negative finite number, got ${meters}`);
  }
  if (meters >= 1000) {
    return formatScaled(meters / 1000, "km", locale);
  }
  if (meters >= 1) {
    return formatScaled(meters, "m", locale);
  }
  if (meters >= 0.01) {
    return formatScaled(meters * 100, "cm", locale);
  }
  return formatScaled(meters * 1000, "mm", locale);
}

/**
 * Returns the FR-12 `uint64` packed integer ID as a `"0x..."` hex string for `precision <= 16`,
 * or `null` for extended precisions (`length > 16`).
 */
export function toIntHex(code: string): string | null {
  const canonical = normalize(code);
  if (canonical.length > 16) {
    return null;
  }
  return `0x${toInt(canonical).toString(16)}`;
}

export interface ZoneInfo {
  canonical: string;
  formatted: string;
  uri: string;
  precision: number;
  intHex: string | null;
  centroid: LatLon;
  areaSqMeters: number;
  edgeMeters: number;
  areaLabel: string;
  edgeLabel: string;
  parent: string | null;
  children: string[];
  edgeNeighbors: EdgeNeighbors;
  vertexNeighbors: string[];
  allNeighbors: string[];
}

/**
 * Computes rich display metadata, scale metrics, and hierarchy/neighbor links for a zone.
 */
export function getZoneInfo(code: string, locale = "en-US"): ZoneInfo {
  const canonical = normalize(code);
  const precision = canonical.length;
  const areaSqMeters = zoneAreaSqMeters(precision);
  const edgeMeters = zoneEdgeMeters(precision);
  return {
    canonical,
    formatted: format(canonical),
    uri: toUri(canonical),
    precision,
    intHex: toIntHex(canonical),
    centroid: toLatLon(canonical),
    areaSqMeters,
    edgeMeters,
    areaLabel: formatArea(areaSqMeters, locale),
    edgeLabel: formatLength(edgeMeters, locale),
    parent: parent(canonical),
    children: children(canonical),
    edgeNeighbors: edgeNeighbors(canonical),
    vertexNeighbors: vertexNeighbors(canonical),
    allNeighbors: allNeighbors(canonical),
  };
}
