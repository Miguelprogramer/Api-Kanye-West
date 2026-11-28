// Implementação do pipeline em JavaScript puro (sem DOM).
// Usada como fallback quando não há WebGL, e nos testes automatizados.
// Mesma matemática dos shaders (exceto bokeh, que é omitido por custo).

import { bakeCurves } from './curves.js';
import { SRGB8_TO_LIN, linearToSrgb, srgbToLinear, LUMA, smoothstep } from './color.js';

/**
 * src: {width, height, data: Uint8ClampedArray RGBA}
 * Retorna {width, height, data} no tamanho P.out.
 */
export function processImage(src, P) {
  const W = P.out.w, H = P.out.h;
  const geom = geometry(src, P, W, H);
  const bloom = (P.bloom.halation.strength > 0 || P.bloom.glow > 0) ? bloomField(geom, W, H, P) : null;
  const out = new Uint8ClampedArray(W * H * 4);
  const bodyLut = bakeCurves(P.body.curves);
  const filmLut = bakeCurves(P.film.curves);
  const rn = Math.hypot(P.aspect, 1) / 2;
  const expo = Math.pow(2, P.exposure);
  const mb = P.body.matrix, mf = P.film.matrix;
  const tmp = [0, 0, 0];
  const seed = (P.seed % 97) * 7.31;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = srgbToLinear(geom[i]) * expo;
      let g = srgbToLinear(geom[i + 1]) * expo;
      let b = srgbToLinear(geom[i + 2]) * expo;
      // vinheta (uv com origem embaixo, como no shader — simétrico)
      const px = ((x + 0.5) / W - 0.5) * P.aspect;
      const py = (y + 0.5) / H - 0.5;
      const rr = Math.hypot(px, py) / rn;
      const vig = 1 - P.lens.vignetteStrength * Math.pow(rr, P.lens.vignetteFalloff);
      r *= vig; g *= vig; b *= vig;
      const veil = P.lens.veil;
      r = r * (1 - veil) + veil * 0.18; g = g * (1 - veil) + veil * 0.18; b = b * (1 - veil) + veil * 0.18;
      if (bloom) {
        const t = P.bloom.halation.tint, hs = P.bloom.halation.strength, gw = P.bloom.glow;
        r += bloom[i] * (t[0] * hs + gw);
        g += bloom[i + 1] * (t[1] * hs + gw);
        b += bloom[i + 2] * (t[2] * hs + gw);
      }
      const base = [linearToSrgb(r), linearToSrgb(g), linearToSrgb(b)];
      if (P.noise.amount > 0) {
        const fx = x + 0.5 + P.seed * 13, fy = H - y - 0.5 + P.seed * 13;
        const nl = tri(fx, fy);
        const nc = P.noise.chroma;
        const a = P.noise.amount;
        r += (nl + (tri(fx + 101, fy + 101) - nl) * nc) * a * Math.sqrt(Math.max(r, 0) + 0.003);
        g += (nl + (tri(fx + 203, fy + 203) - nl) * nc) * a * Math.sqrt(Math.max(g, 0) + 0.003);
        b += (nl + (tri(fx + 307, fy + 307) - nl) * nc) * a * Math.sqrt(Math.max(b, 0) + 0.003);
      }
      let v = [linearToSrgb(r), linearToSrgb(g), linearToSrgb(b)];
      if (P.body.active) {
        const wb = P.body.wb;
        mul3(mb, r * wb[0], g * wb[1], b * wb[2], tmp);
        v = [lutAt(bodyLut.r, linearToSrgb(Math.max(0, tmp[0]))), lutAt(bodyLut.g, linearToSrgb(Math.max(0, tmp[1]))), lutAt(bodyLut.b, linearToSrgb(Math.max(0, tmp[2])))];
        tone(v, P.body.sat, P.body.split);
      }
      if (P.film.active) {
        const wb = P.film.wb;
        mul3(mf, srgbToLinear(clamp01(v[0])) * wb[0], srgbToLinear(clamp01(v[1])) * wb[1], srgbToLinear(clamp01(v[2])) * wb[2], tmp);
        let l0 = Math.max(0, tmp[0]), l1 = Math.max(0, tmp[1]), l2 = Math.max(0, tmp[2]);
        if (P.film.mono) { const m = P.film.bwMix; l0 = l1 = l2 = l0 * m[0] + l1 * m[1] + l2 * m[2]; }
        v = [lutAt(filmLut.r, linearToSrgb(l0)), lutAt(filmLut.g, linearToSrgb(l1)), lutAt(filmLut.b, linearToSrgb(l2))];
        const k = Math.max(-1, Math.min(1, P.film.pushContrast - 1)) * 2;
        for (let c = 0; c < 3; c++) v[c] = v[c] + (smoothstep(0, 1, v[c]) - v[c]) * k;
        tone(v, P.film.sat, P.film.split);
      }
      for (let c = 0; c < 3; c++) v[c] = base[c] + (v[c] - base[c]) * P.intensity;
      if (P.grain.amount > 0) {
        const l = clamp01(LUMA[0] * v[0] + LUMA[1] * v[1] + LUMA[2] * v[2]);
        const mask = 1 + (4 * l * (1 - l) - 1) * 0.65;
        const gx = x, gy = H - 1 - y;
        const gl = grainField(gx, gy, P.grain, seed);
        let gr = gl, gg = gl, gb = gl;
        if (P.grain.chroma > 0) {
          const ch = P.grain.chroma;
          gr = gl + (grainField(gx, gy, P.grain, seed + 53.1) - gl) * ch;
          gg = gl + (grainField(gx, gy, P.grain, seed + 97.3) - gl) * ch;
          gb = gl + (grainField(gx, gy, P.grain, seed + 151.7) - gl) * ch;
        }
        const a = P.grain.amount * mask * P.intensity;
        v[0] += gr * a; v[1] += gg * a; v[2] += gb * a;
      }
      const o = (y * W + x) * 4;
      out[o] = clamp01(v[0]) * 255 + 0.5;
      out[o + 1] = clamp01(v[1]) * 255 + 0.5;
      out[o + 2] = clamp01(v[2]) * 255 + 0.5;
      out[o + 3] = 255;
    }
  }
  return { width: W, height: H, data: out };
}

