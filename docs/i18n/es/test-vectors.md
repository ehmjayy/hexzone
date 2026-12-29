# Vectores de prueba canónicos de Hexzone v1

Vectores de prueba compartidos e independientes del lenguaje que validan la conformidad con [SPEC.md](../../../SPEC.md) §5 y [REQUIREMENTS.md](../../../REQUIREMENTS.md) **V-2**.

- **Versión del esquema:** `1.0`
- **Generador:** [generate.py](../../../test-vectors/generate.py) (solo biblioteca estándar de Python, semillas fijas deterministas)

## Estructura de archivos

| Archivo | Contenido |
| --- | --- |
| `coordinates.json` | `from_lat_lon`, `from_xyz`, `to_lat_lon`, `to_xyz`: polos, ecuador (`0.0` / `-0.0`), meridianos de octante, ajuste de `+180`, bordes exactos diádicos / `u + v == 1`, puntos de referencia, escalas extremas finitas de `xyz` y puntos aleatorios con semilla en todas las precisiones `1..16`. |
| `geometry.json` | `bounds`, `bounds_xyz`, `boundary`, `boundary_xyz` y `shared_edge_pairs`: los 8 octantes, zonas verticales e invertidas, ápice polar `(±90.0, 0.0)` / `(0.0, 0.0, ±1.0)`, contacto ecuatorial `lat == +0.0`, antimeridiano cerrado `[90, 180]` / `[-180, -90]`, `segments_per_edge` `1`/`2`/`4`, simetría opuesta de aristas compartidas y precisiones `1..16`. |
| `neighbors.json` | `parent`, `children` y `neighbors` (`edge_neighbors`, `vertex_neighbors`, `all_neighbors`): los 8 octantes (`p = 1`), las 24 zonas octaédricas que tocan esquinas (`p = 2`), esquinas representativas (`p = 3..16`), zonas interiores, de meridiano, de borde padre, de cruce ecuatorial y normalización de entradas formateadas. |
| `codec.json` | `normalize`, `is_valid` (incluidos homógrafos Unicode y tipos JSON no cadena), `format` (todas las longitudes `1..16`, extendidas `17`/`20`/`21`, entrada formateada) y `to_int`/`from_int` (FR-12, precisiones `1..16`, incluido el entorno de `2^53` hasta `0x8fffffffffffffff`). |
| `invalid.json` | Casos de error y rechazo para `from_lat_lon`, `from_xyz`, `boundary`/`boundary_xyz` (`segments_per_edge`), las 15 APIs que aceptan códigos (`code_inputs`), `to_int` (`len > 16`) y `from_int` (`0`, negativos, `2^64`, `2^64 - 1`, nibbles iniciales `9..f` en longitudes `1..16` y tipos JSON incorrectos). |

## Convenciones de portabilidad JSON

Estas reglas aseguran un análisis sin pérdidas tanto en Python como en JavaScript (`JSON.parse` / `BigInt`) sin perder precisión ni confundir tipos:

### 1. Enteros grandes (`to_int` / `from_int`)
`Number` de JavaScript redondea silenciosamente los enteros fuera de `±(2^53 - 1)`, lo que rompe las precisiones `13–16` y `2^64`.
- En `codec.json`:
  - `to_int[].expected` y `from_int[].input` son **cadenas decimales** (por ejemplo, `"10376293541461622783"`).
  - Se incluyen campos equivalentes `expected_hex` / `input_hex` (por ejemplo, `"0x8fffffffffffffff"`) para legibilidad y verificación cruzada.
- En `invalid.json` (`from_int`):
  - Las entradas enteras son **objetos etiquetados**: `{"bigint": "<decimal>"}` (por ejemplo, `{"bigint": "0"}`, `{"bigint": "18446744073709551616"}`).
  - Una **cadena JSON directa** como `"1"` representa una cadena real (tipo incorrecto, debe rechazarse), distinguiéndola sin ambigüedad de `{"bigint": "1"}`.
  - Se usa el flotante no entero `1.5` para probar el rechazo de flotantes. *(Nota: `1.0` también debe rechazarse en Python y en lenguajes tipados, pero se omite del JSON porque `JSON.parse` no distingue `1.0` de `1`.)*

