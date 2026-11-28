// Utilidades de imagem para a extração. Trabalha com objetos "ImageLike":
// { width, height, data: Uint8ClampedArray|Uint8Array RGBA } — compatível com
// ImageData do navegador e com os decodificadores do Node (pngjs/jpeg-js).
import { LUMA, SRGB8_TO_LIN } from '../engine/color.js';

/** Reduz por média em caixa até que o lado maior seja <= maxLong. */
export function downscale(img, maxLong) {
  const s = Math.min(1, maxLong / Math.max(img.width, img.height));
  if (s >= 1) return img;
  const W = Math.max(1, Math.round(img.width * s));
  const H = Math.max(1, Math.round(img.height * s));
  const out = new Uint8ClampedArray(W * H * 4);
  const fx = img.width / W, fy = img.height / H;
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * img.width + xx) * 4;
        r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++;
      }
      const o = (y * W + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { width: W, height: H, data: out };
}

/** Recorta região [x,y,w,h] normalizada. */
export function crop(img, rx, ry, rw, rh) {
  const x0 = Math.round(rx * img.width), y0 = Math.round(ry * img.height);
  const W = Math.max(1, Math.round(rw * img.width)), H = Math.max(1, Math.round(rh * img.height));
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = ((y0 + y) * img.width + (x0 + x)) * 4, o = (y * W + x) * 4;
    out[o] = img.data[i]; out[o + 1] = img.data[i + 1]; out[o + 2] = img.data[i + 2]; out[o + 3] = 255;
  }
  return { width: W, height: H, data: out };
}

/** Luminância no domínio de exibição (0..1). */
export function lumaDisplay(img) {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    out[i] = (LUMA[0] * img.data[j] + LUMA[1] * img.data[j + 1] + LUMA[2] * img.data[j + 2]) / 255;
  }
  return out;
}

/** Luminância linear (0..1). */
export function lumaLinear(img) {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    out[i] = LUMA[0] * SRGB8_TO_LIN[img.data[j]] + LUMA[1] * SRGB8_TO_LIN[img.data[j + 1]] + LUMA[2] * SRGB8_TO_LIN[img.data[j + 2]];
  }
  return out;
}

export function channel(img, c) {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = img.data[i * 4 + c] / 255;
  return out;
}

/** Blur de caixa separável em campo escalar. */
export function boxBlur1(a, w, h, r) {
  const tmp = new Float32Array(a.length), out = new Float32Array(a.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    const row = y * w;
    for (let k = -r; k <= r; k++) acc += a[row + clampI(k, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / n;
      acc += a[row + clampI(x + r + 1, 0, w - 1)] - a[row + clampI(x - r, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[clampI(k, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / n;
      acc += tmp[clampI(y + r + 1, 0, h - 1) * w + x] - tmp[clampI(y - r, 0, h - 1) * w + x];
    }
  }
  return out;
}

export function percentile(arr, p) {
  const s = Float32Array.from(arr).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
}

export function median(arr) { return percentile(arr, 0.5); }

export function clampI(v, a, b) { return v < a ? a : v > b ? b : v; }
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function r4(v) { return Math.round(v * 10000) / 10000; }
