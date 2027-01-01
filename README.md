# Testes com Blood

Testes da linguagem [Blood](https://github.com/anomalyco/blood), versão 0.0.30.

## helicoptero

Um helicóptero vermelho de duas hélices decola e faz uma curva, em 3D. Formas, luz, sombra, árvores e movimento são calculados em Blood, sem motor 3D e sem placa de vídeo. O ffmpeg só junta os quadros.

```sh
cd helicoptero
blood test    # confere formas, voo e luz
./video.sh    # gera helicoptero.mp4 (1280x720, 10 segundos)
```

- `formas.blood`: o helicóptero e as hélices
- `voo.blood`: trajetória, inclinação e câmera
- `luz.blood`: céu, sol, sombras, chão e árvores
- `main.blood`: monta cada quadro, usando todos os núcleos

## zepelim

Vídeo de 65 segundos em que o Miguelito mostra como se constrói um zepelim: anéis, vigas, balões de gás, tecido, lemes, cabine, motores, hélio e voo. O 3D é todo calculado em Blood. A voz é do [Kokoro](https://github.com/thewh1teagle/kokoro-onnx), um modelo livre que roda sem internet; a música e os efeitos são sintetizados no próprio projeto.

```sh
cd zepelim
blood test           # confere formas, roteiro e quadros
./video.sh 640 360   # teste rápido
./video.sh           # gera zepelim.mp4 (1600x900), cerca de 1h20 em 4 núcleos
```

- `base.blood`: contas e formas simples
- `zepelim.blood`: o zepelim, peça por peça
- `boneco.blood`: o Miguelito e a turma
- `cenario.blood`: céu, árvores, rio, pátio e hangar
- `luz.blood`: sombras, materiais e reflexos
- `roteiro.blood`: o que acontece em cada instante e as câmeras
- `main.blood`: monta cada quadro, alisa as bordas e desfoca o fundo
- `som/`: narração, música, legendas e a fonte [Fredoka](https://github.com/google/fonts/tree/main/ofl/fredoka) (licença OFL)
