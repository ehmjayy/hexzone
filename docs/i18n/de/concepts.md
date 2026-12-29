# Konzeptionelle Beispiele zu Hexzone

> **Anschaulich / Nicht normativ:** Die Beispielcodes in diesem Dokument sind **Platzhalter** zur Veranschaulichung. Die normative Spezifikation v0.1.0 befindet sich in [SPEC.md](../../../SPEC.md). Für exakte Vektoren prüfen Sie bitte [SPEC.md](../../../SPEC.md) und [test-vectors/](../../../test-vectors/README.md) statt dieser fiktiven Codes.

## 1. Präzision 1: Die 8 Oktanten

Hexzone beginnt mit einem achsenausgerichteten Oktaeder auf einer **reinen Einheitskugel** (anwendbar auf jeden Globus, unten ist die Erde dargestellt): 4 dreieckige Oktanten auf der Nordhalbkugel (`1–4`) und 4 auf der Südhalbkugel (`5–8`), geordnet von West nach Ost ab `180°W`:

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

- Jeder Oktant hat eine Ecke an einem Pol und zwei Ecken auf dem Äquator im Abstand von 90°.
- In kartesischen Koordinaten der Einheitskugel entspricht jeder Oktant direkt einer Vorzeichenkombination `(±x, ±y, ±z)`. Ellipsoidische oder flächentreue Adapter (z. B. für WGS84) liegen außerhalb der Kernspezifikation.
- In einer realen Implementierung kodiert die Wurzelziffer sauber Hemisphäre und Quadrant.

## 2. Eine Hex-Ziffer = 16 Unterdreiecke

Jeder Oktant wird über eine **geschlossene, flächentreue Oktantenprojektion** auf ein flaches Dreieck abgebildet (dreieckige Collignon-Basis: `s = sqrt(1 - |z|)`, `t = lon_local / (π/2)`, `u = s * t`, `v = s * (1 - t)`). Dieses flache Dreieck wird in einem einzigen Präzisionsschritt gleichmäßig in ein **4×4-Raster aus 16 flächengleichen Kinddreiecken** unterteilt (10 aufrechte und 6 umgekehrte in 4 Zeilen, `1 + 3 + 5 + 7 = 16`):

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

