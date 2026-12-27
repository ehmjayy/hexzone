/**
 * Pure, framework-free URL hash state serializer/parser for shareable map links.
 *
 * Format: `#code=<canonical>&proj=<globe|mercator>&p=<1..16 optional>`
 * Only includes `p` when precision lock is active.
 */

import { isValid, normalize } from "hexzone";
import type { ProjectionMode } from "./hexzoneGeoJson.ts";
import { MAX_PRECISION, MIN_PRECISION } from "./viewportGrid.ts";

export interface UrlState {
  code: string | null;
  proj: ProjectionMode;
  p: number | null;
}

const STRICT_INT_RE = /^\d+$/;

function parseProjection(raw: string | null): ProjectionMode {
  if (raw === "mercator") return "mercator";
  return "globe";
}

function parsePrecisionLock(raw: string | null): number | null {
  if (!raw || !STRICT_INT_RE.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < MIN_PRECISION || value > MAX_PRECISION) {
    return null;
  }
  return value;
}

/**
 * Safely parses a URL hash fragment into {@link UrlState}.
 * Invalid or malformed parameters are ignored without throwing.
 */
export function parseHashState(hash: string): UrlState {
  const cleaned = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!cleaned) {
    return { code: null, proj: "globe", p: null };
  }

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(cleaned);
  } catch {
    return { code: null, proj: "globe", p: null };
  }

  const rawCode = params.get("code");
  const code = rawCode && isValid(rawCode) ? normalize(rawCode) : null;
  const proj = parseProjection(params.get("proj"));
  const p = parsePrecisionLock(params.get("p"));

  return { code, proj, p };
}

/**
 * Serializes {@link UrlState} to a `#...` hash string.
 * Omits `code` when null/invalid and omits `p` when auto-precision is active.
 */
export function serializeHashState(state: Partial<UrlState>): string {
  const params = new URLSearchParams();

  if (state.code && isValid(state.code)) {
    params.set("code", normalize(state.code));
  }

  const proj: ProjectionMode = state.proj === "mercator" ? "mercator" : "globe";
  params.set("proj", proj);

  if (
    typeof state.p === "number" &&
    Number.isInteger(state.p) &&
    state.p >= MIN_PRECISION &&
    state.p <= MAX_PRECISION
  ) {
    params.set("p", String(state.p));
  }

  return `#${params.toString()}`;
}

/**
 * Chooses a fitting MapLibre zoom level for inspecting a zone of `precision`.
 * Matches `autoPrecisionForZoom()` bands so the zone is nicely framed.
 */
export function zoomForPrecision(precision: number): number {
  if (!Number.isFinite(precision) || precision <= 1) {
    return 1.5;
  }
  const p = Math.min(MAX_PRECISION, Math.round(precision));
  return Math.min(22, 2 * p - 1);
}
