// Curvas tonais: interpolação cúbica monotônica (Fritsch–Carlson).
// Pontos de controle no domínio de exibição [0..1] (sRGB codificado),
// o mesmo domínio em que o módulo de extração mede as curvas.

export const IDENTITY = [[0, 0], [1, 1]];

export function sanitizePoints(points) {
  if (!Array.isArray(points) || points.length < 2) return IDENTITY.map((p) => p.slice());
  const pts = points
    .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map(([x, y]) => [clamp01(x), clamp01(y)])
    .sort((a, b) => a[0] - b[0]);
  // remove x duplicados (mantém o último)
  const out = [];
  for (const p of pts) {
    if (out.length && Math.abs(out[out.length - 1][0] - p[0]) < 1e-6) out[out.length - 1] = p;
    else out.push(p);
  }
  if (out.length < 2) return IDENTITY.map((p) => p.slice());
  return out;
}

/** Retorna função f(x) monotônica que passa pelos pontos. */
export function monotoneSpline(points) {
  const pts = sanitizePoints(points);
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const d = new Array(n - 1);
  const m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0] + (x - xs[0]) * (n > 1 ? 0 : 0);
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    let hi = n - 1;
    while (hi - i > 1) {
      const mid = (i + hi) >> 1;
      if (xs[mid] > x) hi = mid; else i = mid;
    }
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Amostra uma curva em `size` posições (Float32Array). */
export function sampleCurve(points, size = 256) {
  const f = monotoneSpline(points);
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) out[i] = clamp01(f(i / (size - 1)));
  return out;
}

/**
 * Gera LUT RGB com master aplicado após cada canal: y = master(canal(x)).
 * Retorna {r,g,b} Float32Array(size).
 */
export function bakeCurves(curves = {}, size = 256) {
  const master = monotoneSpline(curves.master || IDENTITY);
  const out = {};
  for (const ch of ['r', 'g', 'b']) {
    const f = monotoneSpline(curves[ch] || IDENTITY);
    const arr = new Float32Array(size);
    for (let i = 0; i < size; i++) arr[i] = clamp01(master(clamp01(f(i / (size - 1)))));
    out[ch] = arr;
  }
  return out;
}

/** Inverte uma LUT monotônica (para a calibração por ColorChecker). */
export function invertLut(lut) {
  const n = lut.length;
  const inv = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const y = i / (n - 1);
    while (j < n - 2 && lut[j + 1] < y) j++;
    const y0 = lut[j];
    const y1 = lut[j + 1];
    const t = y1 > y0 ? clamp01((y - y0) / (y1 - y0)) : 0;
    inv[i] = (j + t) / (n - 1);
  }
  return inv;
}

/** Reduz uma LUT densa a N pontos de controle uniformes. */
export function lutToPoints(lut, count = 9) {
  const n = lut.length;
  const pts = [];
  for (let k = 0; k < count; k++) {
    const x = k / (count - 1);
    const idx = x * (n - 1);
    const i0 = Math.floor(idx);
    const i1 = Math.min(n - 1, i0 + 1);
    const t = idx - i0;
    pts.push([round4(x), round4(lut[i0] * (1 - t) + lut[i1] * t)]);
  }
  return pts;
}

export function lookup(lut, x) {
  const n = lut.length;
  const idx = clamp01(x) * (n - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(n - 1, i0 + 1);
  const t = idx - i0;
  return lut[i0] * (1 - t) + lut[i1] * t;
}

export function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
export function round4(v) { return Math.round(v * 10000) / 10000; }
