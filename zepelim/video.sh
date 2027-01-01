#!/bin/sh
# Gera zepelim.mp4 do começo ao fim. Precisa do Blood 0.0.30, do ffmpeg e do Python 3.
# Leva cerca de 1h20 em 4 núcleos. Para um teste rápido: ./video.sh 640 360
set -e
cd "$(dirname "$0")"
L=${1:-1600} A=${2:-900}
PY=som/venv/bin/python
if [ ! -x "$PY" ]; then
  python3 -m venv som/venv
  som/venv/bin/pip install -q kokoro-onnx==0.7.0 soundfile scipy pillow
fi
mkdir -p som/voz
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  [ -f "som/voz/$f" ] || curl -fL -o "som/voz/$f" "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f"
done
"$PY" som/fala.py pm_alex 0.96   # voz
"$PY" som/som.py                 # música, efeitos e movimento da boca
blood build -o filme.bin
N=$("$PY" -c "print(len(open('trilha.txt').read().split('\n')[1].split()))")
./filme.bin "$L" "$A" 0 "$N" | ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s "${L}x${A}" -r 24 -i - \
  -c:v libx264 -preset veryfast -crf 11 -pix_fmt yuv444p som/imagem.mp4
"$PY" som/letreiro.py | ffmpeg -v error -y -i som/imagem.mp4 -f rawvideo -pix_fmt rgba -s 1600x900 -r 24 -i - -i som/som.wav \
  -filter_complex "[0]format=gbrp,split[a][b];[b]curves=all='0/0 0.72/0 1/1',gblur=sigma=14[g];[a][g]blend=all_mode=screen:all_opacity=0.35[v];[1]scale=${L}:${A}[t];[v][t]overlay=format=auto,format=yuv420p[o];[2]loudnorm=I=-15:TP=-1.5:LRA=9,aresample=48000[s]" \
  -map "[o]" -map "[s]" -c:v libx264 -preset slow -crf 18 -c:a aac -b:a 192k -movflags +faststart zepelim.mp4
