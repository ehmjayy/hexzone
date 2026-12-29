/**
 * Hexzone validation, normalization, formatting, and compact integer helpers.
 *
 * Implements SPEC.md §3 and §4.2 (FR-9, FR-12, FR-14).
 */

const DISPLAY_SYMBOL = "\u25b3";
const TRIANGLE_CHARS = "\u0394\u2206\u25b2\u25b3\u25b4\u25b5\u25b6\u25b7\u25bc\u25bd\u25be\u25bf\u25c0\u25c1\u25ec\u27c1";
const PREFIX_RE = new RegExp(`^ *(?:[Hh][Ee][Xx][Zz][Oo][Nn][Ee]:|[${TRIANGLE_CHARS}])`);
const VALID_UNCASED_ASCII_RE = /^[1-8][0-9a-fA-F]*$/;
const URI_SCHEME = "hexzone:";
const MAX_UINT64 = (1n << 64n) - 1n;

/**
 * Assert that `value` is a finite `number` (rejects booleans, strings, `NaN`, `±Infinity`, etc.).
 */
export function assertFiniteNumber(value: unknown, name: string): number {
  if (typeof value !== "number") {
    throw new TypeError(`${name} must be a number, got ${describeType(value)}`);
  }
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite, got ${value}`);
  }
  return value;
}

/**
 * Assert that `value` is a positive safe integer `number` (`1..Number.MAX_SAFE_INTEGER`).
 */
export function assertPositiveInt(value: unknown, name: string): number {
  if (typeof value !== "number") {
    throw new TypeError(`${name} must be an integer, got ${describeType(value)}`);
  }
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite integer >= 1, got ${value}`);
  }
  if (!Number.isInteger(value)) {
    throw new TypeError(`${name} must be an integer, got ${value}`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${value}`);
  }
  if (value < 1) {
    throw new RangeError(`${name} must be >= 1, got ${value}`);
  }
  return value;
}

function describeType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Normalize and validate a Hexzone code, triangle-prefixed code, or `hexzone:` URI.
 *
 * Optionally strips a single leading ASCII `hexzone:` URI scheme prefix
 * (case-insensitive) or a single leading Unicode triangle symbol from the
 * SPEC.md §3 set (optionally preceded by ASCII spaces `' '`), strips ASCII
 * hyphens (`'-'`) and ASCII spaces (`' '`) anywhere in the remainder,
 * validates strictly against ASCII `^[1-8][0-9a-fA-F]*$` before lowercasing
 * (rejecting Unicode case-fold lookalikes and all other characters), and
 * returns the canonical lowercase unformatted code.
 *
 * Throws `TypeError` for non-string inputs and `RangeError` for invalid codes.
 */
export function normalize(code: string): string {
  if (typeof code !== "string") {
    throw new TypeError(`code must be a string, got ${describeType(code)}`);
  }
  const body = code.replace(PREFIX_RE, "");
  const stripped = body.replace(/[- ]/g, "");
  if (!VALID_UNCASED_ASCII_RE.test(stripped)) {
    throw new RangeError(`invalid Hexzone code: ${JSON.stringify(code)}`);
  }
  return stripped.toLowerCase();
}

/**
 * Return `true` iff `code` passes {@link normalize} without throwing.
 */
export function isValid(code: unknown): boolean {
  try {
    normalize(code as string);
    return true;
  } catch {
    return false;
  }
}

/**
 * Format a Hexzone code as `△` directly before `5-5-2` display grouping through
 * 12 characters and `-4` chunks for extended precisions (no trailing hyphens).
 */
export function format(code: string): string {
  const c = normalize(code);
  const n = c.length;
  if (n <= 5) {
    return `${DISPLAY_SYMBOL}${c}`;
  }
  const parts = [c.slice(0, 5), c.slice(5, 10)];
  if (n > 10) {
    parts.push(c.slice(10, 12));
  }
  for (let i = 12; i < n; i += 4) {
    parts.push(c.slice(i, i + 4));
  }
  return `${DISPLAY_SYMBOL}${parts.join("-")}`;
}

/**
 * Return the canonical `hexzone:<canonical>` URI string for `code`.
 */
export function toUri(code: string): string {
  return `${URI_SCHEME}${normalize(code)}`;
}

/**
 * Pack a normalized Hexzone code (precision `1..16` only) into a `uint64` `bigint` (FR-12).
 *
 * Throws `TypeError` for non-string inputs and `RangeError` for invalid codes or `length > 16`.
 */
export function toInt(code: string): bigint {
  const c = normalize(code);
  if (c.length > 16) {
    throw new RangeError(`toInt supports precision 1..16 only, got length ${c.length}`);
  }
  return BigInt("0x" + c);
}

/**
 * Decode a packed `uint64` Hexzone `bigint` (precision `1..16` only) to canonical form (FR-12).
 *
 * Strictly requires a `bigint` in `1n..(1n << 64n) - 1n` whose leading nonzero hex nibble is `1..8`.
 * Throws `TypeError` for non-`bigint` inputs and `RangeError` for out-of-range or invalid values.
 */
export function fromInt(n: bigint): string {
  if (typeof n !== "bigint") {
    throw new TypeError(`n must be a bigint, got ${describeType(n)}`);
  }
  if (n <= 0n || n > MAX_UINT64) {
    throw new RangeError(`n must be in range 1n..${MAX_UINT64}n, got ${n}n`);
  }
  const hex = n.toString(16);
  const lead = hex[0];
  if (lead < "1" || lead > "8") {
    throw new RangeError(`invalid leading octant nibble '${lead}' in 0x${hex}; expected 1..8`);
  }
  return hex;
}
