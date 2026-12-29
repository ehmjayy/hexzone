# Ejemplos conceptuales de Hexzone

> **Ilustrativo / No normativo:** Los códigos de ejemplo de este documento son **marcadores de posición** para construir intuición. La especificación normativa v0.1.0 vive en [SPEC.md](../../../SPEC.md) (consulta [SPEC.md](../../../SPEC.md) y [test-vectors/](../../../test-vectors/README.md) en lugar de estos códigos ficticios para vectores exactos).

## 1. Precisión 1: Los 8 octantes

Hexzone comienza con un octaedro alineado con los ejes sobre una **esfera unitaria pura** (aplicable a cualquier globo, abajo se muestra la Tierra): 4 octantes triangulares en el hemisferio norte (`1–4`) y 4 en el hemisferio sur (`5–8`), ordenados de oeste a este desde `180°W`:

```text
      /\      /\      /\      /\
     /  \    /  \    /  \    /  \      North Pole (+90°)
    / 1  \  / 2  \  / 3  \  / 4  \
   /______\/______\/______\/______\    Equator (0°)
   \      /\      /\      /\      /
    \ 5  /  \ 6  /  \ 7  /  \ 8  /
     \  /    \  /    \  /    \  /      South Pole (-90°)
      \/      \/      \/      \/
 180°W   90°W     0°     90°E   180°E
```

- Cada octante tiene un vértice en un polo y dos vértices sobre el ecuador, separados 90°.
- En coordenadas cartesianas sobre la esfera unitaria, cada octante corresponde directamente a una combinación de signos `(±x, ±y, ±z)` (los adaptadores elipsoidales o autálicos como WGS84 viven fuera de la especificación central).
- En una implementación real, el dígito raíz codifica con claridad el hemisferio y el cuadrante.

## 2. Un dígito hexadecimal = 16 subtriángulos

Cada octante se proyecta sobre un triángulo plano mediante una **proyección de octante de áreas iguales en forma cerrada** (base triangular de Collignon: `s = sqrt(1 - |z|)`, `t = lon_local / (π/2)`, `u = s * t`, `v = s * (1 - t)`). Ese triángulo plano se subdivide uniformemente en una **cuadrícula 4×4 de 16 triángulos hijos de igual área** en un solo paso de precisión (10 verticales y 6 invertidos en 4 filas, `1 + 3 + 5 + 7 = 16`):

```text
                /\
               /  \
              / 0  \          Row 1: 1 sub-triangle  (1 upright)
             /______\
            /\      /\
           /  \ 2  /  \
          / 1  \  / 3  \      Row 2: 3 sub-triangles (2 upright, 1 inverted)
         /______\/______\
        /\      /\      /\
       /  \ 5  /  \ 7  /  \
      / 4  \  / 6  \  / 8  \  Row 3: 5 sub-triangles (3 upright, 2 inverted)
     /______\/______\/______\
    /\      /\      /\      /\
   /  \ a  /  \ c  /  \ e  /  \
  / 9  \  / b  \  / d  \  / f  \  Row 4: 7 sub-triangles (4 upright, 3 inverted)
 /______\/______\/______\/______\
```

