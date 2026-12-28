# Hexzone: SDK de TypeScript

Implementación en TypeScript sin dependencias y segura para el navegador de la [especificación Hexzone v0.1.0](../../SPEC.md).

Usa sintaxis borrable de TypeScript (`erasableSyntaxOnly: true`, importaciones relativas explícitas `.ts`) con **cero dependencias en tiempo de ejecución** y **cero importaciones de Node.js dentro de `src/`**, por lo que funciona sin problemas en navegadores, Vite, Node.js (v22.18+ con borrado nativo de tipos, verificado en `v26.15.1`), Deno y Bun.

> **Estado:** `private: true`, versión del paquete `0.1.1` <!-- x-release-please-version -->, conforme a la especificación Hexzone `v0.1.0` (distribuido mediante GitHub Releases mientras se configura npm). Licencia Apache-2.0.

## Uso

```ts
import {
  allNeighbors,
  boundary,
  bounds,
  children,
  decode,
  edgeNeighbors,
  encode,
  format,
  fromInt,
  fromLatLon,
  fromXyz,
  isValid,
  normalize,
  parent,
  toInt,
  toLatLon,
  toUri,
  toXyz,
  vertexNeighbors,
} from "hexzone";

const code = fromLatLon(37.7749, -122.4194, 12); // alias: encode
const [lat, lon] = toLatLon(code);               // alias: decode
const pretty = format(code);                     // △ + 5-5-2 grouping, then -4 chunks
const uri = toUri(code);                         // hexzone:<canonical>

// 3D unit-sphere Cartesian API
const xyz = toXyz(code);
const roundTripped = fromXyz(xyz[0], xyz[1], xyz[2], 12);

// Outward CCW zone geometry (unclosed, local apex first)
const corners = bounds(code);                    // Triangle<LatLon>
const ring = boundary(code, 4);                  // 3 * segmentsPerEdge vertices

// Hierarchy & neighbors (iterative, no recursion limit)
const par = parent(code);                        // string | null
const kids = children(code);                     // 16 codes in 0..f order
const [west, east, base] = edgeNeighbors(code);  // EdgeNeighbors
const verts = vertexNeighbors(code);             // 3, 7, or 9 sorted codes
const all = allNeighbors(code);                  // 6, 10, or 12 sorted codes

// Normalization & validation
const canonical = normalize("1A4C9-E2B70 F3");   // "1a4c9e2b70f3"
const ok = isValid(canonical);                   // true

// Compact uint64 packing (FR-12, precision 1..16 only)
const zoneId: bigint = toInt(code);
const back: string = fromInt(zoneId);
```

## API pública

- **Tipos:** `LatLon` (`[lat: number, lon: number]`), `Vec3` (`[x: number, y: number, z: number]`), `Triangle<T>` (`[T, T, T]`), `EdgeNeighbors` (`[west: string, east: string, base: string]`)
- **Conversiones de coordenadas:** `fromLatLon` (`encode`), `toLatLon` (`decode`), `fromXyz`, `toXyz`
- **Geometría y renderizado:** `bounds`, `boundsXyz`, `boundary(code, segmentsPerEdge = 1)`, `boundaryXyz(code, segmentsPerEdge = 1)`
- **Jerarquía y adyacencia:** `parent`, `children`, `edgeNeighbors`, `vertexNeighbors`, `allNeighbors`
- **Utilidades de código y FR-12:** `normalize`, `isValid`, `format`, `toUri`, `toInt`, `fromInt`

## Validación y convenciones de error

- Se lanza **`TypeError`** para tipos de entrada incorrectos (por ejemplo, `code` no cadena, coordenadas no numéricas, `precision` / `segmentsPerEdge` no entero o booleano, entrada no `bigint` en `fromInt`).
- Se lanza **`RangeError`** para valores fuera de rango o inválidos (por ejemplo, `NaN`/`±Infinity`, `lat ∉ [-90, 90]`, `lon ∉ [-180, 180]`, vector cero `(0, 0, 0)`, `precision < 1`, `segmentsPerEdge < 1`, códigos malformados, `toInt` con `len > 16`, o `fromInt` con `<= 0n`, `> (1n << 64n) - 1n`, o nibble inicial `9..f`).
- Toda función que acepta un código llama primero a `normalize(code)`: elimina opcionalmente un único esquema URI ASCII `hexzone:` (sin distinguir mayúsculas) o un único símbolo Unicode de triángulo del conjunto de `SPEC.md` §3 (precedido opcionalmente por espacios ASCII), elimina `"-"` y `" "` ASCII en cualquier parte del resto y valida ASCII `/^[1-8][0-9a-fA-F]*$/` **antes** de pasar a minúsculas (rechazando caracteres Unicode similares, tabuladores, saltos de línea, `0x`, `_`, `^`, `|>` y similares).
- Los componentes de salida suman `+ 0` cuando corresponde para no emitir nunca `-0`.

## Notas sobre `BigInt` y FR-12

El tipo `Number` de JavaScript pierde precisión entera por encima de `2^53 - 1`, lo que rompe las precisiones `13–16` y `2^64 - 1`. Por ello, `toInt(code)` devuelve un `bigint` y `fromInt(n)` **exige estrictamente un `bigint`** (rechazando `Number`, `Boolean`, `String` y `null` con `TypeError`). Ambos están restringidos estrictamente a las precisiones `1–16` (`uint64`).

## Notas de precisión y compatibilidad con navegador

- **Determinismo entre lenguajes:** Garantizado para `p = 1..16` con IEEE 754 `float64` (conforme a las tolerancias de `SPEC.md` §5: `<= 1e-12°` para `(lat, lon)`, `<= 1e-14` para `(x, y, z)` unitario).
- **Precisión de coordenadas `p > 16`:** Mejor esfuerzo sin límite superior estricto. Alrededor de **`~p = 26`** es el techo práctico de `float64`, donde `1 ULP` de longitud se acerca al ancho de la zona.
- **Operaciones de jerarquía y vecinos:** Implementación iterativa sin límite superior estricto ni riesgo de profundidad de recursión.
- **Seguridad en navegador:** `src/` tiene cero dependencias en tiempo de ejecución, cero importaciones `node:*` y no referencia `process` ni `Buffer`.

## Ejecutar las pruebas

Desde `implementations/ts/`:

```sh
npm test
```

O directamente:

```sh
node --test tests/*.test.ts
```
