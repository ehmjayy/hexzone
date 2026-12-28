# Vorarbeiten und Systemvergleiche

Interne Designnotizen zum Vergleich von Hexzone mit verwandten hierarchischen räumlichen Indizierungssystemen, zur Einordnung gegenüber HTM und QTM sowie zur Schätzung der Zonengranularität nach Codelänge.

> **Hinweis:** Die Zusammenfassungen früherer Systeme dienen als Hintergrundreferenz und sollten vor formellen Aussagen in öffentlicher Dokumentation oder in `SPEC.md` anhand der Primärarbeiten und Spezifikationen geprüft werden.

## 1. Abstammung: HTM und QTM

Hexzone teilt dasselbe geometrische Grundkonzept wie **HTM** (Hierarchical Triangular Mesh) und **QTM** (Quaternary Triangular Mesh, Geoffrey Dutton): ein Oktaeder aus 8 sphärischen Dreiecken, der rekursiv an den Kantenmittelpunkten in 4 Kinddreiecke unterteilt wird.

| Eigenschaft | HTM | QTM (Dutton) | Hexzone (v0.1.0) |
| --- | --- | --- | --- |
| Ursprung | Astronomie (SDSS-Himmelsdurchmusterung) | Globale Geodaten, Geodäsie, GIS | Allgemeine globale Positionierung |
| Grundform | Oktaeder (8 sphärische Dreiecke) | Oktaeder (8 sphärische Dreiecke) | Oktaeder (8 sphärische Dreiecke) |
| Teilung pro Stufe | 4 Kindzonen (Kantenmittelpunkte) | 4 Kindzonen (Kantenmittelpunkte) | 16 Kindzonen (zwei 4er-Teilungen pro Ziffer) |
| Ziffernbasis | Basis 4 | Basis 4 | Basis 16 (hexadezimal) |
| Kindnummerierung | `0–2` Ecken, `3` Mitte | `0` Mitte, `1–3` Ecken | Zeilenweise `r² + c`, vertikale Spiegelung |
| Wurzel-/Oktantenbezeichner | `N0–N3`, `S0–S3` | `1–8` | `1–8` |
| Präfix-Enthaltung | Exakt | Exakt | Exakt |

### Wie die Beziehung genau zu beschreiben ist

- **Geschwistermodell/Variante, keine Abstraktionsschicht.** Hexzone baut nicht auf HTM/QTM auf. Es nutzt dieselbe Oktaeder-Dreiecksidee und packt zwei Unterteilungsrunden (`4 × 4 = 16`) in eine Hex-Ziffer. Dadurch erreicht ein Hexzone-Code der Präzision $n$ dieselbe Auflösung wie ein HTM/QTM-Code der Tiefe $2(n-1)$ bei etwa halber Zeichenlänge.
- **Nicht behaupten, QTM sei für die Astronomie gedacht.** Der Gegensatz „globale Positionierung statt Astronomie“ trifft auf HTM zu, aber Dutton hat QTM ausdrücklich für Erd- und Geodaten entwickelt.
- **Geometrischer Hinweis.** Da Hexzone eine geschlossene, flächentreue Projektion auf jeden Oktanten nutzt statt Großkreis-Mittelpunktunterteilung, teilt es mit HTM/QTM nur die *Topologie*, nicht die exakten Zonengrenzen oder Flächen.
- **Konkrete Einordnung statt vager Etiketten.** Statt Hexzone bloß als „zugänglicher“ zu bezeichnen, sollte diese Aussage an konkrete Eigenschaften geknüpft werden: kompakte Codes, exakte Präfix-Enthaltung, schrittweise Verfeinerung um je ein Zeichen und eine schlanke Spezifikation, die sich ohne große Bibliotheken in verschiedenen Sprachen umsetzen lässt.

## 2. Vergleich mit weiteren räumlichen Indizierungssystemen

