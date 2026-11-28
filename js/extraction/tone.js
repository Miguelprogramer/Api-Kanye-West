// Extração de curvas de cor, saturação por faixa e split-toning.
import { lutToPoints } from '../engine/curves.js';
import { LUMA } from '../engine/color.js';
import { clamp, r4, percentile, lumaDisplay } from './image-utils.js';

function histogram(img, c) {
  const h = new Float64Array(256);
  const n = img.width * img.height;
  for (let i = 0; i < n; i++) h[img.data[i * 4 + c]]++;
  return h;
}

function cdf(h) {
  const out = new Float64Array(256);
  let acc = 0;
  const total = h.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < 256; i++) { acc += h[i]; out[i] = acc / total; }
  return out;
}

/** Casamento de histograma por canal: LUT que leva src -> ref. */
export function matchChannel(src, ref, c) {
  const cs = cdf(histogram(src, c));
  const cr = cdf(histogram(ref, c));
  const lut = new Float32Array(256);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    const target = (cs[i] + (i ? cs[i - 1] : 0)) / 2;
    while (j < 255 && cr[j] < target) j++;
    const lo = j ? cr[j - 1] : 0;
    const t = cr[j] > lo ? clamp((target - lo) / (cr[j] - lo), 0, 1) : 0.5;
    lut[i] = clamp((j - 1 + t + 0.5) / 255, 0, 1);
  }
  return smoothMonotone(lut, cs);
}

/** Suaviza e força monotonicidade; regiões sem dados viram interpolação linear. */
export function smoothMonotone(lut, coverageCdf) {
  const n = lut.length;
  const valid = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = coverageCdf ? coverageCdf[i] - (i ? coverageCdf[i - 1] : 0) : 1;
    valid[i] = p > 1e-5 ? 1 : 0;
  }
  // interpola onde não há amostras
  const out = Float32Array.from(lut);
  let last = -1;
  for (let i = 0; i < n; i++) {
    if (!valid[i]) continue;
    if (last >= 0 && i - last > 1) for (let k = last + 1; k < i; k++) out[k] = out[last] + (out[i] - out[last]) * (k - last) / (i - last);
    last = i;
  }
  // extrapolação linear nas pontas sem dados
  let first = -1;
  for (let i = 0; i < n; i++) if (valid[i]) { first = i; break; }
  if (first < 0) return Float32Array.from({ length: n }, (_, i) => i / (n - 1));
  const k = Math.min(16, Math.max(1, last - first));
  const sLo = (out[first + k] - out[first]) / k;
  for (let i = 0; i < first; i++) out[i] = clamp(out[first] + (i - first) * sLo, 0, 1);
  const sHi = (out[last] - out[last - k]) / k;
  for (let i = last + 1; i < n; i++) out[i] = clamp(out[last] + (i - last) * sHi, 0, 1);
  // média móvel
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let a = 0, c = 0;
    for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < n) { a += out[j]; c++; } }
    sm[i] = a / c;
  }
  for (let i = 1; i < n; i++) if (sm[i] < sm[i - 1]) sm[i] = sm[i - 1];
  return sm;
}

function applyLuts(img, luts) {
  const n = img.width * img.height;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = luts[c][img.data[i * 4 + c]];
  return out;
}

function toFloat(img) {
  const n = img.width * img.height;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = img.data[i * 4 + c] / 255;
  return out;
}

/** Estatísticas por faixa tonal: croma média e desvio de cor médio. */
export function bandStats(rgb) {
  const n = rgb.length / 3;
  const acc = [0, 1, 2].map(() => ({ w: 0, chroma: 0, cast: [0, 0, 0] }));
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const l = LUMA[0] * r + LUMA[1] * g + LUMA[2] * b;
    const s = 1 - ss(0.05, 0.45, l), h = ss(0.55, 0.95, l), m = Math.max(0, 1 - s - h);
    const ch = Math.hypot(r - l, g - l, b - l);
    [s, m, h].forEach((w, k) => {
      const a = acc[k];
      a.w += w; a.chroma += w * ch;
      a.cast[0] += w * (r - l); a.cast[1] += w * (g - l); a.cast[2] += w * (b - l);
    });
  }
  return acc.map((a) => ({
    weight: a.w / n,
    chroma: a.w ? a.chroma / a.w : 0,
    cast: a.cast.map((v) => (a.w ? v / a.w : 0)),
  }));
}

