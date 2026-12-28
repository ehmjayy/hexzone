# Antécédents et comparaisons de systèmes

Notes de conception internes comparant Hexzone aux systèmes d'indexation spatiale hiérarchique apparentés, précisant la filiation avec HTM et QTM, et estimant la granularité des zones selon la longueur du code.

> **Remarque :** Les résumés des systèmes antérieurs constituent un contexte de référence et doivent être vérifiés par rapport aux articles ou spécifications d'origine avant toute affirmation formelle dans la documentation publique ou dans `SPEC.md`.

## 1. Filiation : HTM et QTM

Hexzone partage le même principe géométrique de base que **HTM** (Hierarchical Triangular Mesh) et **QTM** (Quaternary Triangular Mesh, Geoffrey Dutton) : un octaèdre composé de 8 triangles sphériques subdivisé récursivement en 4 triangles enfants à partir des milieux des arêtes.

| Propriété | HTM | QTM (Dutton) | Hexzone (v0.1.0) |
| --- | --- | --- | --- |
| Origine principale | Astronomie (relevé céleste SDSS) | Données géospatiales mondiales, géodésie, SIG | Positionnement mondial polyvalent |
| Forme de base | Octaèdre (8 triangles sphériques) | Octaèdre (8 triangles sphériques) | Octaèdre (8 triangles sphériques) |
| Division par niveau | 4 enfants (milieux des arêtes) | 4 enfants (milieux des arêtes) | 16 enfants (deux divisions en 4 par chiffre) |
| Base numérique | Base 4 | Base 4 | Base 16 (hexadécimal) |
| Numérotation des enfants | `0–2` sommets, `3` centre | `0` centre, `1–3` sommets | Par rangée `r² + c`, miroir vertical |
| Étiquettes des faces racines / octants | `N0–N3`, `S0–S3` | `1–8` | `1–8` |
| Inclusion par préfixe | Exacte | Exacte | Exacte |

### Comment décrire la relation avec exactitude

- **Cousin ou variante, pas couche d'abstraction.** Hexzone ne repose pas au-dessus de HTM/QTM. Il reprend la même idée de triangles octaédriques et regroupe deux tours de subdivision (`4 × 4 = 16`) dans chaque chiffre hexadécimal, ce qui donne à un code Hexzone de précision $n$ la même résolution qu'un code HTM/QTM de profondeur $2(n-1)$ pour une longueur environ deux fois plus courte.
- **Ne pas prétendre que QTM est dédié à l'astronomie.** Opposer « positionnement mondial plutôt qu'astronomie » est exact pour HTM, mais Dutton a conçu QTM spécifiquement pour la Terre et les données géospatiales.
- **Précision géométrique.** Comme Hexzone utilise une projection équivalente fermée sur chaque octant plutôt qu'une subdivision aux milieux des grands cercles, il ne partage que la *topologie* avec HTM/QTM, pas les limites exactes ni les aires des zones.
- **Formulation précise plutôt que qualificatifs vagues.** Plutôt que de décrire Hexzone simplement comme « plus accessible », reliez cette idée à des propriétés concrètes : codes compacts, inclusion exacte par préfixe, raffinement progressif caractère par caractère et spécification minimale implémentable dans différents langages sans bibliothèque lourde.

## 2. Comparaison avec d'autres systèmes d'indexation spatiale

