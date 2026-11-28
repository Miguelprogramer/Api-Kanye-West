// Extração de granulação: RMS e tamanho (comprimento de correlação) medidos
// em regiões planas da imagem, calibrados contra o próprio gerador de grão do
// motor (assim o perfil reproduz o que foi medido).
import { grainField } from '../engine/cpu-pipeline.js';
import { lumaDisplay, channel, boxBlur1, clamp, r4 } from './image-utils.js';

const HP_RADIUS = 4;
const BLOCK = 32;

/** Mede rms e correlação lag-1 do passa-alta em blocos planos. */
export function measureNoise(L, w, h, extra = null) {
  const low = boxBlur1(L, w, h, HP_RADIUS);
  const hp = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) hp[i] = L[i] - low[i];
  const blocks = [];
  for (let by = HP_RADIUS; by + BLOCK <= h - HP_RADIUS; by += BLOCK) {
    for (let bx = HP_RADIUS; bx + BLOCK <= w - HP_RADIUS; bx += BLOCK) {
      let mean = 0, grad = 0, v = 0, c1 = 0, c1n = 0;
      for (let y = by; y < by + BLOCK; y++) for (let x = bx; x < bx + BLOCK; x++) {
        const i = y * w + x;
        mean += low[i];
        grad += Math.abs(low[i + 1] - low[i]) + Math.abs(low[i + w] - low[i]);
        v += hp[i] * hp[i];
        if (x + 1 < bx + BLOCK) { c1 += hp[i] * hp[i + 1]; c1n++; }
        if (y + 1 < by + BLOCK) { c1 += hp[i] * hp[i + w]; c1n++; }
      }
      const n = BLOCK * BLOCK;
      mean /= n;
      const variance = v / n;
      blocks.push({ bx, by, mean, grad: grad / n, std: Math.sqrt(variance), rho: variance > 0 ? (c1 / c1n) / variance : 0 });
    }
  }
  const mid = blocks.filter((b) => b.mean > 0.15 && b.mean < 0.85);
  const pool = (mid.length >= 4 ? mid : blocks).sort((a, b) => a.grad - b.grad);
  const sel = pool.slice(0, Math.max(1, Math.round(pool.length * 0.15)));
  const med = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };
  let extraStd = null;
  if (extra) {
    extraStd = extra.map((ch) => {
      const lowc = boxBlur1(ch, w, h, HP_RADIUS);
      return med(sel.map((b) => {
        let v = 0;
        for (let y = b.by; y < b.by + BLOCK; y++) for (let x = b.bx; x < b.bx + BLOCK; x++) {
          const i = y * w + x;
          const d = (ch[i] - lowc[i]) - hp[i];
          v += d * d;
        }
        return Math.sqrt(v / (BLOCK * BLOCK));
      }));
    });
  }
  return {
    std: med(sel.map((b) => b.std)),
    rho: med(sel.map((b) => b.rho)),
    meanLuma: med(sel.map((b) => b.mean)),
    flatness: med(sel.map((b) => b.grad)),
    blocksUsed: sel.length,
    extraStd,
  };
}

// Tabela de calibração: para cada tamanho de célula, rho e atenuação do passa-alta.
let TABLE = null;
export function calibrationTable() {
  if (TABLE) return TABLE;
  const cells = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
  const S = 160;
  TABLE = cells.map((cell) => {
    const G = { cellPx: cell, roughness: 0.5 };
    const L = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) L[y * S + x] = 0.5 + 0.03 * grainField(x, y, G, 3.7);
    const m = measureNoise(L, S, S);
    return { cell, rho: m.rho, atten: m.std / 0.03 };
  });
  return TABLE;
}

function invertTable(rho) {
  const t = calibrationTable();
  if (rho <= t[0].rho) return { cell: 1, atten: t[0].atten, belowResolution: true };
  for (let i = 0; i < t.length - 1; i++) {
    if (rho <= t[i + 1].rho) {
      const k = (rho - t[i].rho) / (t[i + 1].rho - t[i].rho || 1);
      return { cell: t[i].cell + (t[i + 1].cell - t[i].cell) * k, atten: t[i].atten + (t[i + 1].atten - t[i].atten) * k };
    }
  }
  const last = t[t.length - 1];
  return { cell: last.cell, atten: last.atten, aboveRange: true };
}

/**
 * img: ImageLike na resolução original do scan (não reduzir!).
 * formatWidthMm: lado maior do quadro (36 para 135, 56 para 6x6...).
 */
export function extractGrain(img, { formatWidthMm = 36, maxLong = 3000 } = {}) {
  const w = img.width, h = img.height;
  if (Math.max(w, h) > maxLong) {
    // recorte central para limitar custo sem reamostrar (reamostrar destruiria o grão)
    const s = maxLong / Math.max(w, h);
    const cw = Math.round(w * s), ch = Math.round(h * s);
    const x0 = (w - cw) >> 1, y0 = (h - ch) >> 1;
    const data = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) data.set(img.data.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
    return finish(extractGrainRaw({ width: cw, height: ch, data }), Math.max(w, h) / formatWidthMm);
  }
  return finish(extractGrainRaw(img), Math.max(w, h) / formatWidthMm);
}

function extractGrainRaw(img) {
  const L = lumaDisplay(img);
  const R = channel(img, 0), G = channel(img, 1), B = channel(img, 2);
  return measureNoise(L, img.width, img.height, [R, G, B]);
}

function finish(m, pxPerMm) {
  const warnings = [];
  const inv = invertTable(m.rho);
  const mask = 1 + (4 * m.meanLuma * (1 - m.meanLuma) - 1) * 0.65;
  const rms = m.std / (inv.atten || 1) / mask;
  const chromaRatio = m.extraStd ? (m.extraStd[0] + m.extraStd[1] + m.extraStd[2]) / 3 / (m.std || 1) : 0;
  if (inv.belowResolution) warnings.push('Grão menor que 1 pixel: a imagem provavelmente foi reduzida/comprimida. Use um scan em resolução total.');
  if (m.flatness > 0.01) warnings.push('Poucas áreas planas: a medição de grão pode incluir textura da cena. Prefira céu, parede ou cartão cinza.');
  if (m.blocksUsed < 4) warnings.push('Imagem pequena: poucos blocos para medir o grão.');
  let confidence = 0.75;
  if (inv.belowResolution) confidence -= 0.3;
  if (m.flatness > 0.01) confidence -= 0.25;
  return {
    grain: {
      rms: r4(rms),
      sizeMm: r4(inv.cell / pxPerMm),
      roughness: 0.5,
      chroma: r4(clamp(chromaRatio / 1.41, 0, 1)),
    },
    measured: { std: r4(m.std), rho: r4(m.rho), cellPx: r4(inv.cell), meanLuma: r4(m.meanLuma), blocks: m.blocksUsed },
    warnings,
    confidence: clamp(confidence, 0.1, 0.9),
  };
}
