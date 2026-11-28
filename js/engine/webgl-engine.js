// Motor de simulação em WebGL (multi-passada, render-to-texture).
import { VERT, FRAG_GEOMETRY, FRAG_DOWNSAMPLE, FRAG_BOKEH, FRAG_BLUR, FRAG_FINAL } from './shaders.js';
import { bakeCurves } from './curves.js';

export class WebGLEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const opts = { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false };
    const gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
    if (!gl) throw new Error('WebGL indisponível');
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.programs = {
      geometry: this._program(FRAG_GEOMETRY),
      down: this._program(FRAG_DOWNSAMPLE),
      bokeh: this._program(FRAG_BOKEH),
      blur: this._program(FRAG_BLUR),
      final: this._program(FRAG_FINAL),
    };
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.quad = buf;
    this.srcTex = this._texture();
    this.lutTex = this._texture();
    this.targets = {};
    this.lutKey = '';
    this.src = null;
    this.blank = this._texture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  get name() {
    return typeof WebGL2RenderingContext !== 'undefined' && this.gl instanceof WebGL2RenderingContext ? 'WebGL2' : 'WebGL';
  }

  /** source: HTMLImageElement | ImageBitmap | HTMLCanvasElement | HTMLVideoElement */
  setSource(source, w, h) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.src = { w, h };
  }

  render(P, { quality = 'high' } = {}) {
    if (!this.src) return;
    const gl = this.gl;
    const W = Math.min(P.out.w, this.maxTex);
    const H = Math.min(P.out.h, this.maxTex);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this._updateLut(P);

    // 1) geometria
    const geom = this._target('geom', W, H);
    this._pass('geometry', geom, {
      uSrc: [this.srcTex, 0],
      uCrop: [P.crop[0], 1 - P.crop[1] - P.crop[3], P.crop[2], P.crop[3]],
      uAspect: P.aspect, uK1: P.lens.k1, uK2: P.lens.k2, uDistScale: P.lens.distScale, uCA: P.lens.ca,
    });

    // 2) bokeh
    let img = geom;
    const blurPx = P.bokeh.radiusPx * (W / P.out.w);
    if (blurPx >= 1) {
      const f = Math.max(1, blurPx / 14);
      const sw = Math.max(8, Math.round(W / f));
      const sh = Math.max(8, Math.round(H / f));
      const soft = this._target('soft', sw, sh);
      this._pass('down', soft, { uSrc: [geom.tex, 0], uSrcTexel: [1 / W, 1 / H], uFactor: W / sw, uThreshold: -1 });
      const bok = this._target('bokeh', W, H);
      this._pass('bokeh', bok, {
        uSharp: [geom.tex, 0], uSoft: [soft.tex, 1], uOutSize: [W, H], uAspect: P.aspect,
        uFocus: [P.bokeh.focus[0], 1 - P.bokeh.focus[1]], uFocusR: P.bokeh.focusRadius, uTrans: P.bokeh.transition,
        uBlurPx: blurPx, uSqueeze: P.bokeh.squeeze, uSwirl: P.bokeh.swirl, uHighlight: P.bokeh.highlight,
        uSoftFactor: W / sw, uTaps: quality === 'low' ? 16 : 40,
      });
      img = bok;
    }

    // 3) bloom (halation do filme + glow da lente)
    let bloomTex = this.blank;
    const needBloom = P.bloom.halation.strength > 0 || P.bloom.glow > 0;
    if (needBloom) {
      const bw = Math.max(8, Math.round(W / 4));
      const bh = Math.max(8, Math.round(H / 4));
      const a = this._target('bloomA', bw, bh);
      const b = this._target('bloomB', bw, bh);
      this._pass('down', a, { uSrc: [img.tex, 0], uSrcTexel: [1 / W, 1 / H], uFactor: W / bw, uThreshold: P.bloom.threshold });
      const sigma = Math.max(0.5, P.bloom.radiusPx * (W / P.out.w) / (W / bw));
      const step = sigma / 2.5;
      for (let it = 0; it < 2; it++) {
        this._pass('blur', b, { uSrc: [a.tex, 0], uStep: [step / bw, 0] });
        this._pass('blur', a, { uSrc: [b.tex, 0], uStep: [0, step / bh] });
      }
      bloomTex = a.tex;
    }

    // 4) streak anamórfico (horizontal)
    let streakTex = this.blank;
    if (P.streak.strength > 0) {
      const sw = Math.max(8, Math.round(W / 4));
      const sh = Math.max(8, Math.round(H / 4));
      const a = this._target('streakA', sw, sh);
      const b = this._target('streakB', sw, sh);
      this._pass('down', a, { uSrc: [img.tex, 0], uSrcTexel: [1 / W, 1 / H], uFactor: W / sw, uThreshold: P.streak.threshold });
      const len = P.streak.lengthPx * (W / P.out.w) / (W / sw);
      let src = a, dst = b;
      for (const k of [0.04, 0.15, 0.5]) {
        this._pass('blur', dst, { uSrc: [src.tex, 0], uStep: [(len * k / 6) / sw, 0] });
        [src, dst] = [dst, src];
      }
      streakTex = src.tex;
    }

    // 5) cor + grão -> tela
    const scaleToOut = W / P.out.w;
    this._pass('final', null, {
      uImg: [img.tex, 0], uBloom: [bloomTex, 1], uStreakTex: [streakTex, 2], uLut: [this.lutTex, 3],
      uAspect: P.aspect, uExposure: P.exposure,
      uVigStrength: P.lens.vignetteStrength, uVigFalloff: P.lens.vignetteFalloff, uVeil: P.lens.veil,
      uHalTint: P.bloom.halation.tint, uHalStrength: P.bloom.halation.strength, uGlow: P.bloom.glow,
      uStreakTint: P.streak.tint, uStreak: P.streak.strength,
      uNoiseAmp: P.noise.amount, uNoiseChroma: P.noise.chroma,
      uBodyOn: P.body.active ? 1 : 0, uBodyWB: P.body.wb, uBodyM: mat3(P.body.matrix), uBodySat: P.body.sat,
      uBodySplitS: P.body.split.shadows, uBodySplitH: P.body.split.highlights,
      uFilmOn: P.film.active ? 1 : 0, uFilmWB: P.film.wb, uFilmM: mat3(P.film.matrix), uFilmSat: P.film.sat,
      uFilmSplitS: P.film.split.shadows, uFilmSplitH: P.film.split.highlights,
      uMono: P.film.mono ? 1 : 0, uBwMix: P.film.bwMix, uPushC: P.film.pushContrast,
      uIntensity: P.intensity,
      uGrainAmp: P.grain.amount, uGrainCell: Math.max(1, P.grain.cellPx * scaleToOut),
      uGrainRough: P.grain.roughness, uGrainChroma: P.grain.chroma, uSeed: P.seed % 97,
    }, W, H);
  }

  toBlob(type = 'image/jpeg', quality = 0.93) {
    return new Promise((resolve) => this.canvas.toBlob(resolve, type, quality));
  }

  // ---------------- internos ----------------
  _updateLut(P) {
    const key = JSON.stringify([P.body.curves, P.film.curves]);
    if (key === this.lutKey) return;
    this.lutKey = key;
    const b = bakeCurves(P.body.curves);
    const f = bakeCurves(P.film.curves);
    const data = new Uint8Array(256 * 2 * 4);
    for (let i = 0; i < 256; i++) {
      data[i * 4] = Math.round(b.r[i] * 255);
      data[i * 4 + 1] = Math.round(b.g[i] * 255);
      data[i * 4 + 2] = Math.round(b.b[i] * 255);
      data[i * 4 + 3] = 255;
      const j = (256 + i) * 4;
      data[j] = Math.round(f.r[i] * 255);
      data[j + 1] = Math.round(f.g[i] * 255);
      data[j + 2] = Math.round(f.b[i] * 255);
      data[j + 3] = 255;
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  _texture() {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  _target(name, w, h) {
    const gl = this.gl;
    let t = this.targets[name];
    if (t && t.w === w && t.h === h) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const tex = this._texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    t = { tex, fb, w, h };
    this.targets[name] = t;
    return t;
  }

  _program(fragSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragSrc));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      uniforms[info.name] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
    }
    return { p, uniforms };
  }

  _pass(name, target, uniforms, w, h) {
    const gl = this.gl;
    const prog = this.programs[name];
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, target ? target.w : w, target ? target.h : h);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const [k, v] of Object.entries(uniforms)) {
      const u = prog.uniforms[k];
      if (!u) continue;
      switch (u.type) {
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + v[1]);
          gl.bindTexture(gl.TEXTURE_2D, v[0]);
          gl.uniform1i(u.loc, v[1]);
          break;
        case gl.FLOAT: gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
        default: break;
      }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // desvincula texturas para evitar feedback loop na próxima passada
    for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
  }
}

// row-major (JSON) -> column-major (GL)
function mat3(m) {
  return new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
}
