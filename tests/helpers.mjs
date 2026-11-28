export function makeImage(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y);
    const i = (y * w + x) * 4;
    data[i] = r * 255 + 0.5; data[i + 1] = g * 255 + 0.5; data[i + 2] = b * 255 + 0.5; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}
// cena sintética variada: gradientes + manchas coloridas
export function scene(x, y, w, h) {
  const u = x / w, v = y / h;
  const r = 0.5 + 0.45 * Math.sin(u * 6.1 + v * 2.3);
  const g = 0.5 + 0.45 * Math.sin(u * 3.7 - v * 5.1 + 1.2);
  const b = 0.5 + 0.45 * Math.sin(-u * 4.3 + v * 3.9 + 2.1);
  const l = (u + v) / 2;
  return [r * 0.6 + l * 0.4, g * 0.6 + l * 0.4, b * 0.6 + l * 0.4].map((c) => Math.min(1, Math.max(0, c)));
}
