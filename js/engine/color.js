// Utilidades de cor compartilhadas por motor, CPU fallback e extração.

export const LUMA = [0.2126, 0.7152, 0.0722];
export const IDENTITY3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function srgbToLinear(v) {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(v) {
  if (v <= 0) return 0;
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

// LUTs rápidas 8 bits -> linear
export const SRGB8_TO_LIN = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = srgbToLinear(i / 255);
  return t;
})();

export function luma(r, g, b) { return LUMA[0] * r + LUMA[1] * g + LUMA[2] * b; }

export function mulMat3(m, r, g, b, out) {
  out[0] = m[0] * r + m[1] * g + m[2] * b;
  out[1] = m[3] * r + m[4] * g + m[5] * b;
  out[2] = m[6] * r + m[7] * g + m[8] * b;
  return out;
}

/** Inversa de matriz 3x3 (row-major). */
export function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return IDENTITY3.slice();
  const id = 1 / det;
  return [
    A * id, -(b * i - c * h) * id, (b * f - c * e) * id,
    B * id, (a * i - c * g) * id, -(a * f - c * d) * id,
    C * id, -(a * h - b * g) * id, (a * e - b * d) * id,
  ];
}

/** Pesos das faixas tonais (sombras/meios/altas) para luminância v em [0..1]. */
export function bandWeights(v) {
  const s = 1 - smoothstep(0.05, 0.45, v);
  const h = smoothstep(0.55, 0.95, v);
  const m = Math.max(0, 1 - s - h);
  return [s, m, h];
}

export function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
