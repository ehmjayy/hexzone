# Exemplos Conceituais do Hexzone

> **Ilustrativo / Não Normativo:** Os códigos de exemplo neste documento são **ilustrativos** para construir intuição. A especificação normativa v0.1.0 está em [SPEC.md](../../../SPEC.md) (consulte [SPEC.md](../../../SPEC.md) e [test-vectors/](../../../test-vectors/README.md) em vez destes códigos fictícios para vetores exatos).

## 1. Precisão 1: Os 8 Octantes

O Hexzone começa com um octaedro alinhado aos eixos sobre uma **esfera unitária pura** (aplicável a qualquer globo, com a Terra mostrada abaixo): 4 octantes triangulares no Hemisfério Norte (`1–4`) e 4 no Hemisfério Sul (`5–8`), ordenados de oeste para leste a partir de `180°W`:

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

- Cada octante tem um vértice em um polo e dois vértices no equador, separados por 90°.
- Em coordenadas cartesianas na esfera unitária, cada octante corresponde diretamente a uma combinação de sinais `(±x, ±y, ±z)` (adaptadores elipsoidais ou autálicos, como WGS84, ficam fora da especificação central).
- Em uma implementação real, o dígito raiz codifica de forma limpa o hemisfério e o quadrante.

## 2. Um Dígito Hex = 16 Subtriângulos

Cada octante é mapeado em um triângulo plano por meio de uma **projeção equivalente de octante em forma fechada** (base triangular de Collignon: `s = sqrt(1 - |z|)`, `t = lon_local / (π/2)`, `u = s * t`, `v = s * (1 - t)`). Esse triângulo plano se subdivide uniformemente em uma **grade 4×4 de 16 triângulos filhos de mesma área** em um único passo de precisão (10 voltados para cima e 6 invertidos em 4 linhas, `1 + 3 + 5 + 7 = 16`):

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

