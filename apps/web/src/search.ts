/**
 * Pure, framework-free unified search parser for Hexzone.
 *
 * Classifies user input into:
 * - `empty`: blank / whitespace-only input
 * - `hexzone`: valid Hexzone code (formatted, triangle-prefixed, spaced, uppercase, or `hexzone:` URI)
 * - `latlon`: decimal, space-separated, signed, degree, or cardinal coordinates
 * - `error`: coordinate-like input with out-of-range or ambiguous values
 * - `address`: fallback free-text query for explicit-submit geocoding
 */

import { format, isValid, normalize, toUri } from "hexzone";

export type SearchErrorCode =
  | "ambiguous-direction"
  | "sign-and-cardinal-negative"
  | "sign-and-cardinal-positive"
  | "invalid-number"
  | "lat-and-lon-out-of-range"
  | "lat-out-of-range"
  | "lon-out-of-range"
  | "duplicate-lat-cardinal"
  | "duplicate-lon-cardinal";

export interface SearchErrorParams {
  token?: string;
  cardinal?: string;
  digits?: string;
  lat?: number;
  lon?: number;
}

export type SearchParseResult =
  | { kind: "empty" }
  | { kind: "hexzone"; canonical: string; formatted: string; uri: string; explicitUri: boolean; raw: string }
  | { kind: "latlon"; lat: number; lon: number; raw: string }
  | { kind: "error"; message: string; errorCode: SearchErrorCode; errorParams?: SearchErrorParams; raw: string }
  | { kind: "address"; query: string };

const EXPLICIT_PREFIX_RE = /^(?:hexzone:|[\u0394\u2206\u25b2\u25b3\u25b4\u25b5\u25b6\u25b7\u25bc\u25bd\u25be\u25bf\u25c0\u25c1\u25ec\u27c1])/i;

interface ParsedCoordToken {
  value: number;
  cardinal: "N" | "S" | "E" | "W" | null;
  hasSign: boolean;
  hasDegree: boolean;
  hasDecimal: boolean;
}

const COORD_TOKEN_RE =
  /^([NSEW])?\s*([+-])?(\d+(?:\.\d+)?|\.\d+)\s*([°º])?\s*([NSEW])?$/i;

interface TokenParseError {
  error: string;
  errorCode: SearchErrorCode;
  errorParams?: SearchErrorParams;
}

function parseCoordToken(rawToken: string): ParsedCoordToken | TokenParseError | null {
  const token = rawToken.trim();
  if (!token) return null;

  const match = COORD_TOKEN_RE.exec(token);
  if (!match) return null;

  const prefixCardinal = match[1]?.toUpperCase() as "N" | "S" | "E" | "W" | undefined;
  const sign = match[2];
  const digits = match[3];
  const degree = match[4];
  const suffixCardinal = match[5]?.toUpperCase() as "N" | "S" | "E" | "W" | undefined;

  if (prefixCardinal && suffixCardinal) {
    return {
      error: `Ambiguous direction in "${token}".`,
      errorCode: "ambiguous-direction",
      errorParams: { token },
    };
  }

  const cardinal = prefixCardinal ?? suffixCardinal ?? null;
  if (cardinal && sign === "-") {
    return {
      error: `Do not combine a negative sign with cardinal direction "${cardinal}".`,
      errorCode: "sign-and-cardinal-negative",
      errorParams: { cardinal },
    };
  }
  if (cardinal && sign === "+") {
    return {
      error: `Do not combine "+" with cardinal direction "${cardinal}".`,
      errorCode: "sign-and-cardinal-positive",
      errorParams: { cardinal },
    };
  }

  const mag = Number(digits);
  if (!Number.isFinite(mag)) {
    return {
      error: `Invalid coordinate number "${digits}".`,
      errorCode: "invalid-number",
      errorParams: { digits },
    };
  }

  let value = sign === "-" ? -mag : mag;
  if (cardinal === "S" || cardinal === "W") {
    value = -mag;
  }
  // Avoid displaying "-0"
  if (Object.is(value, -0)) {
    value = 0;
  }

  return {
    value,
    cardinal,
    hasSign: Boolean(sign),
    hasDegree: Boolean(degree),
    hasDecimal: digits.includes("."),
  };
}

function splitCoordinatePair(
  input: string,
): { first: string; second: string; hasComma: boolean } | null {
  // Normalize Unicode minus to ASCII hyphen-minus for parsing.
  const normalized = input.replace(/\u2212/g, "-").trim();

  if (normalized.includes(",")) {
    const parts = normalized.split(",");
    if (parts.length !== 2) return null;
    const first = parts[0].trim();
    const second = parts[1].trim();
    if (!first || !second) return null;
    return { first, second, hasComma: true };
  }

  // Split on whitespace, keeping cardinal/degree attached to their number.
  const pieces = normalized.split(/\s+/);
  if (pieces.length === 2) {
    return { first: pieces[0], second: pieces[1], hasComma: false };
  }
  // Handle forms like "37.7749° N 122.4194° W" (4 whitespace-separated tokens)
  if (pieces.length === 4) {
    const a = `${pieces[0]} ${pieces[1]}`;
    const b = `${pieces[2]} ${pieces[3]}`;
    return { first: a, second: b, hasComma: false };
  }
  // Handle forms like "37.7749 N 122.4194°W" (3 tokens)
  if (pieces.length === 3) {
    const tryA = parseCoordToken(`${pieces[0]} ${pieces[1]}`);
    const tryB = parseCoordToken(pieces[2]);
    if (tryA && !("error" in tryA) && tryB && !("error" in tryB)) {
      return { first: `${pieces[0]} ${pieces[1]}`, second: pieces[2], hasComma: false };
    }
    const tryC = parseCoordToken(pieces[0]);
    const tryD = parseCoordToken(`${pieces[1]} ${pieces[2]}`);
    if (tryC && !("error" in tryC) && tryD && !("error" in tryD)) {
      return { first: pieces[0], second: `${pieces[1]} ${pieces[2]}`, hasComma: false };
    }
  }

  return null;
}

