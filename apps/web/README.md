# Hexzone Website & Interactive Explorer (`apps/web`)

Published website and interactive map explorer powered by Vite, React, TypeScript, MapLibre GL JS v5, and the browser-safe TypeScript SDK in [`implementations/ts/`](../../implementations/ts/).

## Site Structure

- **`/` (Explorer, Primary Landing Page)**: Full-viewport interactive 3D globe and 2D Mercator map with live Hexzone grid, search (codes, coordinates, Nominatim addresses), zone inspector, and shareable `#code=...&proj=...&p=...` hash URLs.
- **`/docs` (Documentation)**: Renders the canonical repository docs directly (`docs/CONCEPTS.md`, `SPEC.md`, `docs/COMPARISONS.md`, `REQUIREMENTS.md`) with a persistent table of contents and cross-document navigation.
- **`/resources` (Resources & Implementations)**: Live browser-local Hexzone code/coordinate/`uint64` inspector, Earth precision scale table, documentation for all 5 SDKs (TypeScript, Python, Rust, Go, Kotlin), and downloadable canonical `test-vectors/` artifacts.

## Features (Phase B + Phase C)

- **Globe ↔ 2D Mercator toggle** using MapLibre GL JS v5 (starts in `globe` projection so all 8 spherical octants are visible when zoomed out).
- **Keyless basemap with offline fallback**: uses OpenFreeMap Dark (`https://tiles.openfreemap.org/styles/dark`) with proper attribution and automatically falls back to a built-in graticule style if the remote style fails to load.
- **Optional satellite toggle**: when `VITE_SATELLITE_TILE_URL` is configured (for example pointing to the [`apps/edge`](../edge/) Cloudflare Worker proxy `https://tiles.hexzone.org/tiles/{z}/{y}/{x}`, keeping API keys strictly server-side), a **Map / Satellite** toggle appears in the top-right bar to layer satellite imagery beneath the Hexzone grid and labels. It is loaded lazily on first toggle and hidden when unset so the site stays zero-config out of the box.
- **Hexzone ↔ GeoJSON adapter** ([`src/hexzoneGeoJson.ts`](src/hexzoneGeoJson.ts)): swaps `[lat, lon]` to closed RFC 7946 `[lon, lat]` rings, uses adaptive `segmentsPerEdge`, and expands pole-touching zones (`10..0`–`80..0`) across `[lonMin, lonMax]` in both `mercator` and `globe` modes so meridians stay straight into the poles under MapLibre's Web Mercator GeoJSON tiling.
- **Viewport BFS grid generator** ([`src/viewportGrid.ts`](src/viewportGrid.ts)): maps zoom level to precision (`Auto` 1–12 or manual lock 1–16), traverses outward from the viewport center via `allNeighbors` (safe at poles, antimeridian, and wide globe views), and caps rendered cells (`maxCells = 1500`) so the app stays responsive.
- **Unified search bar** ([`src/search.ts`](src/search.ts), [`src/geocoder.ts`](src/geocoder.ts)):
  - Accepts formatted, triangle-prefixed, `hexzone:` URI, spaced, or uppercase Hexzone codes (e.g., `△1a4c9-e2`, `hexzone:1a4c9e2`, `1A4C9 E2`).
  - Accepts decimal, space-separated, signed, degree, and cardinal coordinates (e.g., `37.7749, -122.4194`, `37.7749° N, 122.4194° W`, `37.7749N 122.4194W`) with strict range validation (`lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`) so out-of-range coordinates report inline errors instead of falling through.
  - Hexzone code and coordinate searches work **100% offline**.
  - Short numeric queries like `100` or `42` match valid Hexzone codes first and display a **“Search as address instead”** chip to send the query to Nominatim when desired.
  - Free-text address lookup uses OpenStreetMap **Nominatim** (`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5`) **strictly on explicit submit** (never keystroke autocomplete), cancels superseded requests via `AbortController`, handles timeouts/offline/rate-limit errors inline, and displays `© OpenStreetMap contributors` attribution.
- **Rich zone inspector & scale helpers** ([`src/zoneInfo.ts`](src/zoneInfo.ts)):
  - Formatted code, canonical code, FR-12 `uint64` hex ID (`0x...` for `p <= 16`), precision level, centroid, and approximate Earth area / edge length (`R = 6,371.0088 km`, matching `docs/COMPARISONS.md §4`).
  - One-click **Copy code** options (**Human** `△1a4c9-e2b70-f3`, **Canonical** `1a4c9e2b70f3`, **URI** `hexzone:1a4c9e2b70f3`), plus **Copy lat/lon** and **Copy link** buttons with brief `Copied!` feedback.
  - **Parent** navigation button (with parent outline preview on hover), **Zoom to children** button (`+1` precision up to `16`), collapsible `0–f` child chips, and clickable `W` / `E` / `B` edge neighbor chips to walk across adjacent triangles.
- **Shareable URL hash state** ([`src/urlState.ts`](src/urlState.ts)): syncs `#code=<canonical>&proj=<globe|mercator>&p=<1..16 optional>` via `history.replaceState` (no history spam), omits `p` in Auto mode, ignores invalid parameters safely, and flies to `#code=...` on initial load.

## Commands

Run from `apps/web/` using [`justfile`](justfile):

```sh
just install
just dev
```

Vite prints the local URL (typically `http://localhost:5173/`).

Other checks (from `apps/web/`):

```sh
just typecheck
just build
just test
```

From the repository root, prefix with `web::` (for example `just web::dev`, `just web::typecheck`, `just web::build`, `just web::test`, and `just ts::build`).

## Publishing & Static Hosting

`npm run build` outputs a self-contained static site into `apps/web/dist/`, including:
- Pre-generated route entry HTMLs (`/docs/*`, `/resources/*`) and `404.html` SPA fallback.
- `.nojekyll` for GitHub Pages compatibility.
- Canonical `test-vectors/*.json`, `verify.mjs`, and `generate.py` copied under `dist/test-vectors/`.

To deploy under a subpath (such as `https://<user>.github.io/hexzone/`), set `VITE_BASE_PATH` at build time:

```sh
VITE_BASE_PATH=/hexzone/ npm run build
```
