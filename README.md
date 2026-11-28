# FilmSim: simulador de câmeras, lentes e filmes (PWA mobile-first)

Aplicativo web feito para celular. Ele roda no navegador, funciona offline depois do primeiro
acesso e pode ser instalado na tela inicial. Você tira uma foto (pela câmera ao vivo ou pelo app
de câmera nativo) ou escolhe uma da galeria. Depois escolhe **tipo de câmera → corpo → lente →
filme**. A pré-visualização é processada em tempo real com **WebGL**, no próprio aparelho.

> **Aviso de fidelidade:** a simulação é calibrada a partir de amostras e pode não ser idêntica
> ao equipamento ou filme original. Cada perfil exibe o método de calibração e um índice de
> confiança. Os perfis iniciais são *estimativas manuais*.

## Recursos

- **Seleção:** cinema (digital: ALEXA 35, Mini LF, V-RAPTOR, VENICE 2…; película: ARRICAM LT,
  Panaflex, ARRIFLEX 416, IMAX…), película (Leica M6, Nikon F3, Canon AE-1, Hasselblad 500C/M,
  Mamiya RZ67…) e digital profissional (Sony α7 IV/R V/S III/C II, **α6400**, FX3, FX30; Canon
  R5/R6 II/5D IV; Nikon Z8/Z6 III/D850). São 34 corpos, 27 lentes e 20 filmes.
- **Motor de simulação** (`js/engine/`), com transformações reais na imagem:
  - campo de visão pela focal equivalente (fator de corte do sensor/filme) e proporção do formato;
  - distorção radial (barril/almofada/olho de peixe) e aberração cromática lateral;
  - desfoque de lente com bokeh ponderado nas altas luzes, oval (anamórfica) e giratório
    (olho de gato). O foco é definido com um toque;
  - vinheta e glow que dependem da abertura, véu de flare e streak horizontal anamórfico;
  - ciência de cor do corpo e do filme: WB, matriz de crosstalk, curvas R/G/B, saturação e split
    tone por faixa de luminosidade, P&B com mistura espectral, push/pull;
  - granulação procedural ligada ao ISO e ao tamanho físico do quadro, modulada pela
    luminância, com componente cromática;
  - halation (altas luzes borradas e tingidas de vermelho), forte no CineStill 800T;
  - ruído de sensor dependente do ISO nos corpos digitais.
- **Módulo de extração** (`js/extraction/`): gera perfis JSON a partir de imagens de referência
  (carta ColorChecker, par neutra/filme ou imagem única) e mede curvas, matriz, saturação, grão,
  vinheta e aberração cromática. Funciona no app (🎯) e na CLI.
- **Imagens dos equipamentos:** cada corpo e lente tem imagem no cartão e em destaque. Se houver
  foto real em `assets/equipment/` ela é usada, com autor e licença exibidos. Se não houver, o app
  mostra uma ilustração esquemática gerada a partir do perfil (tipo de corpo, focal, abertura,
  cine/anamórfica).
- **Offline:** o service worker guarda o app e todos os perfis em cache.
- **Exportação** em até 4096 px pelo menu de compartilhamento do celular, ou como download.
- Fallback em CPU (Canvas 2D) se o aparelho não tiver WebGL.

## Instalação e execução local

Requisitos: Node 18+ (só para o servidor de desenvolvimento, os testes e a CLI). O app em si é
estático, sem etapa de build.

```bash
npm install        # opcional: só a CLI de extração precisa (pngjs, jpeg-js)
npm start          # http://localhost:8080
npm test           # testes do motor e da extração (node:test)
npm run validate   # valida os perfis JSON
```

**Para testar no celular:** a câmera ao vivo (`getUserMedia`) e o service worker exigem **HTTPS**
(ou `localhost`). Opções:

- publique a pasta em qualquer hospedagem estática com HTTPS (GitHub Pages, Netlify, Cloudflare
  Pages);
- ou use um túnel HTTPS para o `npm start` (ex.: `cloudflared tunnel --url http://localhost:8080`).

Pela rede local sem HTTPS, galeria e "App de câmera" (input com `capture`) continuam funcionando.

Ao publicar uma nova versão, altere `VERSION` em `sw.js` para os aparelhos baixarem os arquivos
novos.

## Como usar

