/**
 * Submit-only geocoding client with a pluggable interface.
 *
 * Defaults to OpenStreetMap Nominatim (`format=jsonv2&limit=5`).
 * Per OSM usage policy, callers MUST invoke `search()` only on explicit user submit
 * (never on keystrokes / autocomplete).
 */

export const NOMINATIM_ENDPOINT = "https://nominatim.openstreetmap.org/search";
export const NOMINATIM_ATTRIBUTION = "© OpenStreetMap contributors";
export const DEFAULT_GEOCODE_LIMIT = 5;
export const DEFAULT_GEOCODE_TIMEOUT_MS = 8000;

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lon: number;
  type?: string;
  category?: string;
}

export interface GeocodeOptions {
  signal?: AbortSignal;
  limit?: number;
  timeoutMs?: number;
  acceptLanguage?: string;
}

export interface Geocoder {
  readonly id: string;
  readonly attribution: string;
  search(query: string, options?: GeocodeOptions): Promise<GeocodeResult[]>;
}

export type GeocoderErrorCode =
  | "aborted"
  | "timeout"
  | "http"
  | "network"
  | "invalid-response";

export class GeocoderError extends Error {
  readonly code: GeocoderErrorCode;
  readonly status?: number;

  constructor(code: GeocoderErrorCode, message: string, status?: number) {
    super(message);
    this.name = "GeocoderError";
    this.code = code;
    this.status = status;
  }
}

export interface NominatimGeocoderConfig {
  endpoint?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  defaultLimit?: number;
}

interface RawNominatimItem {
  display_name?: unknown;
  lat?: unknown;
  lon?: unknown;
  type?: unknown;
  category?: unknown;
}

/**
 * Parses and validates a Nominatim `jsonv2` payload, keeping only finite in-range coordinates.
 */
export function parseNominatimResponse(payload: unknown): GeocodeResult[] {
  if (!Array.isArray(payload)) {
    throw new GeocoderError(
      "invalid-response",
      "Unexpected response from geocoding service.",
    );
  }

  const results: GeocodeResult[] = [];
  for (const item of payload as RawNominatimItem[]) {
    if (!item || typeof item !== "object") continue;
    const lat = typeof item.lat === "string" ? Number(item.lat) : Number.NaN;
    const lon = typeof item.lon === "string" ? Number(item.lon) : Number.NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;

    const displayName =
      typeof item.display_name === "string" && item.display_name.trim()
        ? item.display_name.trim()
        : `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

    results.push({
      displayName,
      lat,
      lon,
      type: typeof item.type === "string" ? item.type : undefined,
      category: typeof item.category === "string" ? item.category : undefined,
    });
  }
  return results;
}

/**
 * Creates a Nominatim-backed {@link Geocoder} instance.
 */
export function createNominatimGeocoder(
  config: NominatimGeocoderConfig = {},
): Geocoder {
  const endpoint = config.endpoint ?? NOMINATIM_ENDPOINT;
  const fetchImpl = config.fetchFn ?? fetch;
  const defaultTimeoutMs = config.timeoutMs ?? DEFAULT_GEOCODE_TIMEOUT_MS;
  const defaultLimit = config.defaultLimit ?? DEFAULT_GEOCODE_LIMIT;

  return {
    id: "nominatim",
    attribution: NOMINATIM_ATTRIBUTION,

    async search(query: string, options: GeocodeOptions = {}): Promise<GeocodeResult[]> {
      const trimmed = query.trim();
      if (!trimmed) {
        return [];
      }

      if (options.signal?.aborted) {
        throw new GeocoderError("aborted", "Search cancelled.");
      }

      const limit = Math.max(1, Math.min(10, Math.round(options.limit ?? defaultLimit)));
      const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;

      const params = new URLSearchParams({
        format: "jsonv2",
        limit: String(limit),
        q: trimmed,
      });
      const lang = options.acceptLanguage?.trim();
      if (lang) {
        params.set("accept-language", lang);
      }
      const url = `${endpoint}?${params.toString()}`;

      const controller = new AbortController();
      let timedOut = false;

      const onExternalAbort = () => {
        controller.abort();
      };
      if (options.signal) {
        options.signal.addEventListener("abort", onExternalAbort, { once: true });
      }

      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      try {
        let response: Response;
        try {
          response = await fetchImpl(url, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          });
        } catch {
          if (timedOut) {
            throw new GeocoderError(
              "timeout",
              "Address lookup timed out. Check your connection or search a Hexzone code / lat, lon.",
            );
          }
          if (options.signal?.aborted || controller.signal.aborted) {
            throw new GeocoderError("aborted", "Search cancelled.");
          }
          throw new GeocoderError(
            "network",
            "Offline or unable to reach OpenStreetMap Nominatim. Hexzone codes and lat, lon still work offline.",
          );
        }

        if (!response.ok) {
          if (response.status === 429) {
            throw new GeocoderError(
              "http",
              "Geocoding rate limit reached (HTTP 429). Please wait a moment and try again.",
              429,
            );
          }
          throw new GeocoderError(
            "http",
            `Geocoding service returned HTTP ${response.status}.`,
            response.status,
          );
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new GeocoderError(
            "invalid-response",
            "Could not parse response from geocoding service.",
          );
        }

        return parseNominatimResponse(payload);
      } finally {
        clearTimeout(timer);
        if (options.signal) {
          options.signal.removeEventListener("abort", onExternalAbort);
        }
      }
    },
  };
}

export const defaultGeocoder: Geocoder = createNominatimGeocoder();
