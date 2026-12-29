# Exemples conceptuels de Hexzone

> **Illustratif / Non normatif :** Les exemples de codes dans ce document sont des **valeurs fictives** destinées à bâtir une intuition. La spécification normative v0.1.0 se trouve dans [SPEC.md](../../../SPEC.md) (consultez [SPEC.md](../../../SPEC.md) et [test-vectors/](../../../test-vectors/README.md) plutôt que ces codes fictifs pour les vecteurs exacts).

## 1. Précision 1 : les 8 octants

Hexzone part d'un octaèdre aligné sur les axes inscrit dans une **sphère unité pure** (applicable à n'importe quel globe, la Terre est représentée ci-dessous) : 4 octants triangulaires dans l'hémisphère Nord (`1–4`) et 4 dans l'hémisphère Sud (`5–8`), ordonnés d'ouest en est à partir de `180°W` :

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

- Chaque octant possède un sommet à un pôle et deux sommets sur l'équateur, séparés de 90°.
- En coordonnées cartésiennes sur la sphère unité, chaque octant correspond directement à une combinaison de signes `(±x, ±y, ±z)` (les adaptateurs ellipsoïdaux/authaliques tels que WGS84 se trouvent hors de la spécification de base).
- Dans une implémentation réelle, le chiffre racine encode proprement l'hémisphère et le quadrant.

## 2. Un chiffre hexadécimal = 16 sous-triangles

Chaque octant est projeté sur un triangle plat via une **projection équivalente fermée par octant** (base triangulaire de Collignon : `s = sqrt(1 - |z|)`, `t = lon_local / (π/2)`, `u = s * t`, `v = s * (1 - t)`). Ce triangle plat se subdivise uniformément en une **grille 4×4 de 16 triangles enfants de même aire** en une seule étape de précision (10 orientés vers le haut et 6 inversés répartis sur 4 rangées, `1 + 3 + 5 + 7 = 16`) :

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

*(Les chiffres se lisent rangée par rangée depuis l'apex, d'ouest en est : `digit = r² + c`. Les colonnes paires sont droites et les colonnes impaires sont inversées. Voir [SPEC.md §2.3](../../../SPEC.md#23-sub-triangle-ordering).)*

### Zones inversées : miroir vertical

Lorsqu'une zone pointe dans l'autre sens (par exemple les chiffres inversés `2`, `5`, `7`, `a`, `c`, `e` ci-dessus), ses enfants sont disposés selon un **miroir vertical**. La rangée `0` se situe au sommet inférieur, mais les colonnes se lisent toujours **d'ouest en est** :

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

Cela rend les voisins faciles à reconnaître :

- **L'est vaut toujours `+1`** dans une même rangée, dans chaque zone et à chaque précision.
- **Les chiffres de bord sont fixes :** une zone se terminant par `0/1/4/9` se trouve sur le bord ouest de son parent, `0/3/8/f` sur son bord est et `9/b/d/f` sur son bord de base.
- **Les arêtes horizontales conservent les chiffres :** les enfants de base d'une zone droite (`9, b, d, f`) touchent les enfants portant les **mêmes chiffres** dans la zone inversée de l'autre côté de cette arête. Il en va de même à l'équateur, où seul le chiffre d'octant change (`1↔5`, `2↔6`, …).
- **Les arêtes obliques inversent les rangées :** la colonne est d'une zone rejoint la colonne ouest de la zone voisine en ordre inverse des rangées (`0↔9`, `3↔4`, `8↔1`, `f↔0`).

### Pourquoi 16 se rapporte à HTM / QTM

Topologiquement, une division triangulaire en 16 équivaut à **deux tours de division en 4** (4 × 4 = 16), bien que Hexzone subdivise uniformément dans l'espace plat équivalent `(u, v)` plutôt que le long des milieux des grands cercles (il partage donc la *topologie*, mais pas les limites exactes des zones, avec HTM/QTM) :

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

## 3. Zoom progressif (code fictif)

Ajouter un caractère hexadécimal réduit la zone d'un facteur **16× en surface** (environ **4× en longueur d'arête**). La précision (`precision >= 1`) est égale à la longueur du code canonique : **`1–16` sont garanties** dans la spécification sans limite supérieure stricte du format, et **`12` est le maximum quotidien recommandé sur Terre**. En utilisant le code **fictif** `1a4c9e2b70f3` (plus les chiffres de précision étendue `84d2`) et les estimations d'échelle terrestre à aire égale de [COMPARISONS.md](comparisons.md#4-granularité-estimée-selon-le-nombre-de-caractères) (sur tout autre globe de rayon $R$, la surface varie en $R^2$ et la longueur d'arête en $R$) :

| Code fictif | Précision | Surface approx. | Arête approx. | Concept |
| --- | ---: | ---: | ---: | --- |
| `1` | 1 | 63,8M km² | ~10 008 km | Quadrant d'hémisphère |
| `1a` | 2 | 3,98M km² | ~3 034 km | Sous-continent / grand pays |
| `1a4` | 3 | 249 056 km² | ~758 km | Pays / grand État |
| `1a4c` | 4 | 15 566 km² | ~190 km | Région / petit État |
| `1a4c9` | 5 | 973 km² | ~47,4 km | Grande ville / aire métropolitaine |
| `1a4c9e` | 6 | 60,8 km² | ~11,9 km | Ville moyenne / grand arrondissement |
| `1a4c9e2` | 7 | 3,80 km² | ~2,96 km | Quartier / secteur |
| `1a4c9e2b` | 8 | 0,24 km² | ~741 m | Petit quartier / plusieurs îlots |
| `1a4c9e2b7` | 9 | 14 845 m² | ~185 m | Îlot urbain / grand complexe |
| `1a4c9e2b70` | 10 | 928 m² | ~46,3 m | Grand bâtiment |
| `1a4c9e2b70f` | 11 | 58,0 m² | ~11,6 m | Maison / petit bâtiment |
| `1a4c9e2b70f3` | 12 | 3,62 m² | ~2,89 m | Pièce / porte d'entrée / place de parking *(max. quotidien)* |
| `1a4c9e2b70f38` | 13 | 0,23 m² | ~0,72 m | Surface submétrique *(étendue)* |
| `1a4c9e2b70f384` | 14 | 141,6 cm² | ~18,1 cm | Manuel / carreau de sol *(étendue)* |
| `1a4c9e2b70f384d` | 15 | 8,85 cm² | ~4,52 cm | Tasse / sous-verre *(étendue)* |
| `1a4c9e2b70f384d2` | 16 | 0,55 cm² | ~1,13 cm | Bout du doigt / timbre *(étendue)* |

