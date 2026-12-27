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
    const body = await res.text();
    assert.equal(body.includes("top-secret-xyz"), false);
  });
});
