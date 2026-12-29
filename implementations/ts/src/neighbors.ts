/**
 * Hexzone hierarchy and neighbor operations (iterative, no recursion limit).
 *
 * Implements SPEC.md §4.2 (FR-13).
 */

import { normalize } from "./codec.ts";
import { HEX, RC, parityRaw } from "./geometry.ts";

/** Fixed 3-tuple of edge-adjacent neighbors in local `(u, v)` order: `[west, east, base]`. */
export type EdgeNeighbors = [west: string, east: string, base: string];

/** Fixed 16-tuple of child zone codes in ascending `0..f` order. */
export type Children = [
  string, string, string, string,
  string, string, string, string,
  string, string, string, string,
  string, string, string, string,
];

type Edge = 0 | 1 | 2;

const OPPOSITE_EDGE: readonly [Edge, Edge, Edge] = [1, 0, 2];
const CCW_EDGES: readonly [readonly [Edge, Edge, Edge], readonly [Edge, Edge, Edge]] = [
  [0, 2, 1],
  [1, 2, 0],
];

/**
 * Return the neighbor of canonical `code` across local `edge` (`0 = west`, `1 = east`, `2 = base`).
 *
 * Implemented iteratively so arbitrarily high precisions never risk call-stack overflow.
 */
function neighborRaw(code: string, edge: Edge): string {
  const n = code.length;
  const out = code.split("");

  if (edge === 0) {
    // west -> enters neighbor's east
    for (let i = n - 1; i >= 1; i--) {
      const d = parseInt(out[i], 16);
      const [, c] = RC[d];
      if (c > 0) {
        out[i] = HEX[d - 1];
        for (let k = i + 1; k < n; k++) {
          const [rk] = RC[parseInt(out[k], 16)];
          const nr = 3 - rk;
          out[k] = HEX[nr * nr + 2 * nr];
        }
        return out.join("");
      }
    }
    const oct = out[0].charCodeAt(0) - 48;
    out[0] = String(oct === 1 ? 4 : oct === 5 ? 8 : oct - 1);
    for (let k = 1; k < n; k++) {
      const [rk] = RC[parseInt(out[k], 16)];
      out[k] = HEX[rk * rk + 2 * rk];
    }
    return out.join("");
  }

  if (edge === 1) {
    // east -> enters neighbor's west
    for (let i = n - 1; i >= 1; i--) {
      const d = parseInt(out[i], 16);
      const [r, c] = RC[d];
      if (c < 2 * r) {
        out[i] = HEX[d + 1];
        for (let k = i + 1; k < n; k++) {
          const [rk] = RC[parseInt(out[k], 16)];
          const nr = 3 - rk;
          out[k] = HEX[nr * nr];
        }
        return out.join("");
      }
    }
    const oct = out[0].charCodeAt(0) - 48;
    out[0] = String(oct === 4 ? 1 : oct === 8 ? 5 : oct + 1);
    for (let k = 1; k < n; k++) {
      const [rk] = RC[parseInt(out[k], 16)];
      out[k] = HEX[rk * rk];
    }
    return out.join("");
  }

  // edge === 2: base -> enters neighbor's base
  for (let i = n - 1; i >= 1; i--) {
    const d = parseInt(out[i], 16);
    const [r, c] = RC[d];
    if ((c & 1) === 0) {
      if (r < 3) {
        out[i] = HEX[(r + 1) * (r + 1) + c + 1];
        return out.join("");
      }
    } else {
      out[i] = HEX[(r - 1) * (r - 1) + c - 1];
      return out.join("");
    }
  }
  const oct = out[0].charCodeAt(0) - 48;
  out[0] = String(oct <= 4 ? oct + 4 : oct - 4);
  return out.join("");
}

function fanNeighbors(code: string): { edgeSet: Set<string>; allSet: Set<string> } {
  const edgeSet = new Set<string>([
    neighborRaw(code, 0),
    neighborRaw(code, 1),
    neighborRaw(code, 2),
  ]);
  const allSet = new Set<string>();

  for (const startEdge of [0, 1, 2] as const) {
    let curr = code;
    let outEdge: 0 | 1 | 2 = startEdge;
    while (true) {
      const nxt = neighborRaw(curr, outEdge);
      if (nxt === code) {
        break;
      }
      allSet.add(nxt);
      const entered = OPPOSITE_EDGE[outEdge];
      const ring = CCW_EDGES[parityRaw(nxt)];
      curr = nxt;
      outEdge = ring[(ring.indexOf(entered) + 1) % 3];
    }
  }

  return { edgeSet, allSet };
}

/**
 * Return the parent code, or `null` for a top-level octant (precision 1).
 */
export function parent(code: string): string | null {
  const c = normalize(code);
  return c.length === 1 ? null : c.slice(0, -1);
}

/**
 * Return the 16 child codes in ascending `0..f` order.
 */
export function children(code: string): Children {
  const c = normalize(code);
  const out = new Array<string>(16);
  for (let d = 0; d < 16; d++) {
    out[d] = c + HEX[d];
  }
  return out as Children;
}

/**
 * Return the 3 edge-adjacent neighbors in local `[west, east, base]` order.
 */
export function edgeNeighbors(code: string): EdgeNeighbors {
  const c = normalize(code);
  return [neighborRaw(c, 0), neighborRaw(c, 1), neighborRaw(c, 2)];
}

/**
 * Return lexicographically sorted vertex-only neighbors (count: 3, 7, or 9).
 */
export function vertexNeighbors(code: string): string[] {
  const c = normalize(code);
  const { edgeSet, allSet } = fanNeighbors(c);
  const out: string[] = [];
  for (const codeItem of allSet) {
    if (!edgeSet.has(codeItem)) {
      out.push(codeItem);
    }
  }
  return out.sort();
}

/**
 * Return lexicographically sorted edge + vertex neighbors (count: 6, 10, or 12).
 */
export function allNeighbors(code: string): string[] {
  const c = normalize(code);
  const { allSet } = fanNeighbors(c);
  return Array.from(allSet).sort();
}