Tronquer des caractères effectue toujours un zoom arrière vers le triangle parent exact qui englobe la zone :
- `1a4c9e2b70f` (une maison) est strictement à l'intérieur de `1a4c9e2` (son quartier), qui est strictement à l'intérieur de `1a4c9e` (sa ville), qui est strictement à l'intérieur de `1` (son quadrant d'hémisphère).

## 4. Comparer deux points proches (fictif)

```text
Front door A:  1a4c9e2b70f3
Front door B:  1a4c9e2b70f8   -> same house/plot (shares 11 chars)
Neighbor:      1a4c9e2b70a1   -> same large building / lot area (shares 10 chars)
Across town:   1a4c9e5180c2   -> same city (shares 6 chars), different neighborhood
Other side:    6f02a9114b3e   -> different hemisphere & quadrant (0 shared chars)
```

Remarque sur les frontières : comme pour toute grille hiérarchique (y compris Geohash et S2), deux points situés juste de part et d'autre d'une **arête de zone majeure** (par exemple directement de chaque côté de l'équateur ou du méridien d'origine) peuvent avoir des préfixes totalement différents même s'ils sont physiquement voisins. L'inclusion exacte par préfixe garantit qu'*un préfixe partagé implique la proximité*, mais pas que *la proximité implique toujours un préfixe partagé*.

## 5. Groupement d'affichage (`5-5-2`)

Le code canonique stocké est une chaîne en minuscules non formatée correspondant à `^[1-8][0-9a-f]*$` (ex. `1a4c9e2b70f3`), ce qui simplifie le tri, le stockage et la correspondance par préfixe. Pour l'affichage humain et le partage, le groupement **`△` + `5-5-2`** s'aligne proprement sur les échelles du quotidien (avec des blocs `-4` au-delà de 12 caractères, ex. `△1a4c9-e2b70-f3-84d2` à `p = 16`) :

```text
△1a4c9 - e2b70 - f3
   │       │     └── 12 chars (~3.6 m², ~2.9 m edge): door / room / vehicle
   │       └──────── 10 chars (~928 m², ~46 m edge):  building / lot
   └────────────────  5 chars (~973 km², ~47 km edge): metro / large city
```

- **Les codes partiels restent naturels :** `△1a4c9` (métropole), `△1a4c9-e2b` (quartier/îlot), `△1a4c9-e2b70` (bâtiment), `△1a4c9-e2b70-f3` (porte/véhicule).
- **Remarque sur les maisons :** une zone de maison d'environ 58 m² compte **11 caractères** (`△1a4c9-e2b70-f`), dans le dernier groupe de 2 caractères, tandis que 12 caractères resserrent la zone sur une pièce, une porte d'entrée ou une place de parking.
- **Style uniforme alternatif (`4-4-4`) :** `△1a4c-9e2b-70f3` offre un rythme visuel régulier et un alignement sur 16 bits, mais ses coupures intermédiaires (région / plusieurs îlots) sont moins pratiques pour le partage quotidien.
- **Préfixe d'affichage humain (`△`) :** `format()` émet le symbole triangle Unicode canonique `△` (`U+25B3`) directement devant le groupement `5-5-2` sans espace (ex. `△1a4c9-e2b70-f3`). Les décodeurs acceptent également d'autres glyphes triangulaires Unicode courants (tels que `Δ`, `∆`, `▲`, `▽`, `▼`, `◁`, `▷`) ainsi que des espaces optionnels en entrée, tout en rejetant les approximations ASCII non triangulaires comme `^`, `<`, `>` ou `|>`.
- **Préfixe URI (`hexzone:`) :** pour le partage, les liens profonds et l'analyse sans ambiguïté dans du texte libre, ajoutez le schéma URI `hexzone:` devant le code (ex. `hexzone:1a4c9e2b70f3` en forme canonique, ou `hexzone:1a4c9-e2b70-f3` accepté en entrée). Aucune autorité `//` n'est utilisée, à l'image des URI `geo:` (RFC 5870).
- **Décodage :** les décodeurs retirent de manière optionnelle un unique préfixe de schéma ASCII `hexzone:` (insensible à la casse) ou un unique symbole triangle Unicode figurant dans [SPEC.md §3](../../../SPEC.md#3-encoding-format) (éventuellement précédé d'espaces ASCII), retirent les tirets ASCII (`-`) et les espaces ASCII (`' '`) partout dans le reste de la chaîne, valident strictement par rapport à l'expression ASCII `^[1-8][0-9a-fA-F]*$` et convertissent en minuscules (en rejetant `0x`, `_`, `hexzone://`, `^`, `|>` et les autres caractères). Les encodeurs émettent par défaut la chaîne canonique non formatée, avec des utilitaires optionnels pour le formatage d'affichage `△5-5-2` et les URI `hexzone:<canonical>`.