*(Los dígitos avanzan fila por fila desde el ápice, de oeste a este: `digit = r² + c`. Las columnas pares son verticales y las impares invertidas. Consulta [SPEC.md §2.3](../../../SPEC.md#23-sub-triangle-ordering).)*

### Zonas invertidas: espejo vertical

Cuando una zona apunta en sentido opuesto (por ejemplo, los dígitos invertidos `2`, `5`, `7`, `a`, `c`, `e` de arriba), sus hijos se disponen como un **espejo vertical**. La fila `0` queda en el vértice inferior, pero las columnas siguen leyéndose **de oeste a este**:

```text
 ________________________________
 \      /\      /\      /\      /
  \ 9  /  \ b  /  \ d  /  \ f  /
   \  / a  \  / c  \  / e  \  /
    \/______\/______\/______\/
     \      /\      /\      /
      \ 4  /  \ 6  /  \ 8  /
       \  / 5  \  / 7  \  /
        \/______\/______\/
         \      /\      /
          \ 1  /  \ 3  /
           \  / 2  \  /
            \/______\/
             \      /
              \ 0  /
               \  /
                \/
```

Esto hace que los vecinos sean fáciles de reconocer:

- **El este siempre es `+1`** dentro de una fila, en cualquier zona y a cualquier precisión.
- **Los dígitos de borde son fijos:** una zona que termina en `0/1/4/9` está en el borde oeste de su padre, `0/3/8/f` en el borde este y `9/b/d/f` en el borde base.
- **Los bordes horizontales conservan los dígitos:** los hijos de la base de una zona vertical (`9, b, d, f`) tocan a los hijos con los **mismos dígitos** en la zona invertida al otro lado de esa arista. Lo mismo ocurre en el ecuador, donde solo cambia el dígito de octante (`1↔5`, `2↔6`, ...).
- **Los bordes inclinados invierten filas:** la columna este de una zona toca la columna oeste de la siguiente en orden inverso de fila (`0↔9`, `3↔4`, `8↔1`, `f↔0`).

### Relación del 16 con HTM / QTM

Topológicamente, una división triangular de 16 partes equivale a **dos rondas de división en 4** (4 × 4 = 16), aunque Hexzone subdivide de manera uniforme en el espacio plano de igual área `(u, v)` en lugar de hacerlo por puntos medios de círculos máximos (por lo que comparte *topología*, no los límites exactos de zona, con HTM/QTM):

```text
Round 1 (4 children)                   Round 2 (each splits into 4 again)
           /\                          4 × 4 = 16 children per hex digit
          /  \
         /    \                        (Hexzone numbers the 16 children in
        /______\                        row-major r² + c order, not as two
       /\      /\                       nested 2-bit rounds)
      /  \    /  \                     So precision n in Hexzone matches
     /    \  /    \                    depth 2(n-1) in HTM/QTM (~half length).
    /______\/______\
```

## 3. Zoom progresivo (código ficticio)

Añadir un carácter hexadecimal reduce la zona en **16× en área** (aproximadamente **4× en longitud de arista**). La precisión (`precision >= 1`) equivale a la longitud del código canónico: **`1–16` están garantizadas** en la especificación sin límite superior estricto en el formato, y **`12` es el máximo cotidiano recomendado en la Tierra**. Usando un código **ficticio** `1a4c9e2b70f3` (más los dígitos de precisión extendida `84d2`) y las estimaciones de escala de igual área en la Tierra de [COMPARISONS.md](comparisons.md#4-granularidad-estimada-por-número-de-caracteres) (en cualquier otro globo de radio $R$, el área escala con $R^2$ y la arista con $R$):

| Código ficticio | Precisión | Área aprox. | Arista aprox. | Concepto |
| --- | ---: | ---: | ---: | --- |
| `1` | 1 | 63.8M km² | ~10,008 km | Cuadrante de hemisferio |
| `1a` | 2 | 3.98M km² | ~3,034 km | Subcontinente / país grande |
| `1a4` | 3 | 249,056 km² | ~758 km | País / estado grande |
| `1a4c` | 4 | 15,566 km² | ~190 km | Región / estado pequeño |
| `1a4c9` | 5 | 973 km² | ~47.4 km | Ciudad grande / área metropolitana |
| `1a4c9e` | 6 | 60.8 km² | ~11.9 km | Ciudad media / distrito grande |
| `1a4c9e2` | 7 | 3.80 km² | ~2.96 km | Barrio / distrito |
| `1a4c9e2b` | 8 | 0.24 km² | ~741 m | Barrio pequeño / varias manzanas |
| `1a4c9e2b7` | 9 | 14,845 m² | ~185 m | Manzana / complejo grande |
| `1a4c9e2b70` | 10 | 928 m² | ~46.3 m | Edificio grande |
| `1a4c9e2b70f` | 11 | 58.0 m² | ~11.6 m | Casa / edificio pequeño |
| `1a4c9e2b70f3` | 12 | 3.62 m² | ~2.89 m | Habitación / puerta / plaza *(máximo cotidiano)* |
| `1a4c9e2b70f38` | 13 | 0.23 m² | ~0.72 m | Parcela submétrica *(extendida)* |
| `1a4c9e2b70f384` | 14 | 141.6 cm² | ~18.1 cm | Libro / baldosa *(extendida)* |
| `1a4c9e2b70f384d` | 15 | 8.85 cm² | ~4.52 cm | Taza / posavasos *(extendida)* |
| `1a4c9e2b70f384d2` | 16 | 0.55 cm² | ~1.13 cm | Yema del dedo / sello *(extendida)* |

Truncar caracteres siempre aleja el zoom hasta el triángulo padre exacto que lo contiene:
- `1a4c9e2b70f` (una casa) está estrictamente dentro de `1a4c9e2` (su barrio), que está estrictamente dentro de `1a4c9e` (su ciudad), que está estrictamente dentro de `1` (su cuadrante de hemisferio).

## 4. Comparar dos puntos cercanos (ficticio)

```text
Front door A:  1a4c9e2b70f3
Front door B:  1a4c9e2b70f8   -> same house/plot (shares 11 chars)
Neighbor:      1a4c9e2b70a1   -> same large building / lot area (shares 10 chars)
Across town:   1a4c9e5180c2   -> same city (shares 6 chars), different neighborhood
Other side:    6f02a9114b3e   -> different hemisphere & quadrant (0 shared chars)
```

Ten en cuenta la salvedad de frontera: igual que en cualquier cuadrícula jerárquica (incluidas Geohash y S2), dos puntos justo a cada lado de un **borde principal de zona** (por ejemplo, justo al lado del ecuador o del meridiano cero) pueden tener prefijos completamente distintos aunque estén pegados físicamente. La contención exacta de prefijos garantiza que *un prefijo compartido implica cercanía*, no que *la cercanía implique siempre un prefijo compartido*.

## 5. Agrupación para lectura (`5-5-2`)

El código canónico almacenado es una cadena en minúsculas sin formato que cumple `^[1-8][0-9a-f]*$` (por ejemplo, `1a4c9e2b70f3`), lo que mantiene simples la ordenación, el almacenamiento y la coincidencia por prefijos. Para mostrarlo y compartirlo con personas, la agrupación **`△` + `5-5-2`** se alinea bien con escalas cotidianas (con bloques `-4` después de 12 caracteres, por ejemplo `△1a4c9-e2b70-f3-84d2` en `p = 16`):

```text
△1a4c9 - e2b70 - f3
   │       │     └── 12 chars (~3.6 m², ~2.9 m edge): door / room / vehicle
   │       └──────── 10 chars (~928 m², ~46 m edge):  building / lot
   └────────────────  5 chars (~973 km², ~47 km edge): metro / large city
```

- **Los códigos parciales siguen siendo naturales:** `△1a4c9` (área metropolitana), `△1a4c9-e2b` (barrio o manzana), `△1a4c9-e2b70` (edificio), `△1a4c9-e2b70-f3` (puerta o vehículo).
- **Nota sobre casas:** Una zona de casa de ~58 m² tiene **11 caracteres** (`△1a4c9-e2b70-f`), dentro del último grupo de 2 caracteres, mientras que 12 caracteres afinan hasta una habitación, una puerta o una plaza de aparcamiento.
- **Estilo uniforme alternativo (`4-4-4`):** `△1a4c-9e2b-70f3` ofrece un ritmo visual parejo y alineación de 16 bits, aunque sus cortes intermedios (región / varias manzanas) resultan menos prácticos para compartir a diario.
- **Prefijo visual (`△`):** `format()` emite el símbolo Unicode de triángulo canónico `△` (`U+25B3`) directamente delante de la agrupación `5-5-2` sin espacio (por ejemplo, `△1a4c9-e2b70-f3`). Los decodificadores también aceptan otros glifos Unicode de triángulo comunes (como `Δ`, `∆`, `▲`, `▽`, `▼`, `◁`, `▷`) y espacios opcionales en la entrada, mientras rechazan aproximaciones ASCII que no son triángulos como `^`, `<`, `>` o `|>`.
- **Prefijo URI (`hexzone:`):** Para compartir, crear enlaces profundos y evitar ambigüedad en texto libre, antepón el esquema URI `hexzone:` (por ejemplo, `hexzone:1a4c9e2b70f3` canónico, o `hexzone:1a4c9-e2b70-f3` aceptado al leer). No se usa autoridad `//`, de forma similar a las URI `geo:` (RFC 5870).
- **Decodificación:** Los decodificadores eliminan opcionalmente un único prefijo ASCII `hexzone:` (sin distinguir mayúsculas) o un único símbolo Unicode de triángulo del conjunto de [SPEC.md §3](../../../SPEC.md#3-encoding-format) (precedido opcionalmente por espacios ASCII), eliminan guiones ASCII (`-`) y espacios ASCII (`' '`) en cualquier parte del resto, validan estrictamente contra ASCII `^[1-8][0-9a-fA-F]*$` y pasan a minúsculas (rechazando `0x`, `_`, `hexzone://`, `^`, `|>` y otros caracteres). Los codificadores emiten la cadena canónica sin formato por defecto, con utilidades opcionales para `△5-5-2` y URI `hexzone:<canonical>`.