| System | Grundgeometrie | Kodierung / Basis | Exakte Eltern-Kind-Enthaltung | Verhalten an Polen und Datumsgrenze | Flächengleichheit | Implementierungsaufwand |
| --- | --- | --- | --- | --- | --- | --- |
| **Hexzone (v0.1.0)** | Oktaeder (Dreiecke) | Basis 16 (Hex-String) | Ja | Sauber (Pole sind Ecken, Kanten folgen Meridianen) | Flächentreu (geschlossen auf Einheitskugel, ~±0,67 % auf WGS84) | Gering |
| **HTM** | Oktaeder (Dreiecke) | Basis 4 (oder Integer-ID) | Ja | Sauber | Ungleich (~2× Abweichung) | Gering bis mittel |
| **QTM** | Oktaeder (Dreiecke) | Basis 4 | Ja | Sauber | Ungleich (~2× Abweichung, je nach Variante) | Gering bis mittel |
| **S2 (Google)** | Würfel (Quads) | Basis-16-Zelltoken (64 Bit) | Ja | Sauber | Sehr gut (quadratische Verzerrung) | Hoch (große Referenzbibliothek) |
| **H3 (Uber)** | Ikosaeder (Sechsecke) | 64-Bit-Hex-ID | Nur näherungsweise | Sauber (12 Fünfecke) | Sehr gut | Hoch |
| **Geohash** | Flaches Lat/Lon-Raster | Basis 32 | Ja (außer an Nähten) | Verzerrt zu den Polen, bricht bei ±180° | Schlecht (schrumpft mit $\cos(\text{lat})$) | Sehr gering |
| **Plus Codes (OLC)** | Flaches Lat/Lon-Raster | Basis 20 (mit `+`-Trenner) | Ja | Verzerrt zu den Polen, bricht bei ±180° | Schlecht (schrumpft mit $\cos(\text{lat})$) | Sehr gering |
| **what3words** | Flaches Lat/Lon-Raster (fest ~3 m × 3 m) | 3 Wörterbuchwörter (pro Sprache) | Nein (absichtlich gemischt) | Feste Quadrate (proprietäres Raster) | Gut (nominal ~3 m × 3 m) | Proprietär / geschlossen |

### Nächster Vergleichswert: S2

S2 ist das System, mit dem Hexzone in der Praxis am ehesten verglichen wird: Es verwendet ebenfalls eine Polyederprojektion, exakte hierarchische Enthaltung und kompakte hexadezimale Zelltokens. Der Nachteil von S2 liegt im Gewicht und der Komplexität der Implementierung.

### Kontrast: what3words

what3words ist erwähnenswert, weil es bei der Bewertung von Alltagscodes oft zusammen mit Plus Codes genannt wird, obwohl es bei fast allen Designachsen am entgegengesetzten Ende steht:

- **Keine Hierarchie oder progressive Präzision:** Benachbarte Quadrate haben völlig unabhängige Wörter (absichtlich gemischt), und jedes Quadrat hat eine feste Größe von ~3 m × 3 m (~9 m²), was am ehesten einem **12-stelligen Hexzone-Code** (~3,6 m²) entspricht (gegenüber 11 Stellen mit ~58 m²).
- **Geschlossen und sprachabhängig:** Der Algorithmus ist proprietär statt eine offene mathematische Spezifikation, und jede Sprache nutzt eine eigene Wortliste. Außerdem werden mathematische Kompaktheit gegen Mehrdeutigkeiten bei Pluralformen, Homophonen und Schreibweisen getauscht.
- **Faire Anerkennung:** Drei geläufige Wörter lassen sich leichter aussprechen oder kurz merken als eine 11- bis 12-stellige Hex-Zeichenfolge. Hexzone punktet bei Hierarchie, Offenheit, Universalität und Einfachheit, nicht bei der gesprochenen Einprägsamkeit.

### Weitere Abwägungen

- **Große Hex-Stufen:** Da die Basis 16 die Zonenfläche pro Zeichen durch **16** (und die Kantenlänge durch **4**) teilt, sind die Auflösungssprünge relativ grob im Vergleich zu Basis 4 (4× Fläche) oder Basis 2 (2× Fläche), etwa direkt von ~928 m² auf ~58 m².
- **Umgekehrte Dreiecke:** In einem oktaedrischen Dreiecksraster stehen Unterdreiecke abwechselnd auf dem Kopf. Hexzone löst das mit einer geschlossenen vertikalen Spiegelungsregel pro Stufe statt mit einer Nachschlagetabelle oder einem Orientierungsautomaten.

## 3. Wo Hexzone seinen Platz hat

Ginge es nur darum, einen bestehenden produktiven Geo-Index einzusetzen, würden S2, H3 oder Plus Codes diesen Bedarf bereits abdecken. Die Nische von Hexzone ist die Schnittmenge aus:

