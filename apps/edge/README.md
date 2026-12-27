# Hexzone Edge Worker (`apps/edge`)

Cloudflare Worker serving `https://tiles.hexzone.org` as a secret-backed, edge-cached proxy for Hexzone's optional ArcGIS World Imagery satellite basemap.

- Keeps `ARCGIS_API_KEY` strictly server-side as a Cloudflare Worker secret (never shipped in `apps/demo`'s browser bundle).
- Enforces an exact `Origin` / `Referer` allowlist (`ALLOWED_ORIGINS`).
- Validates `/tiles/{z}/{y}/{x}` integer bounds (`0 <= z <= 19`, `0 <= x, y < 2^z`).
- Normalizes cache keys (ignoring query strings) and caches tiles at Cloudflare's edge (`7d` `s-maxage`, `1d` browser `max-age`).
- Forwards `Referer: https://hexzone.org/` to ArcGIS so referrer-restricted ArcGIS keys continue working through the proxy.

## Deploy

From `apps/edge/`:

```sh
npx wrangler login
npx wrangler secret put ARCGIS_API_KEY
npx wrangler deploy
```

Then enable the satellite toggle on GitHub Pages by setting the **repository variable** (not secret — it is just a public URL):

```sh
gh variable set VITE_SATELLITE_TILE_URL --body "https://tiles.hexzone.org/tiles/{z}/{y}/{x}"
gh workflow run "Deploy Docs & Explorer" --ref main
```

## Testing

```sh
node --test tests/*.test.ts
```
