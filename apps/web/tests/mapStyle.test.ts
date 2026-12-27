import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ARCGIS_IMAGERY_ATTRIBUTION,
  ARCGIS_IMAGERY_MAX_ZOOM,
  HEXZONE_GLOBE_SKY,
  HEXZONE_GLOBE_SKY_LIGHT,
  LIGHT_MAP_PALETTE,
  MAP_PALETTE,
  OPENFREEMAP_DARK_STYLE,
  OPENFREEMAP_LIGHT_STYLE,
  createArcGisImagerySource,
  createFallbackStyle,
  createSatelliteImagerySource,
  getArcGisImageryTileUrl,
  getGlobeSky,
  getMapPalette,
  getOpenFreeMapStyle,
  resolveSatelliteTileUrl,
} from "../src/mapStyle.ts";

describe("ArcGIS imagery helpers", () => {
  it("builds a {z}/{y}/{x} tile URL with encoded token", () => {
    const url = getArcGisImageryTileUrl("  abc+def/123==  ");
    assert.equal(
      url,
      "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=abc%2Bdef%2F123%3D%3D",
    );
  });

  it("creates a MapLibre raster source with expected defaults and attribution", () => {
    const src = createArcGisImagerySource("test-token");
    assert.equal(src.type, "raster");
    assert.equal(src.tileSize, 256);
    assert.equal(src.maxzoom, ARCGIS_IMAGERY_MAX_ZOOM);
    assert.equal(src.attribution, ARCGIS_IMAGERY_ATTRIBUTION);
    assert.deepEqual(src.tiles, [
      "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=test-token",
    ]);
  });

  it("prefers proxy tile URL over direct ArcGIS API key", () => {
    const proxy = "https://tiles.hexzone.org/tiles/{z}/{y}/{x}";
    assert.equal(resolveSatelliteTileUrl(`  ${proxy}  `, "ignored-key"), proxy);
    assert.equal(
      resolveSatelliteTileUrl("", "local-key"),
      "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=local-key",
    );
    assert.equal(resolveSatelliteTileUrl(undefined, "   "), "");
    assert.deepEqual(createSatelliteImagerySource(proxy).tiles, [proxy]);
  });
});

describe("theme-aware map styles and palettes", () => {
  it("selects OpenFreeMap dark and positron styles by theme", () => {
    assert.equal(getOpenFreeMapStyle("dark"), OPENFREEMAP_DARK_STYLE);
    assert.equal(getOpenFreeMapStyle("light"), OPENFREEMAP_LIGHT_STYLE);
  });

  it("returns matching palettes and globe sky definitions per theme", () => {
    assert.equal(getMapPalette("dark"), MAP_PALETTE);
    assert.equal(getMapPalette("light"), LIGHT_MAP_PALETTE);
    assert.equal(getGlobeSky("dark"), HEXZONE_GLOBE_SKY);
    assert.equal(getGlobeSky("light"), HEXZONE_GLOBE_SKY_LIGHT);
    assert.equal(LIGHT_MAP_PALETTE.selectedFill, MAP_PALETTE.selectedFill);
    assert.equal(LIGHT_MAP_PALETTE.edgeFill, MAP_PALETTE.edgeFill);
  });

  it("builds dark and light offline fallback styles", () => {
    const darkStyle = createFallbackStyle("dark");
    const lightStyle = createFallbackStyle("light");
    const darkBg = darkStyle.layers.find((layer) => layer.id === "background");
    const lightBg = lightStyle.layers.find((layer) => layer.id === "background");
    assert.equal(
      (darkBg as { paint?: { "background-color"?: string } })?.paint?.["background-color"],
      MAP_PALETTE.canvas,
    );
    assert.equal(
      (lightBg as { paint?: { "background-color"?: string } })?.paint?.["background-color"],
      LIGHT_MAP_PALETTE.canvas,
    );
  });
});