*(Os dígitos percorrem linha por linha a partir do ápice, de oeste para leste: `digit = r² + c`. Colunas pares ficam voltadas para cima e colunas ímpares ficam invertidas. Consulte [SPEC.md §2.3](../../../SPEC.md#23-sub-triangle-ordering).)*

### Zonas invertidas: espelho vertical

Quando uma zona aponta na direção oposta (por exemplo, os dígitos invertidos `2`, `5`, `7`, `a`, `c`, `e` acima), seus filhos são dispostos como um **espelho vertical**. A linha `0` fica no vértice inferior, mas as colunas continuam indo de **oeste para leste**:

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

Isso torna os vizinhos fáceis de reconhecer:

- **Leste é sempre `+1`** dentro de uma linha, em qualquer zona e qualquer precisão.
- **Dígitos de borda são fixos:** uma zona terminada em `0/1/4/9` está na aresta oeste do pai, `0/3/8/f` na aresta leste e `9/b/d/f` na aresta da base.
- **Arestas horizontais mantêm os dígitos:** os filhos da base de uma zona voltada para cima (`9, b, d, f`) tocam os filhos com os **mesmos dígitos** na zona invertida do outro lado da aresta. O mesmo ocorre no equador, onde apenas o dígito do octante muda (`1↔5`, `2↔6`, …).
- **Arestas inclinadas invertem as linhas:** a coluna leste de uma zona encontra a coluna oeste da próxima zona em ordem reversa de linha (`0↔9`, `3↔4`, `8↔1`, `f↔0`).

### Como 16 se relaciona com HTM / QTM

Topologicamente, uma divisão triangular em 16 partes equivale a **duas rodadas de divisão em 4 partes** (4 × 4 = 16), embora o Hexzone subdivida uniformemente no espaço plano equivalente `(u, v)` em vez de usar pontos médios de grandes círculos (portanto compartilha a *topologia*, mas não os limites exatos das zonas, com HTM/QTM):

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

## 3. Zoom Progressivo (Código Fictício)

Adicionar um caractere hexadecimal reduz a zona em **16× na área** (cerca de **4× no comprimento da aresta**). A precisão (`precision >= 1`) é igual ao tamanho do código canônico: **`1–16` são garantidos** na especificação, sem limite rígido superior no formato, e **`12` é o máximo recomendado para o cotidiano na Terra**. Usando o código **fictício** `1a4c9e2b70f3` (mais os dígitos de precisão estendida `84d2`) e as estimativas de escala equivalente na Terra de [COMPARISONS.md](comparisons.md#4-granularidade-estimada-por-quantidade-de-caracteres) (em qualquer outro globo de raio $R$, a área escala por $R^2$ e a aresta por $R$):

| Código Fictício | Precisão | Área Aprox. | Aresta Aprox. | Conceito |
| --- | ---: | ---: | ---: | --- |
| `1` | 1 | 63,8M km² | ~10.008 km | Quadrante de hemisfério |
| `1a` | 2 | 3,98M km² | ~3.034 km | Subcontinente / país grande |
| `1a4` | 3 | 249.056 km² | ~758 km | País / estado grande |
| `1a4c` | 4 | 15.566 km² | ~190 km | Região / estado pequeno |
| `1a4c9` | 5 | 973 km² | ~47,4 km | Cidade grande / região metropolitana |
| `1a4c9e` | 6 | 60,8 km² | ~11,9 km | Cidade média / grande distrito |
| `1a4c9e2` | 7 | 3,80 km² | ~2,96 km | Bairro / distrito |
| `1a4c9e2b` | 8 | 0,24 km² | ~741 m | Bairro pequeno / várias quadras |
| `1a4c9e2b7` | 9 | 14.845 m² | ~185 m | Quarteirão / grande complexo |
| `1a4c9e2b70` | 10 | 928 m² | ~46,3 m | Edifício grande |
| `1a4c9e2b70f` | 11 | 58,0 m² | ~11,6 m | Casa / prédio pequeno |
| `1a4c9e2b70f3` | 12 | 3,62 m² | ~2,89 m | Cômodo / porta de entrada / vaga *(máx. cotidiano)* |
| `1a4c9e2b70f38` | 13 | 0,23 m² | ~0,72 m | Trecho submétrico *(estendida)* |
| `1a4c9e2b70f384` | 14 | 141,6 cm² | ~18,1 cm | Livro didático / piso *(estendida)* |
| `1a4c9e2b70f384d` | 15 | 8,85 cm² | ~4,52 cm | Xícara / porta-copos *(estendida)* |
| `1a4c9e2b70f384d2` | 16 | 0,55 cm² | ~1,13 cm | Ponta do dedo / selo *(estendida)* |

Truncar caracteres sempre reduz o zoom para o triângulo pai exato que contém a zona:
- `1a4c9e2b70f` (uma casa) está estritamente dentro de `1a4c9e2` (seu bairro), que está estritamente dentro de `1a4c9e` (sua cidade), que está estritamente dentro de `1` (seu quadrante de hemisfério).

## 4. Comparando Dois Pontos Próximos (Fictício)

```text
Front door A:  1a4c9e2b70f3
Front door B:  1a4c9e2b70f8   -> same house/plot (shares 11 chars)
Neighbor:      1a4c9e2b70a1   -> same large building / lot area (shares 10 chars)
Across town:   1a4c9e5180c2   -> same city (shares 6 chars), different neighborhood
Other side:    6f02a9114b3e   -> different hemisphere & quadrant (0 shared chars)
```

Observe a ressalva de fronteira: assim como em qualquer grade hierárquica (incluindo Geohash e S2), dois pontos exatamente em lados opostos de uma **borda principal de zona** (por exemplo, logo de cada lado do equador ou do meridiano principal) podem ter prefixos completamente diferentes mesmo estando fisicamente lado a lado. A contenção exata por prefixo garante que *prefixo compartilhado significa proximidade*, não que *proximidade sempre signifique prefixo compartilhado*.

## 5. Agrupamento de Exibição (`5-5-2`)

O código canônico armazenado é uma string em letras minúsculas sem formatação que corresponde a `^[1-8][0-9a-f]*$` (por exemplo, `1a4c9e2b70f3`), o que mantém a ordenação, o armazenamento e a correspondência de prefixos simples. Para exibição humana e compartilhamento, o agrupamento **`△` + `5-5-2`** se alinha de forma natural às escalas do dia a dia (com blocos `-4` além de 12 caracteres, como `△1a4c9-e2b70-f3-84d2` em `p = 16`):

```text
△1a4c9 - e2b70 - f3
   │       │     └── 12 chars (~3.6 m², ~2.9 m edge): door / room / vehicle
   │       └──────── 10 chars (~928 m², ~46 m edge):  building / lot
   └────────────────  5 chars (~973 km², ~47 km edge): metro / large city
```

- **Códigos parciais continuam naturais:** `△1a4c9` (região metropolitana), `△1a4c9-e2b` (bairro/quarteirão), `△1a4c9-e2b70` (edifício), `△1a4c9-e2b70-f3` (porta/veículo).
- **Nota sobre casa:** Uma zona de casa de ~58 m² tem **11 caracteres** (`△1a4c9-e2b70-f`), ficando dentro do grupo final de 2 caracteres, enquanto 12 caracteres estreitam para um cômodo, porta de entrada ou vaga de carro.
- **Estilo uniforme alternativo (`4-4-4`):** `△1a4c-9e2b-70f3` oferece ritmo visual uniforme e alinhamento de 16 bits, embora suas quebras intermediárias (região / várias quadras) sejam menos práticas para o compartilhamento diário.
- **Prefixo de exibição humana (`△`):** `format()` emite o símbolo triangular Unicode canônico `△` (`U+25B3`) diretamente antes do agrupamento `5-5-2`, sem espaço (por exemplo, `△1a4c9-e2b70-f3`). Os decodificadores também aceitam outros glifos triangulares Unicode comuns (como `Δ`, `∆`, `▲`, `▽`, `▼`, `◁`, `▷`) e espaços opcionais na entrada, rejeitando aproximações ASCII que não sejam triângulos, como `^`, `<`, `>` ou `|>`.
- **Prefixo de URI (`hexzone:`):** Para compartilhamento, deep links e leitura sem ambiguidade em texto livre, adicione o esquema de URI `hexzone:` (por exemplo, `hexzone:1a4c9e2b70f3` canônico, ou `hexzone:1a4c9-e2b70-f3` aceito na entrada). Nenhuma autoridade `//` é usada, seguindo o padrão das URIs `geo:` (RFC 5870).
- **Decodificação:** Os decodificadores removem opcionalmente um único prefixo ASCII de esquema `hexzone:` (sem diferenciar maiúsculas de minúsculas) ou um único símbolo triangular Unicode de [SPEC.md §3](../../../SPEC.md#3-encoding-format) (opcionalmente precedido por espaços ASCII), removem hífens ASCII (`-`) e espaços ASCII (`' '`) em qualquer posição do restante, validam estritamente contra ASCII `^[1-8][0-9a-fA-F]*$` e convertem para minúsculas (rejeitando `0x`, `_`, `hexzone://`, `^`, `|>` e outros caracteres). Os codificadores emitem a string canônica sem formatação por padrão, com auxiliares opcionais para formatação legível `△5-5-2` e URIs `hexzone:<canonical>`.