| Système | Géométrie de base | Encodage / base | Inclusion parent-enfant exacte | Comportement aux pôles et à l'antiméridien | Uniformité des surfaces | Complexité d'implémentation |
| --- | --- | --- | --- | --- | --- | --- |
| **Hexzone (v0.1.0)** | Octaèdre (triangles) | Base 16 (chaîne hex.) | Oui | Propre (les pôles sont des sommets, les arêtes s'alignent sur les méridiens) | Équivalente (sphère unité fermée, ~±0,67 % sur WGS84) | Faible |
| **HTM** | Octaèdre (triangles) | Base 4 (ou ID entier) | Oui | Propre | Inégale (variation ~2×) | Faible à moyenne |
| **QTM** | Octaèdre (triangles) | Base 4 | Oui | Propre | Inégale (variation ~2×, selon la variante) | Faible à moyenne |
| **S2 (Google)** | Cube (quadrilatères) | Jeton de cellule base 16 (64 bits) | Oui | Propre | Très bonne (déformation quadratique) | Élevée (grande bibliothèque de référence) |
| **H3 (Uber)** | Icosaèdre (hexagones) | ID hex. 64 bits | Approximative uniquement | Propre (12 pentagones) | Très bonne | Élevée |
| **Geohash** | Grille plate lat/lon | Base 32 | Oui (sauf raccords) | Déformation vers les pôles, coupure à ±180° | Médiocre (rétrécit selon $\cos(\text{lat})$) | Très faible |
| **Plus Codes (OLC)** | Grille plate lat/lon | Base 20 (avec séparateur `+`) | Oui | Déformation vers les pôles, coupure à ±180° | Médiocre (rétrécit selon $\cos(\text{lat})$) | Très faible |
| **what3words** | Grille plate lat/lon (fixe ~3 m × 3 m) | 3 mots du dictionnaire (par langue) | Non (volontairement mélangé) | Carrés de taille fixe (grille propriétaire) | Bonne (~3 m × 3 m nominal) | Propriétaire / fermé |

### Référence la plus proche : S2

S2 est le système auquel Hexzone est le plus susceptible d'être comparé en pratique : il utilise lui aussi une projection polyédrique, une inclusion hiérarchique exacte et des jetons hexadécimaux compacts. Le compromis de S2 réside dans le poids et la complexité de son implémentation.

### Contraste : what3words

what3words mérite d'être mentionné car les personnes qui évaluent des codes de localisation quotidiens le citent souvent aux côtés de Plus Codes, alors qu'il se situe à l'extrémité opposée de presque tous les axes de conception :

- **Aucune hiérarchie ni précision progressive :** des carrés adjacents reçoivent des mots sans rapport (volontairement mélangés), et chaque carré mesure environ 3 m × 3 m (~9 m²), ce qui se rapproche le plus d'un **code Hexzone de 12 caractères** (~3,6 m²) plutôt que de 11 caractères (~58 m²).
- **Fermé et dépendant de la langue :** l'algorithme est propriétaire plutôt qu'une spécification mathématique ouverte, et chaque langue emploie une liste de mots distincte. Cela troque également la compacité mathématique contre des ambiguïtés de pluriels, d'homophones et d'orthographe.
- **Reconnaissance équitable :** trois mots courants sont plus faciles à prononcer à voix haute ou à retenir brièvement qu'une chaîne hexadécimale de 11 à 12 caractères. Hexzone rivalise sur la hiérarchie, l'ouverture, l'universalité et la simplicité plutôt que sur la mémorisation orale.

### Autres compromis à garder à l'esprit

- **Pas de précision en base 16 :** comme la base 16 divise la surface d'une zone par **16** (et la longueur d'arête par **4**) à chaque caractère, les sauts de résolution sont assez larges comparés à la base 4 (4× en surface) ou à la base 2 (2× en surface), par exemple en passant directement d'environ 928 m² à environ 58 m².
- **Triangles inversés :** sur une grille triangulaire octaédrique, un sous-triangle sur deux est inversé. Hexzone gère cela grâce à une règle fermée de miroir vertical à chaque niveau plutôt qu'à une table de correspondance ou une machine à états d'orientation.

## 3. Positionnement de Hexzone

Si l'objectif était uniquement d'adopter un index géographique de production existant, S2, H3 ou Plus Codes répondraient déjà à ce besoin. Le créneau de Hexzone se situe à l'intersection précise de :

