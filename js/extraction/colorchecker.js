// Calibração por carta de cores (X-Rite/Calibrite ColorChecker Classic, 24 patches).
// A foto de referência deve estar recortada na carta (6 colunas x 4 linhas),
// com "dark skin" no canto superior esquerdo. Rotação de 180° é detectada.
import { srgbToLinear, linearToSrgb } from '../engine/color.js';
import { lutToPoints, invertLut } from '../engine/curves.js';
import { smoothMonotone } from './tone.js';
import { clamp, r4 } from './image-utils.js';

// Valores sRGB (D65) de referência amplamente publicados para o ColorChecker Classic.
export const COLORCHECKER_SRGB = [
  [115, 82, 68], [194, 150, 130], [98, 122, 157], [87, 108, 67], [133, 128, 177], [103, 189, 170],
  [214, 126, 44], [80, 91, 166], [193, 90, 99], [94, 60, 108], [157, 188, 64], [224, 163, 46],
  [56, 61, 150], [70, 148, 73], [175, 54, 60], [231, 199, 31], [187, 86, 149], [8, 133, 161],
  [243, 243, 242], [200, 200, 200], [160, 160, 160], [122, 122, 121], [85, 85, 85], [52, 52, 52],
];

/** Mede a mediana do centro de cada patch. */
export function samplePatches(img, cols = 6, rows = 4, inset = 0.3) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.floor((c + inset) / cols * img.width), x1 = Math.ceil((c + 1 - inset) / cols * img.width);
    const y0 = Math.floor((r + inset) / rows * img.height), y1 = Math.ceil((r + 1 - inset) / rows * img.height);
    const ch = [[], [], []];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4;
      ch[0].push(img.data[i]); ch[1].push(img.data[i + 1]); ch[2].push(img.data[i + 2]);
    }
    out.push(ch.map((a) => { a.sort((p, q) => p - q); return a[a.length >> 1] / 255; }));
  }
  return out;
}

function lum(p) { return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]; }

export function extractFromColorChecker(img) {
  let patches = samplePatches(img);
  const warnings = [];
  // detecção de 180°: o patch branco (18) deve ser mais claro que o preto (23)
  if (lum(patches[18]) < lum(patches[23])) { patches = patches.slice().reverse(); warnings.push('Carta detectada girada 180° — corrigido.'); }
  const ref = COLORCHECKER_SRGB.map((p) => p.map((v) => v / 255));

  // 1) curvas por canal a partir dos 6 neutros
  const luts = [0, 1, 2].map((c) => {
    const pts = [];
    for (let k = 18; k < 24; k++) pts.push([ref[k][c], patches[k][c]]);
    pts.sort((a, b) => a[0] - b[0]);
    const lut = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      let j = 0;
      while (j < pts.length - 2 && x > pts[j + 1][0]) j++;
      const [x0, y0] = pts[j], [x1, y1] = pts[j + 1];
      lut[i] = clamp(y0 + (y1 - y0) * (x - x0) / (x1 - x0), 0, 1);
    }
    return smoothMonotone(lut, null);
  });

  // 2) matriz 3x3 (linear) pelos 24 patches: M * lin(ref) ≈ lin(LUT⁻¹(medido))
  const inv = luts.map(invertLut);
  const A = ref.map((p) => p.map(srgbToLinear));
  const T = patches.map((p) => p.map((v, c) => srgbToLinear(lookupLut(inv[c], v))));
  const M = [];
  for (let c = 0; c < 3; c++) {
    const row = leastSquares3(A, T.map((t) => t[c]));
    const sum = row[0] + row[1] + row[2];
    M.push(...row.map((v) => v / (sum || 1)));
  }

  // 3) erro residual -> confiança
  let err = 0;
  for (let k = 0; k < 24; k++) {
    const a = A[k];
    for (let c = 0; c < 3; c++) {
      const lin = M[c * 3] * a[0] + M[c * 3 + 1] * a[1] + M[c * 3 + 2] * a[2];
      const pred = lookupLut(luts[c], linearToSrgb(Math.max(0, lin)));
      err += Math.abs(pred - patches[k][c]);
    }
  }
  err = err / 72 * 255;
  if (err > 12) warnings.push(`Erro residual alto (${err.toFixed(1)}/255): verifique o recorte da carta e a iluminação.`);
  return {
    curves: { master: [[0, 0], [1, 1]], r: lutToPoints(luts[0], 11), g: lutToPoints(luts[1], 11), b: lutToPoints(luts[2], 11) },
    matrix: M.map(r4),
    saturation: { shadows: 1, midtones: 1, highlights: 1 },
    splitTone: { shadows: [0, 0, 0], highlights: [0, 0, 0] },
    luts, patches, meanError: r4(err), warnings,
    confidence: clamp(0.9 - err / 30, 0.2, 0.85),
  };
}

function lookupLut(lut, x) {
  const idx = clamp(x, 0, 1) * 255;
  const i0 = Math.floor(idx), i1 = Math.min(255, i0 + 1), t = idx - i0;
  return lut[i0] * (1 - t) + lut[i1] * t;
}

/** Mínimos quadrados para y ≈ a·x (x em R³). */
function leastSquares3(X, y) {
  const AtA = [0, 0, 0, 0, 0, 0, 0, 0, 0], Aty = [0, 0, 0];
  for (let k = 0; k < X.length; k++) {
    const x = X[k];
    for (let i = 0; i < 3; i++) {
      Aty[i] += x[i] * y[k];
      for (let j = 0; j < 3; j++) AtA[i * 3 + j] += x[i] * x[j];
    }
  }
  const [a, b, c, d, e, f, g, h, i] = AtA;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return [1, 0, 0];
  const inv = [
    (e * i - f * h), -(b * i - c * h), (b * f - c * e),
    -(d * i - f * g), (a * i - c * g), -(a * f - c * d),
    (d * h - e * g), -(a * h - b * g), (a * e - b * d),
  ].map((v) => v / det);
  return [0, 1, 2].map((r) => inv[r * 3] * Aty[0] + inv[r * 3 + 1] * Aty[1] + inv[r * 3 + 2] * Aty[2]);
}
