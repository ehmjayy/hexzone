# Referências Anteriores e Comparações de Sistemas

Notas internas de projeto comparando o Hexzone com sistemas relacionados de indexação espacial hierárquica, esclarecendo sua linhagem em relação a HTM e QTM e estimando a granularidade das zonas por comprimento de código.

> **Nota:** Os resumos de sistemas anteriores servem como contexto de referência e devem ser verificados nos artigos e especificações primárias antes de afirmações formais em documentação pública ou em `SPEC.md`.

## 1. Linhagem: HTM e QTM

O Hexzone compartilha o mesmo conceito geométrico central do **HTM** (Hierarchical Triangular Mesh) e do **QTM** (Quaternary Triangular Mesh, de Geoffrey Dutton): um octaedro de 8 triângulos esféricos subdividido recursivamente em 4 triângulos filhos a partir dos pontos médios das arestas.

| Propriedade | HTM | QTM (Dutton) | Hexzone (v0.1.0) |
| --- | --- | --- | --- |
| Origem principal | Astronomia (levantamento SDSS) | Dados geoespaciais globais, geodesia e SIG | Posicionamento global de propósito geral |
| Forma base | Octaedro (8 triângulos esféricos) | Octaedro (8 triângulos esféricos) | Octaedro (8 triângulos esféricos) |
| Divisão por nível | 4 filhos (pontos médios das arestas) | 4 filhos (pontos médios das arestas) | 16 filhos (duas divisões em 4 por dígito) |
| Base dos dígitos | Base 4 | Base 4 | Base 16 (hexadecimal) |
| Numeração dos filhos | `0–2` cantos, `3` centro | `0` centro, `1–3` cantos | Por linha `r² + c`, espelho vertical |
| Rótulos de face/octante raiz | `N0–N3`, `S0–S3` | `1–8` | `1–8` |
| Contenção por prefixo | Exata | Exata | Exata |

### Como descrever essa relação com precisão

- **Sistema irmão/variante, não uma camada de abstração.** O Hexzone não fica acima do HTM/QTM. Ele usa a mesma ideia de triângulos octaédricos e compacta duas rodadas de subdivisão (`4 × 4 = 16`) em cada dígito hexadecimal, fazendo com que um código Hexzone de precisão $n$ tenha a mesma resolução de um código HTM/QTM de profundidade $2(n-1)$ com cerca de metade do comprimento da string.
- **Evite dizer que o QTM é para astronomia.** Contrastar "posicionamento global em vez de astronomia" é preciso para o HTM, mas Dutton criou o QTM especificamente para dados terrestres e geoespaciais.
- **Ressalva geométrica.** Como o Hexzone usa uma projeção equivalente em forma fechada em cada octante em vez de subdivisão pelos pontos médios de grandes círculos, ele compartilha apenas a *topologia* com HTM/QTM, não os limites ou áreas exatas das zonas.
- **Enquadramento específico em vez de rótulos vagos.** Em vez de descrever o Hexzone apenas como "mais acessível", associe essa ideia a propriedades concretas: códigos compactos, contenção exata por prefixo, refinamento progressivo por caractere e uma especificação mínima implementável em várias linguagens sem bibliotecas pesadas.

## 2. Comparação com Outros Sistemas de Indexação Espacial

