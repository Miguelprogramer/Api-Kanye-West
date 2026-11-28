// Pré-visualização: gerencia fonte (foto ou vídeo ao vivo), o motor, gestos
// (toque = foco, segurar = original) e exportação em resolução total.
import { createEngine } from '../engine/engine.js';
import { computeParams } from '../engine/params.js';

const PREVIEW_SRC_MAX = 2048;
const EXPORT_MAX = 4096;

export class Preview {
  constructor({ viewport, canvas, original, focusRing, onFocus }) {
    this.viewport = viewport;
    this.engine = createEngine(canvas);
    this.canvas = this.engine.canvas;
    this.original = original;
    this.focusRing = focusRing;
    this.onFocus = onFocus;
    this.source = null;       // { bitmap (full), preview (canvas), w, h, url }
    this.video = null;
    this.selection = null;
    this.pending = 0;
    this.lastParams = null;
    this.quality = 'high';
    this._gestures();
  }

  get engineName() { return this.engine.name; }
  get hasImage() { return !!(this.source || this.video); }

  async setImageFile(file) {
    const bitmap = await loadBitmap(file);
    this.setImage(bitmap, URL.createObjectURL(file));
  }

  setImage(bitmap, url) {
    this.stopLive();
    const w = bitmap.width, h = bitmap.height;
    const s = Math.min(1, PREVIEW_SRC_MAX / Math.max(w, h));
    const pc = document.createElement('canvas');
    pc.width = Math.round(w * s); pc.height = Math.round(h * s);
    pc.getContext('2d').drawImage(bitmap, 0, 0, pc.width, pc.height);
    if (this.source?.url) URL.revokeObjectURL(this.source.url);
    this.source = { bitmap, preview: pc, w, h, url };
    this.engine.setSource(pc, pc.width, pc.height);
    this.original.src = url || pc.toDataURL('image/jpeg', 0.9);
    this.viewport.classList.add('has-image');
    this.schedule();
  }

  startLive(video) {
    this.video = video;
    this.viewport.classList.add('has-image', 'live');
    const loop = () => {
      if (this.video !== video) return;
      if (video.readyState >= 2 && video.videoWidth) {
        this.engine.setSource(video, video.videoWidth, video.videoHeight);
        this._render('low', 960, video.videoWidth, video.videoHeight);
      }
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  stopLive() {
    if (!this.video) return;
    cancelAnimationFrame(this.raf);
    this.video = null;
    this.viewport.classList.remove('live');
    if (this.source) this.engine.setSource(this.source.preview, this.source.preview.width, this.source.preview.height);
    else this.viewport.classList.remove('has-image');
  }

  /** Captura o quadro atual do vídeo como foto. */
  captureFrame() {
    const v = this.video;
    if (!v) return null;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    return c;
  }

  update(selection, { quality = 'high' } = {}) {
    this.selection = selection;
    this.quality = quality;
    this.schedule();
  }

  schedule() {
    if (this.video || !this.source || this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      const max = Math.min(1600, Math.round(Math.max(this.viewport.clientWidth, this.viewport.clientHeight) * (window.devicePixelRatio || 1)));
      this._render(this.quality, Math.max(640, max), this.source.w, this.source.h);
    });
  }

  _render(quality, maxLong, w, h) {
    if (!this.selection) return;
    const P = computeParams({ ...this.selection, srcW: w, srcH: h, maxLong, seed: 7 });
    this.lastParams = P;
    try { this.engine.render(P, { quality }); } catch (e) { console.error(e); }
    this._placeFocus(P);
  }

  _placeFocus(P) {
    const show = P.bokeh.radiusPx >= 1;
    this.focusRing.hidden = !show;
    if (!show) return;
    const r = this.canvas.getBoundingClientRect();
    const vr = this.viewport.getBoundingClientRect();
    this.focusRing.style.left = `${r.left - vr.left + P.bokeh.focus[0] * r.width}px`;
    this.focusRing.style.top = `${r.top - vr.top + P.bokeh.focus[1] * r.height}px`;
  }

  /** Renderiza na resolução total da fonte e devolve um Blob JPEG. */
  async exportBlob() {
    if (!this.source) return null;
    const { bitmap, w, h } = this.source;
    const limit = Math.min(EXPORT_MAX, this.engine.maxTex || EXPORT_MAX);
    const s = Math.min(1, limit / Math.max(w, h));
    let src = bitmap, sw = w, sh = h;
    if (s < 1) {
      const c = document.createElement('canvas');
      c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
      src = c; sw = c.width; sh = c.height;
    }
    this.engine.setSource(src, sw, sh);
    const P = computeParams({ ...this.selection, srcW: sw, srcH: sh, maxLong: limit, seed: 7 });
    this.engine.render(P, { quality: 'high' });
    const blob = await this.engine.toBlob('image/jpeg', 0.93);
    this.engine.setSource(this.source.preview, this.source.preview.width, this.source.preview.height);
    this.schedule();
    return blob;
  }

  _gestures() {
    let timer = 0, holding = false, start = null;
    const down = (e) => {
      if (!this.hasImage || this.video) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => { holding = true; this.viewport.classList.add('show-original'); }, 280);
    };
    const up = (e) => {
      clearTimeout(timer);
      if (holding) { holding = false; this.viewport.classList.remove('show-original'); return; }
      if (!start) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12;
      start = null;
      if (moved) return;
      const r = this.canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) this.onFocus?.({ x, y });
    };
    const cancel = () => { clearTimeout(timer); start = null; if (holding) { holding = false; this.viewport.classList.remove('show-original'); } };
    this.viewport.addEventListener('pointerdown', down);
    this.viewport.addEventListener('pointerup', up);
    this.viewport.addEventListener('pointercancel', cancel);
    this.viewport.addEventListener('pointerleave', cancel);
    this.viewport.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

export async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fallback */ }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
