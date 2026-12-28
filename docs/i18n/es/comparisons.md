# Arte previo y comparaciones de sistemas

Notas internas de diseño que comparan Hexzone con sistemas relacionados de indexación espacial jerárquica, aclaran su linaje respecto a HTM y QTM y estiman la granularidad de las zonas por longitud de código.

> **Nota:** Los resúmenes de sistemas previos son contexto de referencia y deben verificarse con artículos y especificaciones primarias antes de hacer afirmaciones formales en documentación pública o en `SPEC.md`.

## 1. Linaje: HTM y QTM

Hexzone comparte la misma idea geométrica central que **HTM** (Hierarchical Triangular Mesh) y **QTM** (Quaternary Triangular Mesh, Geoffrey Dutton): un octaedro de 8 triángulos esféricos subdividido recursivamente en 4 triángulos hijos desde los puntos medios de las aristas.

| Propiedad | HTM | QTM (Dutton) | Hexzone (v0.1.0) |
| --- | --- | --- | --- |
| Origen principal | Astronomía (sondeo celeste SDSS) | Datos geoespaciales globales, geodesia, SIG | Posicionamiento global de propósito general |
| Forma base | Octaedro (8 triángulos esféricos) | Octaedro (8 triángulos esféricos) | Octaedro (8 triángulos esféricos) |
| División por nivel | 4 hijos (puntos medios de arista) | 4 hijos (puntos medios de arista) | 16 hijos (dos divisiones en 4 por dígito) |
| Base numérica | Base 4 | Base 4 | Base 16 (hexadecimal) |
| Numeración de hijos | `0–2` esquinas, `3` centro | `0` centro, `1–3` esquinas | Por filas `r² + c`, espejo vertical |
| Etiquetas de octante | `N0–N3`, `S0–S3` | `1–8` | `1–8` |
| Contención por prefijo | Exacta | Exacta | Exacta |

### Cómo describir la relación con precisión

- **Hermano o variante, no una capa de abstracción.** Hexzone no se monta encima de HTM ni de QTM. Usa la misma idea de triángulos octaédricos y empaqueta dos rondas de subdivisión (`4 × 4 = 16`) en cada dígito hexadecimal, de modo que un código Hexzone de precisión $n$ equivale a un código HTM/QTM de profundidad $2(n-1)$ con aproximadamente la mitad de longitud.
- **Evita decir que QTM es para astronomía.** Contrastar "posicionamiento global en lugar de astronomía" es exacto para HTM, pero Dutton creó QTM específicamente para datos terrestres y geoespaciales.
- **Salvedad geométrica.** Como Hexzone usa una proyección de áreas iguales en forma cerrada sobre cada octante en lugar de subdivisión por puntos medios de círculos máximos, solo comparte la *topología* con HTM/QTM, no los límites ni las áreas exactas.
- **Enfoque concreto sobre etiquetas vagas.** En vez de decir simplemente que Hexzone es "más accesible", vincula esa afirmación a propiedades concretas: códigos compactos, contención exacta por prefijo, refinamiento progresivo carácter a carácter y una especificación mínima implementable entre lenguajes sin librerías pesadas.

## 2. Comparación con otros sistemas de indexación espacial

| Sistema | Geometría base | Codificación / Base | Contención padre-hijo exacta | Comportamiento polar y antimeridiano | Uniformidad de área | Complejidad de implementación |
| --- | --- | --- | --- | --- | --- | --- |
| **Hexzone (v0.1.0)** | Octaedro (triángulos) | Base 16 (cadena hex) | Sí | Limpio (polos son vértices, bordes alineados a meridianos) | Áreas iguales (forma cerrada en esfera unitaria, ~±0.67% en WGS84) | Baja |
| **HTM** | Octaedro (triángulos) | Base 4 (o entero) | Sí | Limpio | Desigual (~2× de variación) | Baja-media |
| **QTM** | Octaedro (triángulos) | Base 4 | Sí | Limpio | Desigual (~2× de variación, según variante) | Baja-media |
| **S2 (Google)** | Cubo (cuadriláteros) | Token base 16 (64 bits) | Sí | Limpio | Muy buena (deformación cuadrática) | Alta (librería de referencia grande) |
| **H3 (Uber)** | Icosaedro (hexágonos) | ID hex de 64 bits | Solo aproximada | Limpio (12 pentágonos) | Muy buena | Alta |
| **Geohash** | Cuadrícula plana lat/lon | Base 32 | Sí (salvo costuras) | Distorsiona hacia los polos, se rompe en ±180° | Pobre (se reduce con $\cos(\text{lat})$) | Muy baja |
| **Plus Codes (OLC)** | Cuadrícula plana lat/lon | Base 20 (con separador `+`) | Sí | Distorsiona hacia los polos, se rompe en ±180° | Pobre (se reduce con $\cos(\text{lat})$) | Muy baja |
| **what3words** | Cuadrícula plana lat/lon (~3m × 3m fijo) | 3 palabras (por idioma) | No (barajado deliberadamente) | Cuadrados fijos (cuadrícula propietaria) | Buena (~3m × 3m nominal) | Propietario / cerrado |

### Referente más cercano: S2

S2 es el sistema con el que Hexzone probablemente se compare más en la práctica: también usa una proyección poliédrica, contención jerárquica exacta y tokens hexadecimales compactos. La contrapartida de S2 es el peso y la complejidad de su implementación.

### Contraste: what3words

Conviene mencionar what3words porque quienes evalúan códigos cotidianos suelen compararlo con Plus Codes, aunque está en el extremo opuesto en casi todos los ejes de diseño:

