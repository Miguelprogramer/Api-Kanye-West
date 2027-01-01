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