| Sistema | Geometria Base | Codificação / Base | Contenção Exata Pai–Filho | Comportamento nos Polos e Antimeridiano | Uniformidade de Área | Complexidade de Implementação |
| --- | --- | --- | --- | --- | --- | --- |
| **Hexzone (v0.1.0)** | Octaedro (triângulos) | Base 16 (string hex) | Sim | Limpo (polos são vértices, arestas alinham com meridianos) | Área igual (esfera unitária fechada, ~±0,67% em WGS84) | Baixa |
| **HTM** | Octaedro (triângulos) | Base 4 (ou ID inteiro) | Sim | Limpo | Desigual (~2× de variação) | Baixa–média |
| **QTM** | Octaedro (triângulos) | Base 4 | Sim | Limpo | Desigual (~2× de variação, conforme a variante) | Baixa–média |
| **S2 (Google)** | Cubo (quadrados) | Token base 16 (64 bits) | Sim | Limpo | Muito boa (distorção quadrática) | Alta (biblioteca de referência grande) |
| **H3 (Uber)** | Icosaedro (hexágonos) | ID hex de 64 bits | Apenas aproximada | Limpo (12 pentágonos) | Muito boa | Alta |
| **Geohash** | Grade plana lat/lon | Base 32 | Sim (exceto nas emendas) | Distorce perto dos polos, quebra em ±180° | Ruim (encolhe com $\cos(\text{lat})$) | Muito baixa |
| **Plus Codes (OLC)** | Grade plana lat/lon | Base 20 (com separador `+`) | Sim | Distorce perto dos polos, quebra em ±180° | Ruim (encolhe com $\cos(\text{lat})$) | Muito baixa |
| **what3words** | Grade plana lat/lon (fixa ~3m × 3m) | 3 palavras do dicionário (por idioma) | Não (embaralhado de propósito) | Quadrados de tamanho fixo (grade proprietária) | Boa (nominal ~3m × 3m) | Proprietária / fechada |

### Referência mais próxima: S2

O S2 é o sistema com o qual o Hexzone tem mais chance de ser comparado na prática: ele também usa projeção poliédrica, contenção hierárquica exata e tokens hexadecimais compactos. O custo do S2 está no peso e na complexidade de implementação.

### Contraste: what3words

Vale mencionar o what3words porque pessoas que avaliam códigos de localização para o dia a dia costumam compará-lo ao Plus Codes, embora ele esteja no extremo oposto de quase todos os eixos de projeto:

- **Sem hierarquia nem precisão progressiva:** quadrados vizinhos têm palavras sem relação (embaralhadas deliberadamente), e cada quadrado tem tamanho fixo de ~3m × 3m (~9 m²), mais próximo de um **código Hexzone de 12 caracteres** (~3,6 m²) do que de 11 caracteres (~58 m²).
- **Fechado e dependente de idioma:** o algoritmo é proprietário em vez de uma especificação matemática aberta, e cada idioma usa uma lista própria de palavras. Ele também troca compactação matemática por ambiguidades de plural, homofonia e grafia.
- **Reconhecimento justo:** três palavras comuns são mais fáceis de falar em voz alta ou lembrar por alguns segundos do que uma string hexadecimal de 11–12 caracteres. O Hexzone compete em hierarquia, abertura, universalidade e simplicidade, e não em memorização falada.

### Outras compensações a considerar

- **Tamanho do passo hexadecimal:** Como a base 16 divide a área da zona por **16** (e a aresta por **4**) a cada caractere, os saltos de resolução são relativamente grandes em comparação com base 4 (4× em área) ou base 2 (2× em área), por exemplo indo diretamente de ~928 m² para ~58 m².
- **Triângulos invertidos:** Em uma grade triangular octaédrica, subtriângulos alternados ficam invertidos. O Hexzone lida com isso usando uma regra de espelho vertical em forma fechada por nível, em vez de uma tabela de consulta ou máquina de estados de orientação.

## 3. Onde o Hexzone se Encaixa

Se o objetivo fosse apenas adotar um índice geográfico já consolidado em produção, S2, H3 ou Plus Codes já atenderiam a essa necessidade. O nicho do Hexzone é a interseção específica de:

