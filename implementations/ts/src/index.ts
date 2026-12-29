/**
 * Hexzone v1.0.0-rc.1 TypeScript SDK.
 *
 * Zero-dependency, browser-safe implementation of the Hexzone spherical zoning system.
 */

/** Hexzone specification version this SDK release conforms to. */
export const SPEC_VERSION = "1.0.0-rc.1";

export { format, fromInt, isValid, normalize, toInt, toUri } from "./codec.ts";
export {
  boundary,
  boundaryXyz,
  bounds,
  boundsXyz,
  decode,
  encode,
  fromLatLon,
  fromXyz,
  toLatLon,
  toXyz,
} from "./geometry.ts";
export type { LatLon, Triangle, Vec3 } from "./geometry.ts";
export { allNeighbors, children, edgeNeighbors, parent, vertexNeighbors } from "./neighbors.ts";
export type { Children, EdgeNeighbors } from "./neighbors.ts";