1. **Câmera ao vivo** (pré-visualização simulada em tempo real), **App de câmera** ou **Galeria**.
2. Abas **Tipo → Corpo → Lente → Filme → Ajustes**. Cada escolha atualiza a imagem na hora.
3. **Toque** na foto para definir o foco. **Segure** para ver o original.
4. Em *Ajustes*: abertura, focal (zooms), exposição, ISO (digital), push/pull (filme),
   intensidade, desfoque, proporção (cinema), campo de visão e grão.
5. **Salvar** renderiza em resolução total e abre o compartilhamento (ou baixa o arquivo).

## Estrutura

```
index.html, manifest.webmanifest, sw.js, css/app.css, icons/
js/
├── app.js                 # inicialização e orquestração
├── store.js, selection.js # estado e regras de consistência
├── components/            # componentes de seleção e interface
│   ├── type-selector.js, body-selector.js, lens-selector.js, film-selector.js, adjustments.js
│   ├── equipment-art.js   # ilustrações vetoriais geradas a partir dos perfis
│   ├── preview.js         # pré-visualização, gestos, exportação
│   ├── capture.js         # galeria, câmera nativa, câmera ao vivo
│   └── calibration-view.js# interface do módulo de extração
├── engine/                # motor de simulação
│   ├── params.js          # seleção -> parâmetros físicos (focal equiv., mm->px, ISO->grão…)
│   ├── shaders.js, webgl-engine.js   # pipeline WebGL multi-passada
│   ├── cpu-pipeline.js, engine.js    # fallback CPU (mesma matemática) e fachada
│   └── curves.js, color.js
├── profiles/              # módulo de perfis: catálogo, validação, perfis do usuário
└── extraction/            # módulo de extração (puro, roda no navegador e no Node)
profiles/                  # perfis JSON (corpos, lentes, filmes)
tools/                     # serve.mjs, extract-profile.mjs, validate-profiles.mjs, fetch-equipment-photos.mjs
assets/equipment/          # fotos reais (opcionais) + credits.json
tests/                     # testes com imagens sintéticas de "verdade conhecida"
docs/PROFILES.md           # formato dos perfis e guia de extração
```

## Adicionar novos perfis

- **À mão:** crie `profiles/films/<id>.json` (ou acrescente em `bodies.json`/`lenses.json`) seguindo
  [docs/PROFILES.md](docs/PROFILES.md), inclua o filme em `profiles/index.json` e rode
  `npm run validate`.
- **A partir de imagens:** pelo app (🎯, salvo no aparelho) ou pela CLI:

  ```bash
  node tools/extract-profile.mjs film --mode chart --reference carta.png --name "Gold 200" \
       --brand Kodak --iso 200 --out profiles/films/user-kodak-gold-200.json --register
  ```

  Veja o guia completo em [docs/PROFILES.md](docs/PROFILES.md#gerar-um-perfil-a-partir-de-imagens-engenharia-reversa).

## Fotos reais dos equipamentos

As fotos ficam em `assets/equipment/<id>.jpg`. O registro fica em `assets/equipment/credits.json`,
e cada entrada exige `file`, `author`, `license` e `source`: o app só mostra fotos com crédito.

```bash
npm run photos -- --dry-run          # mostra a foto que escolheria para cada item (Wikimedia Commons)
npm run photos                       # baixa as fotos que faltam (só licenças CC0/PD/CC BY/CC BY-SA)
npm run photos -- --only leica-m6    # um item específico
```

A busca automática pode escolher a imagem errada. Revise as fotos e, quando necessário, fixe o
arquivo certo em `assets/equipment/sources.json` (`"leica-m6": "File:Nome do arquivo.jpg"`). Para
usar uma foto própria, coloque o arquivo na pasta e adicione a entrada em `credits.json`. Um
perfil também pode ter `"image": { "src", "author", "license" }`. Não use fotos de fabricantes
ou de lojas sem permissão.

## Limitações conhecidas

- O desfoque não usa mapa de profundidade: ele cresce radialmente a partir do ponto de foco.
- A simulação do campo de visão recorta a foto. Lentes longas reduzem a resolução final (recorte
  limitado a 4×). Desligue em *Ajustes* se preferir manter o quadro inteiro.
- Fotos de celular já vêm processadas (HDR, nitidez, compressão). Altas luzes estouradas não
  recuperam a latitude do filme.
- A extração roda na thread principal. Imagens muito grandes podem travar a tela por alguns
  segundos.