*(Die Ziffern laufen zeilenweise von der Spitze aus von West nach Ost: `digit = r² + c`. Gerade Spalten sind aufrecht und ungerade Spalten sind umgekehrt. Siehe [SPEC.md §2.3](../../../SPEC.md#23-sub-triangle-ordering).)*

### Umgekehrte Zonen: vertikale Spiegelung

Wenn eine Zone in die entgegengesetzte Richtung zeigt (zum Beispiel bei den umgekehrten Ziffern `2`, `5`, `7`, `a`, `c`, `e` oben), werden ihre Kindzonen als **vertikale Spiegelung** angeordnet. Zeile `0` liegt an der unteren Spitze, die Spalten laufen aber weiterhin von **West nach Ost**:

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

Dadurch lassen sich Nachbarn leicht erkennen:

- **Osten ist immer `+1`** innerhalb einer Zeile, in jeder Zone auf jeder Präzisionsstufe.
- **Kantenziffern sind fest:** Eine Zone mit der Endziffer `0/1/4/9` liegt an der Westkante ihrer Elternzone, `0/3/8/f` an der Ostkante und `9/b/d/f` an der Basiskante.
- **Horizontale Kanten behalten Ziffern:** Die Basiskinder einer aufrechten Zone (`9, b, d, f`) berühren die Kinder mit denselben Ziffern in der umgekehrten Zone jenseits dieser Kante. Dasselbe gilt am Äquator, wo sich nur die Oktantenziffer ändert (`1↔5`, `2↔6`, …).
- **Schräge Kanten kehren Zeilen um:** Die Ostspalte einer Zone trifft auf die Westspalte der nächsten Zone in umgekehrter Zeilenfolge (`0↔9`, `3↔4`, `8↔1`, `f↔0`).

### Warum 16 mit HTM / QTM zusammenhängt

Topologisch entspricht eine 16-fache Dreiecksunterteilung **zwei Runden mit jeweils 4-facher Teilung** (4 × 4 = 16). Hexzone unterteilt jedoch gleichmäßig im flachen, flächentreuen `(u, v)`-Raum statt entlang von Großkreis-Mittelpunkten (deshalb teilt es mit HTM/QTM die *Topologie*, nicht die exakten Zonengrenzen):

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

## 3. Progressiver Zoom (Beispielcode)

Jedes angehängte Hexadezimalzeichen verkleinert die Zonenfläche um den Faktor **16** (die Kantenlänge um rund den Faktor **4**). Die Präzision (`precision >= 1`) entspricht der kanonischen Codelänge: **`1–16` sind garantiert** in der Spezifikation ohne harte Obergrenze des Formats, und **`12` ist das empfohlene Alltagsmaximum auf der Erde**. Mit dem **fiktiven** Code `1a4c9e2b70f3` (plus den erweiterten Präzisionsziffern `84d2`) und den flächentreuen Erdmaßstabs-Schätzungen aus [COMPARISONS.md](comparisons.md#4-geschätzte-granularität-nach-zeichenanzahl) (auf jedem anderen Globus mit Radius $R$ skaliert die Fläche mit $R^2$ und die Kantenlänge mit $R$):

| Beispielcode | Präzision | Ungef. Fläche | Ungef. Kante | Maßstab |
| --- | ---: | ---: | ---: | --- |
| `1` | 1 | 63,8 Mio. km² | ~10.008 km | Hemisphärenquadrant |
| `1a` | 2 | 3,98 Mio. km² | ~3.034 km | Subkontinent / großes Land |
| `1a4` | 3 | 249.056 km² | ~758 km | Land / großer Bundesstaat |
| `1a4c` | 4 | 15.566 km² | ~190 km | Region / kleiner Staat |
| `1a4c9` | 5 | 973 km² | ~47,4 km | Großstadt / Metropolregion |
| `1a4c9e` | 6 | 60,8 km² | ~11,9 km | Mittlere Stadt / großer Bezirk |
| `1a4c9e2` | 7 | 3,80 km² | ~2,96 km | Stadtteil / Viertel |
| `1a4c9e2b` | 8 | 0,24 km² | ~741 m | Kleines Viertel / mehrere Häuserblocks |
| `1a4c9e2b7` | 9 | 14.845 m² | ~185 m | Häuserblock / großer Komplex |
| `1a4c9e2b70` | 10 | 928 m² | ~46,3 m | Großes Gebäude |
| `1a4c9e2b70f` | 11 | 58,0 m² | ~11,6 m | Haus / kleines Gebäude |
| `1a4c9e2b70f3` | 12 | 3,62 m² | ~2,89 m | Raum / Haustür / Parkplatz *(Alltagsmaximum)* |
| `1a4c9e2b70f38` | 13 | 0,23 m² | ~0,72 m | Submeter-Fläche *(erweitert)* |
| `1a4c9e2b70f384` | 14 | 141,6 cm² | ~18,1 cm | Lehrbuch / Bodenfliese *(erweitert)* |
| `1a4c9e2b70f384d` | 15 | 8,85 cm² | ~4,52 cm | Tasse / Untersetzer *(erweitert)* |
| `1a4c9e2b70f384d2` | 16 | 0,55 cm² | ~1,13 cm | Fingerspitze / Briefmarke *(erweitert)* |

Das Abschneiden von Zeichen zoomt immer exakt auf das umschließende Elterndreieck heraus:
- `1a4c9e2b70f` (ein Haus) liegt strikt innerhalb von `1a4c9e2` (seinem Viertel), das strikt innerhalb von `1a4c9e` (seiner Stadt) liegt, das wiederum strikt innerhalb von `1` (seinem Hemisphärenquadranten) liegt.

## 4. Vergleich zweier naher Punkte (Beispiel)

```text
Front door A:  1a4c9e2b70f3
Front door B:  1a4c9e2b70f8   -> same house/plot (shares 11 chars)
Neighbor:      1a4c9e2b70a1   -> same large building / lot area (shares 10 chars)
Across town:   1a4c9e5180c2   -> same city (shares 6 chars), different neighborhood
Other side:    6f02a9114b3e   -> different hemisphere & quadrant (0 shared chars)
```

Beachten Sie den Grenzhinweis: Wie bei jedem hierarchischen Raster (einschließlich Geohash und S2) können zwei Punkte direkt beidseitig einer **großen Zonenkante** (zum Beispiel unmittelbar am Äquator oder Nullmeridian) völlig unterschiedliche Präfixe haben, obwohl sie räumlich nebeneinander liegen. Exakte Präfix-Enthaltung garantiert: *Ein gemeinsames Präfix bedeutet räumliche Nähe*, nicht aber *räumliche Nähe bedeutet immer ein gemeinsames Präfix*.

## 5. Anzeigegruppierung (`5-5-2`)

Der kanonisch gespeicherte Code ist eine unformatierte Kleinbuchstaben-Zeichenfolge gemäß `^[1-8][0-9a-f]*$` (z. B. `1a4c9e2b70f3`), was Sortierung, Speicherung und Präfixabgleich einfach hält. Für die menschliche Darstellung und das Teilen passt die Gruppierung **`△` + `5-5-2`** sauber zu alltäglichen Größenordnungen (mit `-4`-Blöcken jenseits von 12 Zeichen, z. B. `△1a4c9-e2b70-f3-84d2` bei `p = 16`):

```text
△1a4c9 - e2b70 - f3
   │       │     └── 12 chars (~3.6 m², ~2.9 m edge): door / room / vehicle
   │       └──────── 10 chars (~928 m², ~46 m edge):  building / lot
   └────────────────  5 chars (~973 km², ~47 km edge): metro / large city
```

- **Teilcodes bleiben natürlich:** `△1a4c9` (Metropolregion), `△1a4c9-e2b` (Viertel/Häuserblock), `△1a4c9-e2b70` (Gebäude), `△1a4c9-e2b70-f3` (Tür/Fahrzeug).
- **Hinweis zu Häusern:** Eine Hauszone von rund 58 m² hat **11 Zeichen** (`△1a4c9-e2b70-f`) und liegt in der letzten Zweiergruppe, während 12 Zeichen auf einen Raum, eine Haustür oder einen Parkplatz eingrenzen.
- **Alternative gleichmäßige Gruppierung (`4-4-4`):** `△1a4c-9e2b-70f3` bietet einen gleichmäßigen visuellen Rhythmus und 16-Bit-Ausrichtung, allerdings sind die Zwischengrenzen (Region / mehrere Häuserblocks) für den Alltag weniger praktisch.
- **Anzeigepräfix (`△`):** `format()` gibt das kanonische Unicode-Dreieckssymbol `△` (`U+25B3`) direkt ohne Leerzeichen vor der `5-5-2`-Gruppierung aus (z. B. `△1a4c9-e2b70-f3`). Dekodierer akzeptieren bei der Eingabe auch andere gebräuchliche Unicode-Dreiecke (wie `Δ`, `∆`, `▲`, `▽`, `▼`, `◁`, `▷`) sowie optionale Leerzeichen, weisen aber ASCII-Ersatzzeichen wie `^`, `<`, `>` oder `|>` zurück.
- **URI-Präfix (`hexzone:`):** Für Links, Deep-Links und eindeutiges Erkennen im Fließtext wird das URI-Schema `hexzone:` vorangestellt (z. B. kanonisch `hexzone:1a4c9e2b70f3` oder bei der Eingabe auch `hexzone:1a4c9-e2b70-f3`). Wie bei `geo:`-URIs (RFC 5870) wird keine `//`-Authority verwendet.
- **Dekodierung:** Dekodierer entfernen optional ein einzelnes führendes ASCII-Präfix `hexzone:` (ohne Beachtung der Groß-/Kleinschreibung) oder ein einzelnes führendes Unicode-Dreieckssymbol aus [SPEC.md §3](../../../SPEC.md#3-encoding-format) (optional mit vorangestellten ASCII-Leerzeichen), entfernen ASCII-Bindestriche (`-`) und ASCII-Leerzeichen (`' '`) an beliebiger Stelle im Rest, prüfen strikt gegen ASCII `^[1-8][0-9a-fA-F]*$` und wandeln in Kleinbuchstaben um (`0x`, `_`, `hexzone://`, `^`, `|>` und andere Zeichen werden abgewiesen). Kodierer geben standardmäßig den unformatierten kanonischen String aus und bieten optionale Hilfsfunktionen für die `△5-5-2`-Anzeige und `hexzone:<canonical>`-URIs.
