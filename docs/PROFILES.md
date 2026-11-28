# Formato dos perfis e como gerar novos

Todos os perfis são JSON em `profiles/`. O motor lê apenas esses arquivos — não há
valores de cor "escondidos" no código.

```
profiles/
├── index.json        # aponta para bodies.json, lenses.json e a lista de filmes
├── bodies.json       # corpos de câmera (digital, película, cinema)
├── lenses.json       # lentes
└── films/*.json      # um arquivo por filme
```

## Bloco `color` (corpos digitais e filmes)

Aplicado nesta ordem pelo motor (`js/engine/shaders.js`, `FRAG_FINAL`):

| Campo | Domínio | Efeito |
|---|---|---|
| `wbGain` `[r,g,b]` | linear | ganho por canal (ex.: filme tungstênio sob luz do dia) |
| `matrix` (9 números, por linha) | linear | crosstalk/separação de cor; linhas devem somar ≈ 1 para preservar neutros |
| `monochrome`, `bwMix` | linear | conversão P&B com sensibilidade espectral do filme |
| `curves.r/g/b/master` | exibição (sRGB) | pontos `[x,y]` 0..1, spline monotônica; `master` é aplicado depois de cada canal |
| `saturation.shadows/midtones/highlights` | exibição | multiplicador de croma por faixa de luminosidade |
| `splitTone.shadows/highlights` `[r,g,b]` | exibição | deslocamento aditivo de cor por faixa (≈ ±0,02) |

Faixas: sombras = `1 - smoothstep(0.05, 0.45, L)`, altas = `smoothstep(0.55, 0.95, L)`, meios = o resto.

## Filme (`kind: "film"`)

```json
{
  "kind": "film", "id": "kodak-portra-400", "brand": "Kodak", "name": "Portra 400",
  "format": "photo",                 // "photo" (película) ou "cinema"
  "type": "color-negative",          // color-negative | slide | bw | cinema-negative
  "iso": 400,
  "color": { ... },
  "grain": { "factor": 0.75, "roughness": 0.45, "chroma": 0.25 },
  "halation": { "strength": 0.06, "radiusMm": 0.25, "threshold": 0.82, "tint": [1, 0.32, 0.12] },
  "calibration": { "method": "manual-estimate", "confidence": 0.3, "samples": [], "notes": "..." }
}
```

**Grão ligado ao ISO.** Sem valores explícitos, o motor usa
`rms = 0.010·√(ISO/100)·factor` e `sizeMm = 0.008·(ISO/100)^0.33`. Push/pull multiplica o ISO
efetivo por 2^stops. O tamanho em mm é convertido para pixels pelo tamanho físico do quadro
(35mm, 6×6, Super 16…), então o mesmo filme tem grão relativamente mais fino em médio formato.
Perfis extraídos trazem `rms` e `sizeMm` medidos, que substituem a fórmula.

**Halation**: altas luzes acima de `threshold` são borradas (raio em mm de filme), tingidas por `tint` e somadas em luz linear.

## Lente (`kind: "lens"`)

```json
{
  "kind": "lens", "id": "helios-44-2", "brand": "KMZ", "name": "Helios 44-2 58mm f/2",
  "focal": 58,                        // ou "focalRange": [24, 70] para zooms
  "maxAperture": 2.0,
  "lensFormat": ["135"],              // 135 | 120 | cine | fixed
  "distortion": { "k1": -0.006, "k2": 0, "atTele": 0.01 },  // k1<0 barril, >0 almofada; atTele p/ zooms
  "vignette": { "stops": 1.6, "falloff": 1.8 },              // queda no canto, aberta, em EV
  "chromaticAberration": { "lateral": 0.0018 },              // escala radial R(+)/B(−)
  "bokeh": { "softness": 0.85, "swirl": 0.85, "highlight": 0.9 },
  "rendering": { "veil": 0.02, "glow": 0.12 },               // véu (flare) e glow (aberração esférica)
  "anamorphic": { "squeeze": 2.0, "streak": 0.45, "streakTint": [0.35,0.55,1], "aspect": 2.39 }
}
```

Vinheta, glow e véu diminuem conforme você fecha o diafragma. O desfoque é proporcional a
`focal² / (N · largura do quadro)`.

## Corpo (`kind: "body"`)

`cameraType` (`digital` | `film` | `cinema`), `sensorType` (`digital` | `film`, para cinema),
`sensor.widthMm/heightMm`, `aspect`, `lensFormat`, `fixedLens` opcional, e para digitais
`isoRange`, `baseIso`, `noise {amount, chroma}` e um bloco `color` (ciência de cor do fabricante).
Corpos de película não têm `color`: definem só formato e proporção.

---

# Gerar um perfil a partir de imagens (engenharia reversa)

O módulo `js/extraction/` é JavaScript puro e roda **no app** (botão 🎯) e **na linha de comando**.

## Escolha o método

| Método | O que você precisa | O que é medido | Confiança |
|---|---|---|---|
| **Carta** (`chart`) | ColorChecker 24 fotografado com o filme, escaneado e **recortado** na carta (dark skin no canto superior esquerdo) | curvas R/G/B (6 neutros) + matriz 3×3 (24 patches) | alta |
| **Par** (`pair`) | a mesma cena em digital neutro e no filme (enquadramento parecido; alinhamento exato não é preciso) | curvas R/G/B por casamento de histograma, saturação e split por faixa | média |
| **Imagem única** (`single`) | um exemplo publicado | ponto preto/branco, contraste global, dominantes e saturação vs. um padrão típico | baixa |

Em todos os métodos o **grão** é medido em blocos planos da imagem (ou de uma `--grain`
separada): RMS do passa-alta e correlação entre pixels vizinhos, calibrados contra o próprio
gerador de grão do motor. Use um scan em **resolução total**, sem redução nem compressão forte,
e informe a largura do quadro escaneado (`--width 36` para 35mm).

Para **lentes**: uma foto de campo plano (parede branca uniforme/céu limpo, na abertura máxima)
mede a vinheta; uma foto com bordas até os cantos mede a aberração cromática lateral
(experimental). Distorção, bokeh e glow continuam manuais.

## No app

🎯 → *Filme* ou *Lente* → escolha as imagens e os metadados → **Extrair perfil**. O resultado
mostra curvas, valores, avisos e a confiança. *Salvar no app* guarda no aparelho (localStorage) e
o perfil aparece nas listas com o selo "meu perfil"; *Baixar JSON* exporta o arquivo.

## Na linha de comando

```bash
npm install            # dependências opcionais para decodificar PNG/JPEG
node tools/extract-profile.mjs film --mode chart --reference carta_portra.png \
     --name "Portra 400" --brand Kodak --iso 400 --width 36 \
     --out profiles/films/user-kodak-portra-400.json --register
node tools/extract-profile.mjs lens --flat parede.jpg --detail predio.jpg \
     --name "Helios 44-2" --focal 58 --aperture 2 --register --out /tmp/helios.json
npm run validate       # confere todos os perfis
```

`--register` adiciona o filme ao `profiles/index.json` (ou a lente ao `lenses.json`). Sem `--out`,
o JSON vai para a saída padrão.

## Ajuste fino manual depois da extração

- **Halation** não é medida: ajuste `halation.strength/radiusMm` comparando luzes pontuais.
- Ajuste `calibration.confidence` e `calibration.notes` com a origem das amostras.
- Compare lado a lado no app (segure o dedo na foto para ver o original).
