#!/bin/sh
# Compila e gera helicoptero.mp4 (10 segundos). Precisa do Blood 0.0.30 e do ffmpeg.
set -e
L=${1:-1280} A=${2:-720}
blood build -o heli.bin
./heli.bin "$L" "$A" 0 300 | ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s "${L}x${A}" -r 30 -i - \
  -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -movflags +faststart helicoptero.mp4
