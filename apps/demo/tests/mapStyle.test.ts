import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ARCGIS_IMAGERY_ATTRIBUTION,
  ARCGIS_IMAGERY_MAX_ZOOM,
  createArcGisImagerySource,
  getArcGisImageryTileUrl,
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
});
