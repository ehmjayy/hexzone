/**
 * Cloudflare Worker proxy for Hexzone's optional ArcGIS World Imagery tiles.
 *
 * Keeps `ARCGIS_API_KEY` strictly server-side as a Cloudflare Worker secret,
 * enforces an exact Origin/Referer allowlist, validates tile coordinates, and
 * caches tiles at Cloudflare's edge.
 */

export interface RateLimiterLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface EdgeEnv {
  ARCGIS_API_KEY?: string;
  ALLOWED_ORIGINS?: string;
  ARCGIS_REFERER?: string;
  TILE_RATE_LIMITER?: RateLimiterLike;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export interface TileCacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

interface WorkerDeps {
  fetchImpl?: typeof fetch;
  cache?: TileCacheLike | null;
}

const MAX_ZOOM = 19;
const UPSTREAM_TIMEOUT_MS = 10_000;
const RATE_LIMIT_RETRY_AFTER_SECONDS = "60";
const DEFAULT_ALLOWED_ORIGINS =
  "https://hexzone.org,https://www.hexzone.org,https://beta.hexzone.org";
const DEFAULT_ARCGIS_REFERER = "https://hexzone.org/";
const TILE_ROUTE_RE = /^\/tiles\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})$/;
const TILE_CACHE_CONTROL = "public, max-age=86400, s-maxage=604800";

function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const source = raw?.trim() ? raw : DEFAULT_ALLOWED_ORIGINS;
  const origins = new Set<string>();
  for (const part of source.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed origin entries.
    }
  }
  return origins;
}

function extractRequestOrigin(request: Request): string | null {
  const originHeader = request.headers.get("Origin");
  if (originHeader) {
    try {
      return new URL(originHeader).origin;
    } catch {
      return null;
    }
  }

  const refererHeader = request.headers.get("Referer");
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin;
    } catch {
      return null;
    }
  }

  return null;
}

function jsonResponse(body: Record<string, unknown>, status: number, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(body), { status, headers });
}

function applyCorsHeaders(headers: Headers, allowedOrigin: string): void {
  headers.set("Access-Control-Allow-Origin", allowedOrigin);
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Vary", "Origin, Referer");
  headers.set("X-Content-Type-Options", "nosniff");
}

function parseTileCoords(pathname: string): { z: number; y: number; x: number } | null | "out-of-range" {
  const match = TILE_ROUTE_RE.exec(pathname);
  if (!match) return null;

  const z = Number.parseInt(match[1], 10);
  const y = Number.parseInt(match[2], 10);
  const x = Number.parseInt(match[3], 10);

  if (!Number.isInteger(z) || z < 0 || z > MAX_ZOOM) {
    return "out-of-range";
  }

  const maxIndex = 1 << z;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= maxIndex || y < 0 || y >= maxIndex) {
    return "out-of-range";
  }

  return { z, y, x };
}

function getDefaultCache(): TileCacheLike | null {
  const cacheStorage = (globalThis as { caches?: { default?: TileCacheLike } }).caches;
  return cacheStorage?.default ?? null;
}