1. **Einfache, eigenständige Spezifikation**: leicht nativ in verschiedenen Sprachen anhand kanonischer Testvektoren umsetzbar, ohne eine große Geometriebibliothek wie S2 oder H3 portieren zu müssen.
2. **Globale Konsistenz und exakte Verschachtelung**: keine Polverzerrung und keine Nahtstelle an der Datumsgrenze (anders als Geohash/Plus Codes) sowie exakte präfixbasierte Eltern-Kind-Enthaltung (anders als H3).
3. **Natürliche Kugelausrichtung**: Ein Oktaeder richtet seine Ecken an den Polen sowie an den Schnittpunkten von Äquator und Meridianen aus, sodass der Oktant Hemisphäre und Quadrant auf der Erde oder jedem anderen Globus natürlich kodiert.
4. **Kompakte, progressive Hex-Codes**: kürzer als HTM/QTM-Strings zur Basis 4, mit monoton steigender Präzision bei jeder weiteren Hex-Ziffer.

## 4. Geschätzte Granularität nach Zeichenanzahl

Annahmen:
- Zeichen 1 ist der Oktant (`precision 1`), daher entspricht `precision` der kanonischen Zeichenanzahl.
- Mittlerer Erdradius $R = 6{,}371.0088\text{ km}$, Oberfläche $4\pi R^2 \approx 510{,}065{,}881\text{ km}^2$ und Oktantenfläche $A_1 \approx 63{,}758{,}235\text{ km}^2$. *(Werte für die Erde. Auf jedem anderen Globus mit Radius $R$ skaliert die Fläche mit $R^2$ und die Kantenlänge mit $R$.)*
- Ungefähr flächengleiche Zonen auf jeder Präzisionsstufe ($A_p = A_1 / 16^{p-1}$).
- Die Kantenlänge bei Präzision 1 ist der Viertelumfang $\frac{\pi}{2} R \approx 10{,}008\text{ km}$. Für höhere Präzisionsstufen wird die Kantenlänge über ein flaches gleichseitiges Dreieck gleicher Fläche angenähert: $s \approx \sqrt{4A / \sqrt{3}} \approx 1.52\sqrt{A}$.

| Präzision (Zeichen) | Ungef. Fläche | Ungef. Kantenlänge | Typischer Maßstab |
| ---: | ---: | ---: | --- |
| 1 | 63.758.235 km² | ~10.008 km | Hemisphärenquadrant |
| 2 | 3.984.890 km² | ~3.034 km | Subkontinent / großes Land |
| 3 | 249.056 km² | ~758 km | Land / großer Bundesstaat |
| 4 | 15.566 km² | ~190 km | Region / kleiner Staat |
| 5 | 972,9 km² | ~47,4 km | **Großstadt / Metropolregion** |
| 6 | 60,8 km² | ~11,9 km | **Mittlere Stadt / großer Bezirk** |
| 7 | 3,80 km² | ~2,96 km | **Stadtteil / Viertel** |
| 8 | 0,24 km² (23,8 ha) | ~741 m | **Kleines Viertel / mehrere Häuserblocks** |
| 9 | 14.845 m² (1,48 ha) | ~185 m | Häuserblock / großer Komplex |
| 10 | 928 m² | ~46,3 m | **Großes Gebäude** (Büro, Mehrfamilienhaus, Lagerhalle) |
| 11 | 58,0 m² | ~11,6 m | **Haus / kleines Gebäude** |
| 12 | 3,62 m² | ~2,89 m | Raum / Haustür / Parkplatz |
| 13 | 0,23 m² | ~0,72 m | Submeter-Fläche |
| 14 | 141,6 cm² | ~18,1 cm | Lehrbuch / Bodenfliese *(erweiterte Präzision)* |
| 15 | 8,85 cm² | ~4,52 cm | Tasse / Untersetzer *(erweiterte Präzision)* |
| 16 | 0,55 cm² | ~1,13 cm | Fingerspitze / Briefmarke *(erweiterte Präzision, `uint64`-Grenze)* |

### Faustregeln

- **Stadt:** 5–6 Zeichen
- **Stadtteil:** 7–8 Zeichen
- **Gebäude:** 9–10 Zeichen
- **Haus:** 10–11 Zeichen (11 Zeichen treffen zuverlässig den Grundriss eines einzelnen Hauses, und 10 Zeichen decken ein größeres Haus mit Garten oder ein Geschäftsgebäude ab)

*(Würde Hexzone statt einer flächentreuen Projektion eine Großkreis-Mittelpunktunterteilung verwenden, lägen die Flächen und Kantenlängen der einzelnen Zonen auf derselben Präzisionsstufe um diese Mittelwerte gestreut (bis etwa Faktor 2 bei der Fläche), wobei Äquator- und Eckzonen von zentralen Zonen abwichen.)*