function geometry(src, P, W, H) {
  const out = new Float32Array(W * H * 3);
  const [cx, cy, cw, ch] = P.crop;
  const rn = Math.hypot(P.aspect, 1) / 2;
  const { k1, k2, distScale, ca } = P.lens;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = ((x + 0.5) / W - 0.5) * P.aspect * distScale;
      const py = ((y + 0.5) / H - 0.5) * distScale;
      const r = Math.hypot(px, py) / rn;
      const r2 = r * r;
      const f = 1 - k1 * r2 - k2 * r2 * r2;
      const qx = px * f, qy = py * f;
      const i = (y * W + x) * 3;
      const s = [1 + ca, 1, 1 - ca];
      for (let c = 0; c < 3; c++) {
        const u = (qx * s[c]) / P.aspect + 0.5;
        const v = qy * s[c] + 0.5;
        out[i + c] = sample(src, (cx + u * cw) * src.width - 0.5, (cy + v * ch) * src.height - 0.5, c);
      }
    }
  }
  return out;
}

function sample(img, fx, fy, c) {
  const w = img.width, h = img.height;
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(fy)));
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0));
  const d = img.data;
  const a = d[(y0 * w + x0) * 4 + c], b = d[(y0 * w + x1) * 4 + c];
  const e = d[(y1 * w + x0) * 4 + c], f = d[(y1 * w + x1) * 4 + c];
  return ((a * (1 - tx) + b * tx) * (1 - ty) + (e * (1 - tx) + f * tx) * ty) / 255;
}