export function createEdgeHandler(deps: WorkerDeps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;

  return async function handleRequest(
    request: Request,
    env: EdgeEnv,
    ctx: WorkerExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse({ error: "Method not allowed" }, 405, { Allow: "GET, HEAD" });
      }
      return jsonResponse({ ok: true, service: "hexzone-edge" }, 200, {
        "Cache-Control": "no-store",
      });
    }

    const tileCoords = parseTileCoords(url.pathname);
    if (tileCoords === null) {
      return jsonResponse({ error: "Not found" }, 404);
    }

    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
    const requestOrigin = extractRequestOrigin(request);
    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
      return jsonResponse({ error: "Forbidden origin" }, 403, { Vary: "Origin, Referer" });
    }

    if (request.method === "OPTIONS") {
      const headers = new Headers();
      applyCorsHeaders(headers, requestOrigin);
      headers.set("Access-Control-Max-Age", "86400");
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      const headers = new Headers({ Allow: "GET, HEAD, OPTIONS" });
      applyCorsHeaders(headers, requestOrigin);
      return jsonResponse({ error: "Method not allowed" }, 405, headers);
    }

    if (tileCoords === "out-of-range") {
      const headers = new Headers();
      applyCorsHeaders(headers, requestOrigin);
      return jsonResponse({ error: "Tile coordinates out of range" }, 400, headers);
    }

    const { z, y, x } = tileCoords;
    const apiKey = env.ARCGIS_API_KEY?.trim();
    if (!apiKey) {
      const headers = new Headers();
      applyCorsHeaders(headers, requestOrigin);
      return jsonResponse({ error: "Satellite imagery is not configured" }, 503, headers);
    }

    const cache = deps.cache === undefined ? getDefaultCache() : deps.cache;
    // Normalized cache key ignores query parameters to prevent cache busting.
    const cacheKey = new Request(`https://tiles.hexzone.org/tiles/${z}/${y}/${x}`, {
      method: "GET",
    });

    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const headers = new Headers(cached.headers);
        applyCorsHeaders(headers, requestOrigin);
        return new Response(request.method === "HEAD" ? null : cached.body, {
          status: cached.status,
          headers,
        });
      }
    }

    if (env.TILE_RATE_LIMITER) {
      const rateLimitKey = request.headers.get("CF-Connecting-IP")?.trim() || requestOrigin;
      const { success } = await env.TILE_RATE_LIMITER.limit({ key: rateLimitKey });
      if (!success) {
        const headers = new Headers({
          "Cache-Control": "no-store",
          "Retry-After": RATE_LIMIT_RETRY_AFTER_SECONDS,
        });
        applyCorsHeaders(headers, requestOrigin);
        return jsonResponse({ error: "Rate limit exceeded" }, 429, headers);
      }
    }

    const upstreamUrl = `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}?token=${encodeURIComponent(apiKey)}`;
    const referer = env.ARCGIS_REFERER?.trim() || DEFAULT_ARCGIS_REFERER;

    let upstream: Response;
    try {
      upstream = await fetchImpl(upstreamUrl, {
        method: "GET",
        headers: { Referer: referer },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      const headers = new Headers({ "Cache-Control": "no-store" });
      applyCorsHeaders(headers, requestOrigin);
      return jsonResponse({ error: "Upstream tile request failed" }, 502, headers);
    }

    if (!upstream.ok) {
      const status = upstream.status === 404 ? 404 : 502;
      const headers = new Headers({ "Cache-Control": "no-store" });
      applyCorsHeaders(headers, requestOrigin);
      return jsonResponse(
        { error: status === 404 ? "Tile not found" : "Upstream tile request failed" },
        status,
        headers,
      );
    }

    const contentType = upstream.headers.get("Content-Type")?.trim() ?? "";
    if (!contentType.toLowerCase().startsWith("image/")) {
      const headers = new Headers({ "Cache-Control": "no-store" });
      applyCorsHeaders(headers, requestOrigin);
      return jsonResponse({ error: "Upstream returned non-image response" }, 502, headers);
    }

    const cacheHeaders = new Headers({
      "Content-Type": contentType,
      "Cache-Control": TILE_CACHE_CONTROL,
      "X-Content-Type-Options": "nosniff",
    });
    const etag = upstream.headers.get("ETag");
    if (etag) cacheHeaders.set("ETag", etag);

    const body = await upstream.arrayBuffer();
    if (cache) {
      const toCache = new Response(body.slice(0), { status: 200, headers: cacheHeaders });
      ctx.waitUntil(cache.put(cacheKey, toCache));
    }

    const responseHeaders = new Headers(cacheHeaders);
    applyCorsHeaders(responseHeaders, requestOrigin);
    return new Response(request.method === "HEAD" ? null : body, {
      status: 200,
      headers: responseHeaders,
    });
  };
}

export default {
  fetch: createEdgeHandler(),
};
