// Extração de aberração cromática lateral (experimental): procura a escala
// radial dos canais R e B que melhor alinha suas bordas às do canal G.
// Use uma foto com muitas bordas de alto contraste até os cantos (ex.: grade, prédio).
import { downscale, channel, clamp, r4 } from './image-utils.js';

export function extractChromaticAberration(img) {
  const im = downscale(img, 2000);
  const w = im.width, h = im.height;
  const R = channel(im, 0), G = channel(im, 1), B = channel(im, 2);
  const aspect = w / h;
  const rn = Math.hypot(aspect, 1) / 2;
  // Semântica igual à do motor: canal_saida(q) = canal_fonte(q·(1+ca)) para R e (1-ca) para B.
  // Procuramos s tal que C(p·(1+s)) ≈ G(p); então s_R ≈ -ca e s_B ≈ +ca.
  // pontos de borda na metade externa do quadro
  const cand = [];
  for (let y = 2; y < h - 2; y += 1) for (let x = 2; x < w - 2; x += 1) {
    const px = ((x + 0.5) / w - 0.5) * aspect, py = (y + 0.5) / h - 0.5;
    const r = Math.hypot(px, py) / rn;
    if (r < 0.5) continue;
    const i = y * w + x;
    const gx = G[i + 1] - G[i - 1], gy = G[i + w] - G[i - w];
    const m = gx * gx + gy * gy;
    if (m > 0.01) cand.push({ x, y, m });
  }
  cand.sort((a, b) => b.m - a.m);
  const pts = cand.slice(0, 30000);
  if (pts.length < 500) return { lateral: 0, warnings: ['Bordas insuficientes perto dos cantos para medir aberração cromática.'], confidence: 0.05 };

  const sampleAt = (C, fx, fy) => {
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) return null;
    const tx = fx - x0, ty = fy - y0, i = y0 * w + x0;
    return (C[i] * (1 - tx) + C[i + 1] * tx) * (1 - ty) + (C[i + w] * (1 - tx) + C[i + w + 1] * tx) * ty;
  };
  const search = (C) => {
    let best = { s: 0, e: Infinity };
    const errs = [];
    for (let s = -0.004; s <= 0.0040001; s += 0.0002) {
      let e = 0, n = 0;
      for (const p of pts) {
        const cx = (p.x + 0.5) - w / 2, cy = (p.y + 0.5) - h / 2;
        const v = sampleAt(C, w / 2 + cx * (1 + s) - 0.5, h / 2 + cy * (1 + s) - 0.5);
        if (v === null) continue;
        e += Math.abs(v - G[p.y * w + p.x]); n++;
      }
      e /= n || 1;
      errs.push(e);
      if (e < best.e) best = { s, e };
    }
    const sorted = errs.slice().sort((a, b) => a - b);
    // centro do platô de mínimo (bordas duras geram mínimos achatados)
    const tol = best.e + (sorted[Math.floor(sorted.length / 2)] - best.e) * 0.05;
    let sw = 0, ss = 0;
    errs.forEach((e, k) => { if (e <= tol) { sw += 1; ss += -0.004 + k * 0.0002; } });
    return { s: sw ? ss / sw : best.s, e: best.e, sharpness: (sorted[Math.floor(sorted.length / 2)] - best.e) / (best.e || 1) };
  };
  const rRes = search(R), bRes = search(B);
  const lateral = (bRes.s - rRes.s) / 2;
  const warnings = [];
  const sharp = Math.min(rRes.sharpness, bRes.sharpness);
  if (sharp < 0.05) warnings.push('Mínimo pouco definido: resultado incerto.');
  return { lateral: r4(lateral), r: r4(rRes.s), b: r4(bRes.s), warnings, confidence: clamp(sharp * 2, 0.05, 0.7) };
}