1. **Especificação simples e autocontida**: fácil de implementar nativamente em qualquer linguagem a partir de vetores de teste canônicos, sem portar uma biblioteca geométrica extensa como S2 ou H3.
2. **Consistência global e aninhamento exato**: sem distorção polar nem emenda no antimeridiano (ao contrário de Geohash/Plus Codes) e com contenção pai–filho exata por prefixo (ao contrário do H3).
3. **Alinhamento esférico natural**: um octaedro alinha seus vértices com os polos e cruzamentos do equador/meridianos, fazendo o octante codificar naturalmente hemisfério e quadrante na Terra ou em qualquer outro globo.
4. **Códigos hexadecimais compactos e progressivos**: mais curtos que strings base 4 de HTM/QTM, com precisão crescente à medida que dígitos hexadecimais são adicionados.

## 4. Granularidade Estimada por Quantidade de Caracteres

Premissas:
- O caractere 1 é o octante (`precision 1`), portanto `precision` é igual à quantidade canônica de caracteres.
- Raio médio da Terra $R = 6{,}371.0088\text{ km}$, área superficial $4\pi R^2 \approx 510{,}065{,}881\text{ km}^2$ e área do octante $A_1 \approx 63{,}758{,}235\text{ km}^2$. *(Valores para a Terra. Em qualquer outro globo de raio $R$, a área escala com $R^2$ e o comprimento da aresta com $R$.)*
- Zonas de área aproximadamente igual em cada nível de precisão ($A_p = A_1 / 16^{p-1}$).
- O comprimento da aresta na precisão 1 é um quarto da circunferência $\frac{\pi}{2} R \approx 10{,}008\text{ km}$. Para níveis de precisão mais altos, o comprimento da aresta é aproximado por um triângulo equilátero plano de mesma área: $s \approx \sqrt{4A / \sqrt{3}} \approx 1.52\sqrt{A}$.

| Precisão (Caract.) | Área Aprox. | Aresta Aprox. | Escala Típica |
| ---: | ---: | ---: | --- |
| 1 | 63.758.235 km² | ~10.008 km | Quadrante de hemisfério |
| 2 | 3.984.890 km² | ~3.034 km | Subcontinente / país grande |
| 3 | 249.056 km² | ~758 km | País / estado grande |
| 4 | 15.566 km² | ~190 km | Região / estado pequeno |
| 5 | 972,9 km² | ~47,4 km | **Cidade grande / região metropolitana** |
| 6 | 60,8 km² | ~11,9 km | **Cidade média / grande distrito** |
| 7 | 3,80 km² | ~2,96 km | **Bairro / distrito** |
| 8 | 0,24 km² (23,8 ha) | ~741 m | **Bairro pequeno / várias quadras** |
| 9 | 14.845 m² (1,48 ha) | ~185 m | Quarteirão / grande complexo |
| 10 | 928 m² | ~46,3 m | **Edifício grande** (escritório, apartamento, galpão) |
| 11 | 58,0 m² | ~11,6 m | **Casa / prédio pequeno** |
| 12 | 3,62 m² | ~2,89 m | Cômodo / porta de entrada / vaga de carro |
| 13 | 0,23 m² | ~0,72 m | Trecho submétrico |
| 14 | 141,6 cm² | ~18,1 cm | Livro didático / piso *(precisão estendida)* |
| 15 | 8,85 cm² | ~4,52 cm | Xícara / porta-copos *(precisão estendida)* |
| 16 | 0,55 cm² | ~1,13 cm | Ponta do dedo / selo *(precisão estendida, limite `uint64`)* |

### Regras práticas

- **Cidade:** 5–6 caracteres
- **Bairro:** 7–8 caracteres
- **Edifício:** 9–10 caracteres
- **Casa:** 10–11 caracteres (11 caracteres caem com segurança dentro da área de uma casa, e 10 caracteres cobrem uma casa grande com quintal ou um prédio comercial)

*(Se o Hexzone usasse subdivisão pelos pontos médios de grandes círculos em vez de uma projeção equivalente, as áreas e comprimentos de aresta individuais em uma dada precisão variariam em torno dessas médias (até cerca de 2× em área), com zonas equatoriais e de canto diferindo das centrais.)*
