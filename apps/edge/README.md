# Hexzone Edge Worker (`apps/edge`)

Cloudflare Worker serving `https://tiles.hexzone.org` as a secret-backed, edge-cached proxy for Hexzone's optional ArcGIS World Imagery satellite basemap.

- Keeps `ARCGIS_API_KEY` strictly server-side as a Cloudflare Worker secret (never shipped in `apps/web`'s browser bundle).
- Enforces an exact `Origin` / `Referer` allowlist (`ALLOWED_ORIGINS`).
- Validates `/tiles/{z}/{y}/{x}` integer bounds (`0 <= z <= 19`, `0 <= x, y < 2^z`).
- Normalizes cache keys (ignoring query strings) and caches tiles at Cloudflare's edge (`7d` `s-maxage`, `1d` browser `max-age`).
- Forwards `Referer: https://hexzone.org/` to ArcGIS so referrer-restricted ArcGIS keys continue working through the proxy.

## Automated Deploy (GitHub Actions)

[`.github/workflows/deploy-edge.yml`](../../.github/workflows/deploy-edge.yml) runs tests and deploys automatically on pushes to `main` touching `apps/edge/**` once you set:

- **Repository secret `CLOUDFLARE_API_TOKEN`**, scoped to:
  - `Account` → `Workers Scripts` → `Edit`
  - `Zone` → `Workers Routes` → `Edit` (`hexzone.org`)
  - `Zone` → `Zone` → `Read` (`hexzone.org`)
  - `Zone` → `DNS` → `Edit` (`hexzone.org`, required for managing the custom domain)
- **Repository variable `CLOUDFLARE_ACCOUNT_ID`** *(optional if the token covers a single account)*

`ARCGIS_API_KEY` stays strictly in **Cloudflare Worker secrets**. GitHub Actions never reads or overwrites it.

## Manual Deploy

From `apps/edge/` using [`justfile`](justfile) (or from the repository root with the `edge::` prefix):

```sh
just login
just secret-arcgis
just deploy
```

Then enable the satellite toggle on GitHub Pages by setting the **repository variable** (not secret, it is just a public URL):

```sh
gh variable set VITE_SATELLITE_TILE_URL --body "https://tiles.hexzone.org/tiles/{z}/{y}/{x}"
gh workflow run "Deploy Docs & Explorer" --ref main
```

## Testing

```sh
just test
```

From the repository root, run `just edge::test`.
