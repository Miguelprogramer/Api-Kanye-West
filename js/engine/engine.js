// Fachada do motor: escolhe WebGL (preferido) ou CPU (fallback).
import { WebGLEngine } from './webgl-engine.js';
import { processImage } from './cpu-pipeline.js';

class CpuEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.src = null;
    this.name = 'CPU (Canvas 2D)';
  }
  setSource(source, w, h) {
    const max = 900; // CPU é lenta: limita a fonte
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    this.src = { w, h, img: c.getContext('2d').getImageData(0, 0, c.width, c.height) };
  }
  render(P) {
    if (!this.src) return;
    const s = Math.min(1, 900 / Math.max(P.out.w, P.out.h));
    const Q = { ...P, out: { w: Math.round(P.out.w * s), h: Math.round(P.out.h * s) } };
    Q.grain = { ...P.grain, cellPx: Math.max(1, P.grain.cellPx * s) };
    Q.bloom = { ...P.bloom, radiusPx: P.bloom.radiusPx * s };
    const res = processImage(this.src.img, Q);
    this.canvas.width = res.width; this.canvas.height = res.height;
    this.ctx.putImageData(new ImageData(res.data, res.width, res.height), 0, 0);
  }
  toBlob(type = 'image/jpeg', q = 0.93) { return new Promise((r) => this.canvas.toBlob(r, type, q)); }
  get maxTex() { return 900; }
}

export function createEngine(canvas) {
  try {
    return new WebGLEngine(canvas);
  } catch (e) {
    console.warn('WebGL falhou, usando CPU:', e);
    const c2 = document.createElement('canvas');
    canvas.replaceWith(c2);
    c2.id = canvas.id; c2.className = canvas.className;
    return new CpuEngine(c2);
  }
}
