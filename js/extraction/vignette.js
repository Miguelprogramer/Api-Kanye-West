// Extração de vinheta: perfil radial de luminância linear (mediana por anel),
// ajustado ao modelo do motor v(r) = 1 - s·r^p. Ideal: foto de campo plano
// (parede branca uniforme, céu sem nuvens, difusor na frente da lente).
import { downscale, lumaLinear, clamp, r4 } from './image-utils.js';

export function extractVignette(img) {
  const small = downscale(img, 320);
  const w = small.width, h = small.height;
  const L = lumaLinear(small);
  const aspect = w / h;
  const rn = Math.hypot(aspect, 1) / 2;
  const BINS = 24;
  const rings = Array.from({ length: BINS }, () => []);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = ((x + 0.5) / w - 0.5) * aspect, py = (y + 0.5) / h - 0.5;
    const r = Math.hypot(px, py) / rn;
    rings[Math.min(BINS - 1, Math.floor(r * BINS))].push(L[y * w + x]);
  }
  const prof = rings.map((a, i) => {
    if (!a.length) return null;
    a.sort((p, q) => p - q);
    return { r: (i + 0.5) / BINS, v: a[a.length >> 1], spread: (a[Math.floor(a.length * 0.9)] - a[Math.floor(a.length * 0.1)]) / (a[a.length >> 1] || 1) };
  }).filter(Boolean);
  const center = prof.filter((p) => p.r < 0.2);
  const c0 = center.reduce((a, p) => a + p.v, 0) / (center.length || 1) || 1;
  const pts = prof.map((p) => ({ r: p.r, v: p.v / c0, spread: p.spread }));

  let best = { err: Infinity, s: 0, p: 2 };
  for (let p = 1.25; p <= 5; p += 0.25) {
    let num = 0, den = 0;
    for (const q of pts) { const rp = Math.pow(q.r, p); num += rp * (1 - q.v); den += rp * rp; }
    const s = clamp(num / (den || 1), 0, 0.95);
    let err = 0;
    for (const q of pts) err += (1 - s * Math.pow(q.r, p) - q.v) ** 2;
    if (err < best.err) best = { err, s, p };
  }
  const stops = -Math.log2(1 - best.s);
  const rmse = Math.sqrt(best.err / pts.length);
  const spread = pts.reduce((a, q) => a + q.spread, 0) / pts.length;
  const warnings = [];
  if (spread > 0.35) warnings.push('A imagem não parece um campo plano: o conteúdo da cena influencia a vinheta medida.');
  if (rmse > 0.05) warnings.push('Ajuste do modelo ruim: a queda de luz não segue um perfil radial simples.');
  return {
    vignette: { stops: r4(stops), falloff: r4(best.p) },
    profile: pts.map((q) => [r4(q.r), r4(q.v)]),
    rmse: r4(rmse),
    warnings,
    confidence: clamp(0.85 - spread - rmse * 4, 0.1, 0.85),
  };
}