### 2. Flotantes no finitos y cero con signo
JSON no puede codificar `NaN`, `+Infinity` ni `-Infinity`, y algunos serializadores normalizan `-0.0` a `0.0`. Cuando aparecen como entradas, se codifican como objetos etiquetados:

| Objeto JSON | Significado |
| --- | --- |
| `{"special": "nan"}` | IEEE 754 `NaN` |
| `{"special": "inf"}` | IEEE 754 `+Infinity` |
| `{"special": "-inf"}` | IEEE 754 `-Infinity` |
| `{"special": "-0.0"}` | IEEE 754 `-0.0` |

### 3. Aserciones de cero no negativo en salidas
Según [SPEC.md](../../../SPEC.md) §2.2, las fórmulas inversas suman `+ 0.0` a cada componente de salida para que `-0.0` nunca se emita (por ejemplo, en el ecuador `lat == +0.0`, `z == +0.0`, o en el ápice polar `lon == +0.0`). Los casos marcados con `"assert_no_negative_zero": true` exigen comprobar el signo positivo en cada componente igual a cero (Python: `math.copysign(1.0, v) > 0`, JavaScript: `!Object.is(v, -0)`).

### 4. Categorías de error en `invalid.json`
Cada caso inválido incluye `"error": "value_error"` o `"error": "type_error"`. Las pruebas en Python verifican la clase exacta de excepción (`ValueError` frente a `TypeError`). Otros lenguajes deben comprobar que la llamada lance o devuelva un error rechazando la entrada de forma limpia.

## Tolerancias ([SPEC.md](../../../SPEC.md) §5)

| Tipo de salida | Requisito |
| --- | --- |
| Códigos (`from_lat_lon`, `from_xyz`, `parent`, `children`, `*_neighbors`, `normalize`, `format`, `from_int`) | **Coincidencia exacta** |
| Enteros y booleanos (`to_int`, `is_valid`) | **Coincidencia exacta** |
| `(lat, lon)` (`to_lat_lon`, `bounds`, `boundary`) | **`<= 1e-12` grados** por coordenada |
| `(x, y, z)` unitario (`to_xyz`, `bounds_xyz`, `boundary_xyz`) | **`<= 1e-14`** por componente |

## Verificación independiente (Node.js)

[verify.mjs](../../../test-vectors/verify.mjs) es un verificador ES module sin dependencias implementado directamente a partir de [SPEC.md](../../../SPEC.md) (sin portar la implementación de referencia en Python) para cumplir **NFR-1** y comprobar cada vector canónico en un segundo entorno/`libm`:

```sh
just vectors::verify
```

Valida los cinco archivos JSON (`coordinates.json`, `geometry.json`, `neighbors.json`, `codec.json`, `invalid.json`), comprueba cobertura `p = 1..16` en `from_lat_lon`, `from_xyz`, `to_int` y `from_int`, informa los deltas máximos observados de `(lat, lon)` y `(x, y, z)` y termina con código `0` si y solo si pasan todas las comprobaciones.

## Regeneración

Desde la raíz del repositorio (o `just generate` dentro de `test-vectors/`):

```sh
just vectors::generate
```

Si `python` no está en `PATH`, define la variable `PYTHON`:

```sh
PYTHON=/path/to/python just vectors::generate
```

`generate.py` usa semillas fijas de `random.Random`, finales de línea LF y Unicode escapado en ASCII, por lo que volver a ejecutarlo genera una salida idéntica byte a byte.

> **Estado de verificación cruzada:** Los 5 archivos de vectores canónicos han sido verificados de forma independiente contra [verify.mjs](../../../test-vectors/verify.mjs) (Node.js `v26.15.1`), superando **7354/7354** comprobaciones con deltas máximos muy por debajo de las tolerancias de [SPEC.md](../../../SPEC.md) §5 (`7.105e-15` grados en latitud, `0.000e+0` grados en longitud, `1.110e-16` cartesiano `xyz`).