function isLatCardinal(c: "N" | "S" | "E" | "W" | null): boolean {
  return c === "N" || c === "S";
}

function isLonCardinal(c: "N" | "S" | "E" | "W" | null): boolean {
  return c === "E" || c === "W";
}

function validateLatLon(
  lat: number,
  lon: number,
  raw: string,
): SearchParseResult {
  const latOk = lat >= -90 && lat <= 90;
  const lonOk = lon >= -180 && lon <= 180;

  if (!latOk && !lonOk) {
    return {
      kind: "error",
      message: `Latitude (${lat}) must be in [-90, 90] and longitude (${lon}) must be in [-180, 180].`,
      errorCode: "lat-and-lon-out-of-range",
      errorParams: { lat, lon },
      raw,
    };
  }
  if (!latOk) {
    return {
      kind: "error",
      message: `Latitude (${lat}) is out of range. Expected a value between -90 and 90.`,
      errorCode: "lat-out-of-range",
      errorParams: { lat },
      raw,
    };
  }
  if (!lonOk) {
    return {
      kind: "error",
      message: `Longitude (${lon}) is out of range. Expected a value between -180 and 180.`,
      errorCode: "lon-out-of-range",
      errorParams: { lon },
      raw,
    };
  }
  return { kind: "latlon", lat, lon, raw };
}

function parseLatLon(
  raw: string,
  options: { requireExplicitMarker: boolean },
): SearchParseResult | null {
  const pair = splitCoordinatePair(raw);
  if (!pair) return null;

  const a = parseCoordToken(pair.first);
  const b = parseCoordToken(pair.second);
  if (!a || !b) return null;

  if ("error" in a) {
    return {
      kind: "error",
      message: a.error,
      errorCode: a.errorCode,
      errorParams: a.errorParams,
      raw,
    };
  }
  if ("error" in b) {
    return {
      kind: "error",
      message: b.error,
      errorCode: b.errorCode,
      errorParams: b.errorParams,
      raw,
    };
  }

  const hasExplicitMarker =
    pair.hasComma ||
    raw.includes("\u2212") ||
    a.hasSign ||
    b.hasSign ||
    a.hasDegree ||
    b.hasDegree ||
    a.hasDecimal ||
    b.hasDecimal ||
    a.cardinal !== null ||
    b.cardinal !== null;

  if (options.requireExplicitMarker && !hasExplicitMarker) {
    return null;
  }

  // Handle cardinal directions (including E/W first).
  if (a.cardinal !== null || b.cardinal !== null) {
    if (isLatCardinal(a.cardinal) && isLatCardinal(b.cardinal)) {
      return {
        kind: "error",
        message: "Both coordinates specify latitude (N/S). Expected one latitude and one longitude.",
        errorCode: "duplicate-lat-cardinal",
        raw,
      };
    }
    if (isLonCardinal(a.cardinal) && isLonCardinal(b.cardinal)) {
      return {
        kind: "error",
        message: "Both coordinates specify longitude (E/W). Expected one latitude and one longitude.",
        errorCode: "duplicate-lon-cardinal",
        raw,
      };
    }
    if (isLonCardinal(a.cardinal) || isLatCardinal(b.cardinal)) {
      return validateLatLon(b.value, a.value, raw);
    }
    return validateLatLon(a.value, b.value, raw);
  }

  return validateLatLon(a.value, b.value, raw);
}

/**
 * Parses a unified search string into a typed action.
 *
 * Explicit coordinate syntax (comma, decimal, sign, degree, or cardinal direction)
 * is checked before `isValid()` so strings like `12 -34` or `37.7, -122.4` are
 * always treated as coordinates rather than stripped Hexzone codes.
 * Plain ambiguous hex strings like `"100"`, `"42"`, or `"12 34"` match `hexzone`
 * first. The UI offers a one-click "Search as address instead" action unless
 * the input carries an explicit `hexzone:` URI or triangle prefix.
 */
export function parseSearchInput(input: string): SearchParseResult {
  const raw = input.trim();
  if (!raw) {
    return { kind: "empty" };
  }

  const explicitCoords = parseLatLon(raw, { requireExplicitMarker: true });
  if (explicitCoords) {
    return explicitCoords;
  }

  if (isValid(raw)) {
    const canonical = normalize(raw);
    return {
      kind: "hexzone",
      canonical,
      formatted: format(canonical),
      uri: toUri(canonical),
      explicitUri: EXPLICIT_PREFIX_RE.test(raw),
      raw,
    };
  }

  // Catch bare numeric pairs that aren't valid Hexzone codes (e.g., "0 0", "90 180", "95 20").
  const implicitCoords = parseLatLon(raw, { requireExplicitMarker: false });
  if (implicitCoords) {
    return implicitCoords;
  }

  return { kind: "address", query: raw };
}
