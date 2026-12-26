# Hexzone Interactive Map Demo (`apps/demo`)

Local interactive map demo powered by Vite, React, TypeScript, MapLibre GL JS v5, and the browser-safe TypeScript SDK in [`implementations/ts/`](../../implementations/ts/).

## Features (Phase B + Phase C)

- **Globe ↔ 2D Mercator toggle** using MapLibre GL JS v5 (starts in `globe` projection so all 8 spherical octants are visible when zoomed out).
- **Keyless basemap with offline fallback**: uses OpenFreeMap Positron (`https://tiles.openfreemap.org/styles/positron`) with proper attribution and automatically falls back to a built-in graticule style if the remote style fails to load.
- **Hexzone ↔ GeoJSON adapter** ([`src/hexzoneGeoJson.ts`](src/hexzoneGeoJson.ts)): swaps `[lat, lon]` to closed RFC 7946 `[lon, lat]` rings, uses adaptive `segmentsPerEdge`, and expands pole-touching zones (`10..0`–`80..0`) across `[lonMin, lonMax]` in `mercator` mode while emitting curved triangles natively in `globe` mode.
- **Viewport BFS grid generator** ([`src/viewportGrid.ts`](src/viewportGrid.ts)): maps zoom level to precision (`Auto` 1–12 or manual lock 1–16), traverses outward from the viewport center via `allNeighbors` (safe at poles, antimeridian, and wide globe views), and caps rendered cells (`maxCells = 1500`) so the app stays responsive.
- **Unified search bar** ([`src/search.ts`](src/search.ts), [`src/geocoder.ts`](src/geocoder.ts)):
  - Accepts formatted, spaced, or uppercase Hexzone codes (e.g., `1a4c9-e2`, `1A4C9 E2`).
  - Accepts decimal, space-separated, signed, degree, and cardinal coordinates (e.g., `37.7749, -122.4194`, `37.7749° N, 122.4194° W`, `37.7749N 122.4194W`) with strict range validation (`lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`) so out-of-range coordinates report inline errors instead of falling through.
  - Hexzone code and coordinate searches work **100% offline**.
  - Short numeric queries like `100` or `42` match valid Hexzone codes first and display a **“Search as address instead”** chip to send the query to Nominatim when desired.
  - Free-text address lookup uses OpenStreetMap **Nominatim** (`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5`) **strictly on explicit submit** (never keystroke autocomplete), cancels superseded requests via `AbortController`, handles timeouts/offline/rate-limit errors inline, and displays `© OpenStreetMap contributors` attribution.
- **Rich zone inspector & scale helpers** ([`src/zoneInfo.ts`](src/zoneInfo.ts)):
  - Formatted code, canonical code, FR-12 `uint64` hex ID (`0x...` for `p <= 16`), precision level, centroid, and approximate Earth area / edge length (`R = 6,371.0088 km`, matching `docs/COMPARISONS.md §4`).
  - One-click **Copy code**, **Copy lat/lon**, and **Copy link** buttons with brief `Copied!` feedback.
  - **Parent** navigation button (with parent outline preview on hover), **Zoom to children** button (`+1` precision up to `16`), collapsible `0–f` child chips, and clickable `W` / `E` / `B` edge neighbor chips to walk across adjacent triangles.
- **Shareable URL hash state** ([`src/urlState.ts`](src/urlState.ts)): syncs `#code=<canonical>&proj=<globe|mercator>&p=<1..16 optional>` via `history.replaceState` (no history spam), omits `p` in Auto mode, ignores invalid parameters safely, and flies to `#code=...` on initial load.

## Commands

Run from `apps/demo/`:

```sh
npm install
npm run dev
```

Vite prints the local URL (typically `http://localhost:5173/`).

Other checks:

```sh
npx tsc --noEmit
npx tsc -p ../../implementations/ts/tsconfig.json --noEmit
npm run build
npm test
```

## Roadmap

- **Phase D**: PWA manifest, service worker, and hosting configuration.
