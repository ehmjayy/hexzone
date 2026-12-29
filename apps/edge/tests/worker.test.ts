import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createEdgeHandler,
  type TileCacheLike,
  type WorkerExecutionContext,
} from "../src/index.ts";

function createTestContext(): { ctx: WorkerExecutionContext; pending: Promise<unknown>[] } {
  const pending: Promise<unknown>[] = [];
  return {
    pending,
    ctx: {
      waitUntil(promise) {
        pending.push(promise);
      },
    },
  };
}

function createMemoryCache(): TileCacheLike & { store: Map<string, Response> } {
  const store = new Map<string, Response>();
  return {
    store,
    async match(request) {
      const hit = store.get(request.url);
      return hit ? hit.clone() : undefined;
    },
    async put(request, response) {
      store.set(request.url, response.clone());
    },
  };
}

describe("hexzone-edge worker", () => {
  it("responds to /health without requiring origin or secret", async () => {
    const handler = createEdgeHandler({ cache: null });
    const { ctx } = createTestContext();
    const res = await handler(new Request("https://tiles.hexzone.org/health"), {}, ctx);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, service: "hexzone-edge" });
  });

  it("rejects missing, malformed, and lookalike origins", async () => {
    const handler = createEdgeHandler({ cache: null });
    const { ctx } = createTestContext();
    const env = { ARCGIS_API_KEY: "secret-key" };

    for (const headers of [
      {},
      { Origin: "https://evil.example" },
      { Origin: "https://hexzone.org.evil.example" },
      { Referer: "https://hexzone.org.evil.example/map" },
    ]) {
      const res = await handler(
        new Request("https://tiles.hexzone.org/tiles/1/0/0", { headers }),
        env,
        ctx,
      );
      assert.equal(res.status, 403);
    }
  });

  it("validates tile coordinates and routes", async () => {
    const handler = createEdgeHandler({ cache: null });
    const { ctx } = createTestContext();
    const env = { ARCGIS_API_KEY: "secret-key" };
    const headers = { Referer: "https://hexzone.org/" };

    assert.equal(
      (await handler(new Request("https://tiles.hexzone.org/unknown", { headers }), env, ctx)).status,
      404,
    );
    assert.equal(
      (await handler(new Request("https://tiles.hexzone.org/tiles/20/0/0", { headers }), env, ctx)).status,
      400,
    );
    assert.equal(
      (await handler(new Request("https://tiles.hexzone.org/tiles/2/4/0", { headers }), env, ctx)).status,
      400,
    );
    assert.equal(
      (await handler(new Request("https://tiles.hexzone.org/tiles/2/0/4", { headers }), env, ctx)).status,
      400,
    );
  });

  it("returns 503 when ARCGIS_API_KEY is missing", async () => {
    const handler = createEdgeHandler({ cache: null });
    const { ctx } = createTestContext();
    const res = await handler(
      new Request("https://tiles.hexzone.org/tiles/0/0/0", {
        headers: { Origin: "https://hexzone.org" },
      }),
      {},
      ctx,
    );
    assert.equal(res.status, 503);
  });

  it("proxies upstream tile, forwards Referer, normalizes cache key, and caches response", async () => {
    const cache = createMemoryCache();
    let fetchCalls = 0;
    let seenUrl = "";
    let seenReferer = "";

    const handler = createEdgeHandler({
      cache,
      fetchImpl: async (input, init) => {
        fetchCalls++;
        seenUrl = String(input);
        seenReferer = new Headers(init?.headers).get("Referer") ?? "";
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg", ETag: '"tile-etag"' },
        });
      },
    });

    const { ctx, pending } = createTestContext();
    const env = { ARCGIS_API_KEY: "super-secret-token" };

    const res1 = await handler(
      new Request("https://tiles.hexzone.org/tiles/3/2/5?bust=1", {
        headers: { Origin: "https://hexzone.org" },
      }),
      env,
      ctx,
    );
    await Promise.all(pending);

    assert.equal(res1.status, 200);
    assert.equal(res1.headers.get("Access-Control-Allow-Origin"), "https://hexzone.org");
    assert.equal(res1.headers.get("Content-Type"), "image/jpeg");
    assert.equal(res1.headers.get("ETag"), '"tile-etag"');
    assert.equal(seenReferer, "https://hexzone.org/");
    assert.equal(
      seenUrl,
      "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/3/2/5?token=super-secret-token",
    );
    assert.equal(cache.store.has("https://tiles.hexzone.org/tiles/3/2/5"), true);

    // Second request with different query string hits the normalized cache entry.
    const res2 = await handler(
      new Request("https://tiles.hexzone.org/tiles/3/2/5?bust=2", {
        headers: { Referer: "https://www.hexzone.org/explorer" },
      }),
      env,
      ctx,
    );
    assert.equal(res2.status, 200);
    assert.equal(res2.headers.get("Access-Control-Allow-Origin"), "https://www.hexzone.org");
    assert.equal(fetchCalls, 1);

    // Beta origin is also allowed by default and shares the normalized cache entry.
    const res3 = await handler(
      new Request("https://tiles.hexzone.org/tiles/3/2/5", {
        headers: { Origin: "https://beta.hexzone.org" },
      }),
      env,
      ctx,
    );
    assert.equal(res3.status, 200);
    assert.equal(res3.headers.get("Access-Control-Allow-Origin"), "https://beta.hexzone.org");
    assert.equal(fetchCalls, 1);
  });

  it("never leaks ARCGIS_API_KEY on upstream errors", async () => {
    const handler = createEdgeHandler({
      cache: null,
      fetchImpl: async () => new Response("bad token=top-secret-xyz", { status: 403 }),
    });
    const { ctx } = createTestContext();
    const res = await handler(
      new Request("https://tiles.hexzone.org/tiles/1/0/0", {
        headers: { Origin: "https://hexzone.org" },
      }),
      { ARCGIS_API_KEY: "top-secret-xyz" },
      ctx,
    );
    assert.equal(res.status, 502);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    const body = await res.text();
    assert.equal(body.includes("top-secret-xyz"), false);
  });

  it("rejects upstream HTTP 200 non-image error payloads without caching", async () => {
    const cache = createMemoryCache();
    const handler = createEdgeHandler({
      cache,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { code: 498, message: "Invalid Token" } }), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        }),
    });
    const { ctx, pending } = createTestContext();
    const res = await handler(
      new Request("https://tiles.hexzone.org/tiles/2/1/1", {
        headers: { Origin: "https://hexzone.org" },
      }),
      { ARCGIS_API_KEY: "secret-key" },
      ctx,
    );
    await Promise.all(pending);

    assert.equal(res.status, 502);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.equal(cache.store.size, 0);
  });

  it("handles OPTIONS preflight, HEAD, and 405 Method Not Allowed", async () => {
    const cache = createMemoryCache();
    const handler = createEdgeHandler({
      cache,
      fetchImpl: async () =>
        new Response(new Uint8Array([9, 8, 7]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        }),
    });
    const { ctx, pending } = createTestContext();
    const env = { ARCGIS_API_KEY: "secret-key" };
    const headers = { Origin: "https://hexzone.org" };

    const optRes = await handler(
      new Request("https://tiles.hexzone.org/tiles/1/0/0", { method: "OPTIONS", headers }),
      env,
      ctx,
    );
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get("Access-Control-Allow-Origin"), "https://hexzone.org");
    assert.equal(optRes.headers.get("Access-Control-Allow-Methods"), "GET, HEAD, OPTIONS");
    assert.equal(optRes.headers.get("Access-Control-Max-Age"), "86400");

    const postRes = await handler(
      new Request("https://tiles.hexzone.org/tiles/1/0/0", { method: "POST", headers }),
      env,
      ctx,
    );
    assert.equal(postRes.status, 405);
    assert.equal(postRes.headers.get("Allow"), "GET, HEAD, OPTIONS");

    const healthPost = await handler(
      new Request("https://tiles.hexzone.org/health", { method: "POST" }),
      env,
      ctx,
    );
    assert.equal(healthPost.status, 405);
    assert.equal(healthPost.headers.get("Allow"), "GET, HEAD");

    const headRes = await handler(
      new Request("https://tiles.hexzone.org/tiles/1/0/0", { method: "HEAD", headers }),
      env,
      ctx,
    );
    await Promise.all(pending);
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get("Content-Type"), "image/jpeg");
    assert.equal((await headRes.arrayBuffer()).byteLength, 0);
  });

  it("maps upstream 404, 5xx, and network errors cleanly without caching", async () => {
    const { ctx } = createTestContext();
    const env = { ARCGIS_API_KEY: "secret-key" };
    const headers = { Origin: "https://hexzone.org" };

    const h404 = createEdgeHandler({
      cache: null,
      fetchImpl: async () => new Response("missing", { status: 404 }),
    });
    const r404 = await h404(new Request("https://tiles.hexzone.org/tiles/1/0/0", { headers }), env, ctx);
    assert.equal(r404.status, 404);
    assert.equal(r404.headers.get("Cache-Control"), "no-store");

    const h500 = createEdgeHandler({
      cache: null,
      fetchImpl: async () => new Response("boom", { status: 503 }),
    });
    const r500 = await h500(new Request("https://tiles.hexzone.org/tiles/1/0/0", { headers }), env, ctx);
    assert.equal(r500.status, 502);
    assert.equal(r500.headers.get("Cache-Control"), "no-store");

    const hNet = createEdgeHandler({
      cache: null,
      fetchImpl: async () => {
        throw new TypeError("network failure");
      },
    });
    const rNet = await hNet(new Request("https://tiles.hexzone.org/tiles/1/0/0", { headers }), env, ctx);
    assert.equal(rNet.status, 502);
    assert.equal(rNet.headers.get("Cache-Control"), "no-store");
  });

  it("supports custom ALLOWED_ORIGINS, z=19 bounds, and AbortSignal timeout", async () => {
    let seenSignal: AbortSignal | null | undefined;
    const handler = createEdgeHandler({
      cache: null,
      fetchImpl: async (_input, init) => {
        seenSignal = init?.signal;
        return new Response(new Uint8Array([1]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      },
    });
    const { ctx } = createTestContext();
    const env = {
      ARCGIS_API_KEY: "secret-key",
      ALLOWED_ORIGINS: "https://preview.example.com, not-a-url",
    };

    const blocked = await handler(
      new Request("https://tiles.hexzone.org/tiles/19/524287/524287", {
        headers: { Origin: "https://hexzone.org" },
      }),
      env,
      ctx,
    );
    assert.equal(blocked.status, 403);

    const allowed = await handler(
      new Request("https://tiles.hexzone.org/tiles/19/524287/524287", {
        headers: { Origin: "https://preview.example.com" },
      }),
      env,
      ctx,
    );
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "https://preview.example.com");
    assert.ok(seenSignal instanceof AbortSignal);

    const oob = await handler(
      new Request("https://tiles.hexzone.org/tiles/19/524288/0", {
        headers: { Origin: "https://preview.example.com" },
      }),
      env,
      ctx,
    );
    assert.equal(oob.status, 400);
  });

  it("enforces TILE_RATE_LIMITER when bound and returns uncached 429", async () => {
    const seenKeys: string[] = [];
    const handler = createEdgeHandler({
      cache: null,
      fetchImpl: async () => {
        throw new Error("should not call upstream when rate limited");
      },
    });
    const { ctx } = createTestContext();
    const res = await handler(
      new Request("https://tiles.hexzone.org/tiles/2/1/1", {
        headers: {
          Origin: "https://hexzone.org",
          "CF-Connecting-IP": "203.0.113.10",
        },
      }),
      {
        ARCGIS_API_KEY: "secret-key",
        TILE_RATE_LIMITER: {
          async limit({ key }) {
            seenKeys.push(key);
            return { success: false };
          },
        },
      },
      ctx,
    );
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.equal(res.headers.get("Retry-After"), "60");
    assert.deepEqual(seenKeys, ["203.0.113.10"]);
  });
});