function bloomField(geom, W, H, P) {
  const f = 4;
  const bw = Math.max(1, Math.round(W / f)), bh = Math.max(1, Math.round(H / f));
  let small = new Float32Array(bw * bh * 3);
  const thr = P.bloom.threshold;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const sx = Math.min(W - 1, Math.floor((x + 0.5) * W / bw)), sy = Math.min(H - 1, Math.floor((y + 0.5) * H / bh));
    const i = (sy * W + sx) * 3;
    const m = Math.max(geom[i], geom[i + 1], geom[i + 2]);
    const k = smoothstep(thr, Math.min(1, thr + 0.25), m);
    for (let c = 0; c < 3; c++) small[(y * bw + x) * 3 + c] = SRGB8_TO_LIN[Math.round(geom[i + c] * 255)] * k;
  }
  const rad = Math.max(1, Math.round(P.bloom.radiusPx / f));
  for (let it = 0; it < 3; it++) small = boxBlur(small, bw, bh, rad);
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(bw - 1, Math.floor(x * bw / W)), sy = Math.min(bh - 1, Math.floor(y * bh / H));
    for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = small[(sy * bw + sx) * 3 + c];
  }
  return out;
}

function boxBlur(a, w, h, r) {
  const tmp = new Float32Array(a.length), out = new Float32Array(a.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += a[(y * w + Math.min(w - 1, Math.max(0, k))) * 3 + c];
    for (let x = 0; x < w; x++) {
      tmp[(y * w + x) * 3 + c] = acc / n;
      acc += a[(y * w + Math.min(w - 1, x + r + 1)) * 3 + c] - a[(y * w + Math.max(0, x - r)) * 3 + c];
    }
  }
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[(Math.min(h - 1, Math.max(0, k)) * w + x) * 3 + c];
    for (let y = 0; y < h; y++) {
      out[(y * w + x) * 3 + c] = acc / n;
      acc += tmp[(Math.min(h - 1, y + r + 1) * w + x) * 3 + c] - tmp[(Math.max(0, y - r) * w + x) * 3 + c];
    }
  }
  return out;
}

function tone(v, sat, split) {
  const l = LUMA[0] * v[0] + LUMA[1] * v[1] + LUMA[2] * v[2];
  const s = 1 - smoothstep(0.05, 0.45, l);
  const h = smoothstep(0.55, 0.95, l);
  const m = Math.max(0, 1 - s - h);
  const k = s * sat[0] + m * sat[1] + h * sat[2];
  for (let c = 0; c < 3; c++) v[c] = l + (v[c] - l) * k + split.shadows[c] * s + split.highlights[c] * h;
}

function mul3(m, r, g, b, o) {
  o[0] = m[0] * r + m[1] * g + m[2] * b;
  o[1] = m[3] * r + m[4] * g + m[5] * b;
  o[2] = m[6] * r + m[7] * g + m[8] * b;
}

function lutAt(lut, x) {
  const idx = clamp01(x) * 255;
  const i0 = Math.floor(idx), i1 = Math.min(255, i0 + 1), t = idx - i0;
  return lut[i0] * (1 - t) + lut[i1] * t;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// mesmo hash do shader ("hash without sine")
function fract(x) { return x - Math.floor(x); }
export function hash12(x, y) {
  let p0 = fract(x * 0.1031), p1 = fract(y * 0.1031), p2 = fract(x * 0.1031);
  const d = p0 * (p1 + 33.33) + p1 * (p2 + 33.33) + p2 * (p0 + 33.33);
  p0 += d; p1 += d; p2 += d;
  return fract((p0 + p1) * p2);
}
function tri(x, y) { return hash12(x, y) + hash12(x + 17.17, y + 3.71) - 1; }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = tri(ix, iy), b = tri(ix + 1, iy), c = tri(ix, iy + 1), d = tri(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
export function grainField(x, y, G, off) {
  const px = x / G.cellPx + off, py = y / G.cellPx + off;
  const n = vnoise(px, py) + G.roughness * vnoise(px * 2 + 31.7, py * 2 + 31.7);
  return n / (0.303 * Math.sqrt(1 + G.roughness * G.roughness));
}