1. **Spécification simple et autonome :** facile à implémenter nativement dans différents langages à partir des vecteurs de test canoniques, sans porter une vaste bibliothèque géométrique comme S2 ou H3.
2. **Cohérence mondiale et imbrication exacte :** aucune déformation polaire ni coupure à l'antiméridien (contrairement à Geohash/Plus Codes), et inclusion parent-enfant exacte par préfixe (contrairement à H3).
3. **Alignement sphérique naturel :** un octaèdre aligne ses sommets sur les pôles ainsi que sur les intersections entre l'équateur et les méridiens, si bien que l'octant encode naturellement l'hémisphère et le quadrant sur Terre comme sur tout autre globe.
4. **Codes hexadécimaux compacts et progressifs :** plus courts que les chaînes HTM/QTM en base 4, avec une précision monotone à mesure que l'on ajoute des chiffres hexadécimaux.

## 4. Granularité estimée selon le nombre de caractères

Hypothèses :
- Le caractère 1 est l'octant (`precision 1`), donc `precision` est égal au nombre de caractères canoniques.
- Rayon moyen de la Terre $R = 6{,}371.0088\text{ km}$, surface totale $4\pi R^2 \approx 510{,}065{,}881\text{ km}^2$ et aire d'un octant $A_1 \approx 63{,}758{,}235\text{ km}^2$. *(Valeurs terrestres indiquées. Pour tout autre globe de rayon $R$, la surface varie en $R^2$ et la longueur d'arête en $R$.)*
- Zones d'aire approximativement égale à chaque niveau de précision ($A_p = A_1 / 16^{p-1}$).
- La longueur d'arête à la précision 1 est le quart de circonférence $\frac{\pi}{2} R \approx 10{,}008\text{ km}$. Aux précisions supérieures, la longueur d'arête est approximée par un triangle équilatéral plat de même aire : $s \approx \sqrt{4A / \sqrt{3}} \approx 1.52\sqrt{A}$.

| Précision (car.) | Surface approx. | Longueur d'arête approx. | Échelle typique |
| ---: | ---: | ---: | --- |
| 1 | 63 758 235 km² | ~10 008 km | Quadrant d'hémisphère |
| 2 | 3 984 890 km² | ~3 034 km | Sous-continent / grand pays |
| 3 | 249 056 km² | ~758 km | Pays / grand État |
| 4 | 15 566 km² | ~190 km | Région / petit État |
| 5 | 972,9 km² | ~47,4 km | **Grande ville / aire métropolitaine** |
| 6 | 60,8 km² | ~11,9 km | **Ville moyenne / grand arrondissement** |
| 7 | 3,80 km² | ~2,96 km | **Quartier / secteur** |
| 8 | 0,24 km² (23,8 ha) | ~741 m | **Petit quartier / plusieurs îlots** |
| 9 | 14 845 m² (1,48 ha) | ~185 m | Îlot urbain / grand complexe |
| 10 | 928 m² | ~46,3 m | **Grand bâtiment** (bureaux, immeuble, entrepôt) |
| 11 | 58,0 m² | ~11,6 m | **Maison / petit bâtiment** |
| 12 | 3,62 m² | ~2,89 m | Pièce / porte d'entrée / place de parking |
| 13 | 0,23 m² | ~0,72 m | Surface submétrique |
| 14 | 141,6 cm² | ~18,1 cm | Manuel / carreau de sol *(précision étendue)* |
| 15 | 8,85 cm² | ~4,52 cm | Tasse / sous-verre *(précision étendue)* |
| 16 | 0,55 cm² | ~1,13 cm | Bout du doigt / timbre *(précision étendue, limite `uint64`)* |

### Ordres de grandeur

- **Ville :** 5–6 caractères
- **Quartier :** 7–8 caractères
- **Bâtiment :** 9–10 caractères
- **Maison :** 10–11 caractères (11 caractères tombent de manière fiable dans l'emprise d'une maison individuelle, et 10 caractères couvrent une grande maison avec jardin ou un bâtiment commercial)

*(Si Hexzone utilisait une subdivision aux milieux des grands cercles plutôt qu'une projection équivalente, les aires et longueurs d'arêtes individuelles à une précision donnée varieraient autour de ces moyennes (jusqu'à environ 2× en surface), les zones équatoriales et proches des sommets différant des zones centrales.)*
