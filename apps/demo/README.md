# Hexzone Interactive Map Demo (`apps/demo`)

Local interactive map demo powered by Vite, React, TypeScript, MapLibre GL JS v5, and the browser-safe TypeScript SDK in [`implementations/ts/`](../../implementations/ts/).

## Features (Phase B)

- **Globe ↔ 2D Mercator toggle** using MapLibre GL JS v5 (starts in `globe` projection so all 8 spherical octants are visible when zoomed out).
- **Keyless basemap with offline fallback**: uses OpenFreeMap Positron (`https://tiles.openfreemap.org/styles/positron`) with proper attribution and automatically falls back to a built-in graticule style if the remote style fails to load.
- **Hexzone ↔ GeoJSON adapter** ([`src/hexzoneGeoJson.ts`](src/hexzoneGeoJson.ts)): swaps `[lat, lon]` to closed RFC 7946 `[lon, lat]` rings, uses adaptive `segmentsPerEdge`, and expands pole-touching zones (`10..0`–`80..0`) across `[lonMin, lonMax]` in `mercator` mode while emitting curved triangles natively in `globe` mode.
- **Viewport BFS grid generator** ([`src/viewportGrid.ts`](src/viewportGrid.ts)): maps zoom level to precision (`Auto` 1–12 or manual lock 1–16), traverses outward from the viewport center via `allNeighbors` (safe at poles, antimeridian, and wide globe views), and caps rendered cells (`maxCells = 1500`) so the app stays responsive.
- **Hover & click inspection**: hover highlights the triangle and displays its formatted code; click selects a zone, highlights its edge and vertex neighbors, and shows its formatted code, canonical code, precision, and centroid.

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

- **Phase C**: Unified search/geocoding, scale readouts (area/edge length), copy buttons, and parent/child navigation controls.
- **Phase D**: PWA manifest, service worker, and hosting configuration.