- **Sin jerarquía ni precisión progresiva:** los cuadrados vecinos tienen palabras sin relación (barajadas a propósito) y cada cuadrado mide ~3m × 3m fijos (~9 m²), lo más parecido a un **código Hexzone de 12 caracteres** (~3.6 m²) frente a 11 caracteres con ~58 m².
- **Cerrado y dependiente del idioma:** el algoritmo es propietario en lugar de una especificación matemática abierta, y cada idioma usa una lista distinta de palabras. También cambia compacidad matemática por ambigüedad de plurales, homófonos y ortografía.
- **Reconocimiento justo:** tres palabras comunes son más fáciles de decir en voz alta o recordar brevemente que una cadena hexadecimal de 11 o 12 caracteres. Hexzone compite en jerarquía, apertura, universalidad y simplicidad en lugar de memorabilidad oral.

### Otras contrapartidas a tener en cuenta

- **Tamaño de paso hexadecimal:** Como la base 16 divide el área entre **16** (y la arista entre **4**) por carácter, los saltos de resolución son relativamente amplios frente a base 4 (4× área) o base 2 (2× área), pasando por ejemplo de ~928 m² a ~58 m².
- **Triángulos invertidos:** En una cuadrícula triangular octaédrica, los subtriángulos se alternan invertidos. Hexzone lo resuelve con una regla cerrada de espejo vertical por nivel en lugar de una tabla de búsqueda o una máquina de estados de orientación.

## 3. Dónde encaja Hexzone

Si el único objetivo fuera adoptar un índice geoespacial de producción ya existente, S2, H3 o Plus Codes ya cubren esa necesidad. El nicho de Hexzone es la intersección concreta de:

1. **Especificación simple y autocontenida:** fácil de implementar de forma nativa en distintos lenguajes a partir de vectores canónicos, sin portar una librería geométrica grande como S2 o H3.
2. **Consistencia global y anidamiento exacto:** sin distorsión polar ni costura en el antimeridiano (a diferencia de Geohash o Plus Codes) y con contención exacta por prefijo (a diferencia de H3).
3. **Alineación esférica natural:** un octaedro alinea sus vértices con los polos y los cruces entre el ecuador y los meridianos, así que el octante codifica de forma natural hemisferio y cuadrante en la Tierra o en cualquier otro globo.
4. **Códigos hexadecimales compactos y progresivos:** más cortos que las cadenas base 4 de HTM/QTM, con precisión monótona al añadir dígitos hexadecimales.

## 4. Granularidad estimada por número de caracteres

Supuestos:
- El carácter 1 es el octante (`precision 1`), de modo que `precision` coincide con el número de caracteres canónicos.
- Radio medio terrestre $R = 6{,}371.0088\text{ km}$, superficie $4\pi R^2 \approx 510{,}065{,}881\text{ km}^2$ y área del octante $A_1 \approx 63{,}758{,}235\text{ km}^2$. *(Se muestran valores para la Tierra. En cualquier otro globo de radio $R$, el área escala como $R^2$ y la arista como $R$.)*
- Zonas aproximadamente de igual área en cada nivel ($A_p = A_1 / 16^{p-1}$).
- La longitud de arista en precisión 1 es el cuarto de circunferencia $\frac{\pi}{2} R \approx 10{,}008\text{ km}$. Para precisiones mayores se aproxima mediante un triángulo equilátero plano de área equivalente: $s \approx \sqrt{4A / \sqrt{3}} \approx 1.52\sqrt{A}$.

| Precisión (chars) | Área aprox. | Longitud de arista aprox. | Escala típica |
| ---: | ---: | ---: | --- |
| 1 | 63,758,235 km² | ~10,008 km | Cuadrante de hemisferio |
| 2 | 3,984,890 km² | ~3,034 km | Subcontinente / país grande |
| 3 | 249,056 km² | ~758 km | País / estado grande |
| 4 | 15,566 km² | ~190 km | Región / estado pequeño |
| 5 | 972.9 km² | ~47.4 km | **Ciudad grande / área metropolitana** |
| 6 | 60.8 km² | ~11.9 km | **Ciudad media / distrito grande** |
| 7 | 3.80 km² | ~2.96 km | **Barrio / distrito** |
| 8 | 0.24 km² (23.8 ha) | ~741 m | **Barrio pequeño / varias manzanas** |
| 9 | 14,845 m² (1.48 ha) | ~185 m | Manzana / complejo grande |
| 10 | 928 m² | ~46.3 m | **Edificio grande** (oficina, apartamentos, almacén) |
| 11 | 58.0 m² | ~11.6 m | **Casa / edificio pequeño** |
| 12 | 3.62 m² | ~2.89 m | Habitación / puerta / plaza de aparcamiento |
| 13 | 0.23 m² | ~0.72 m | Parcela submétrica |
| 14 | 141.6 cm² | ~18.1 cm | Libro / baldosa *(precisión extendida)* |
| 15 | 8.85 cm² | ~4.52 cm | Taza / posavasos *(precisión extendida)* |
| 16 | 0.55 cm² | ~1.13 cm | Yema del dedo / sello *(precisión extendida, límite `uint64`)* |

### Reglas prácticas

- **Ciudad:** 5–6 caracteres
- **Barrio:** 7–8 caracteres
- **Edificio:** 9–10 caracteres
- **Casa:** 10–11 caracteres (11 caracteres caen con fiabilidad dentro de la huella de una sola casa, y 10 cubren una casa grande con jardín o un edificio comercial)

*(Si Hexzone usara subdivisión por puntos medios de círculos máximos en lugar de una proyección de áreas iguales, las áreas y aristas individuales variarían alrededor de estos promedios hasta aproximadamente 2× en área, diferenciando las zonas ecuatoriales y de esquina de las centrales.)*