function ss(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

/**
 * Modo PAR: imagem neutra (digital, sem filtro) + mesma cena com o visual-alvo.
 * Não exige alinhamento exato (usa histogramas), mas o enquadramento deve ser parecido.
 */
export function extractToneFromPair(neutral, reference, points = 11) {
  const luts = [0, 1, 2].map((c) => matchChannel(neutral, reference, c));
  const mapped = applyLuts(neutral, luts);
  const ref = toFloat(reference);
  const sm = bandStats(mapped), sr = bandStats(ref);
  const sat = [0, 1, 2].map((k) => (sm[k].chroma > 0.005 && sr[k].weight > 0.02 ? clamp(sr[k].chroma / sm[k].chroma, 0.5, 1.8) : 1));
  const split = [0, 2].map((k) => sr[k].cast.map((v, c) => clamp(v - sm[k].cast[c], -0.05, 0.05)));
  return {
    curves: {
      master: [[0, 0], [1, 1]],
      r: lutToPoints(luts[0], points), g: lutToPoints(luts[1], points), b: lutToPoints(luts[2], points),
    },
    saturation: { shadows: r4(sat[0]), midtones: r4(sat[1]), highlights: r4(sat[2]) },
    splitTone: { shadows: split[0].map(r4), highlights: split[1].map(r4) },
    luts,
    confidence: 0.6,
  };
}

// estatísticas "típicas" de uma foto digital neutra (prior para o modo imagem única)
const PRIOR = { std: 0.21, chroma: [0.07, 0.09, 0.06] };

/**
 * Modo IMAGEM ÚNICA: estimativa a partir de um exemplo publicado. Sem a cena
 * original, só dá para inferir ponto preto/branco, contraste global, dominantes
 * de cor por faixa e saturação relativa a um prior. Baixa confiança.
 */
export function extractToneFromSingle(reference) {
  const L = lumaDisplay(reference);
  const bp = percentile(L, 0.005), wp = percentile(L, 0.995);
  let mean = 0; for (const v of L) mean += v; mean /= L.length;
  let v2 = 0; for (const v of L) v2 += (v - mean) ** 2;
  const std = Math.sqrt(v2 / L.length);
  const s = clamp((std / PRIOR.std - 1) * 0.5, -0.35, 0.35);
  const lo = clamp(bp, 0, 0.2), hi = clamp(wp, 0.8, 1);
  const pt = (x) => {
    const sc = x + s * (x - 0.5) * (1 - Math.abs(2 * x - 1)) * 1.2; // S suave
    return r4(lo + (hi - lo) * clamp(sc, 0, 1));
  };
  const stats = bandStats(toFloat(reference));
  const sat = stats.map((b, k) => (b.weight > 0.02 ? clamp(b.chroma / PRIOR.chroma[k], 0.6, 1.6) : 1));
  const lut = new Float32Array(256);
  const master = [0, 0.25, 0.5, 0.75, 1].map((x) => [x, pt(x)]);
  for (let i = 0; i < 256; i++) lut[i] = pt(i / 255);
  return {
    curves: { master },
    saturation: { shadows: r4(sat[0]), midtones: r4(sat[1]), highlights: r4(sat[2]) },
    splitTone: { shadows: stats[0].cast.map((v) => r4(clamp(v * 0.7, -0.05, 0.05))), highlights: stats[2].cast.map((v) => r4(clamp(v * 0.7, -0.05, 0.05))) },
    luts: [lut, lut, lut],
    confidence: 0.15,
  };
}
