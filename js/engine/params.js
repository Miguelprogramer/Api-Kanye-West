// Converte a seleção (corpo + lente + filme + ajustes) em parâmetros físicos
// do motor. Puro (sem DOM): usado pelo motor WebGL, pelo fallback em CPU e
// pelos testes.

import { IDENTITY3 } from './color.js';

export const PHONE_EQ_FOCAL = 26;        // focal equivalente típica da câmera principal de celular
export const FF_DIAGONAL = 43.27;        // diagonal do quadro 36x24 mm
export const MAX_FOV_ZOOM = 4;           // limite para não destruir a resolução

export const DEFAULT_SETTINGS = {
  aperture: null,        // f-number; null = abertura máxima da lente
  focal: null,           // para zooms
  exposure: 0,           // EV
  push: 0,               // push/pull em stops (película)
  intensity: 1,          // 0..1 mistura do perfil de cor
  iso: null,             // ISO do sensor (digitais)
  aspect: 'auto',        // 'auto' ou número (largura/altura)
  simulateFov: true,
  bokeh: 0.3,            // 0 = desligado
  grain: true,
  focus: { x: 0.5, y: 0.5 }, // coordenadas no quadro de saída (origem topo-esquerda)
};

export function lensFocal(lens, settings) {
  if (!lens) return 50;
  if (Array.isArray(lens.focalRange)) {
    const [a, b] = lens.focalRange;
    const f = settings.focal ?? a;
    return Math.min(b, Math.max(a, f));
  }
  return lens.focal ?? 50;
}

export function sensorOf(body) {
  const s = body?.sensor || {};
  return { widthMm: s.widthMm || 36, heightMm: s.heightMm || 24 };
}

export function frameAspect(body, lens, settings) {
  if (settings.aspect && settings.aspect !== 'auto') return Number(settings.aspect);
  if (body?.cameraType === 'cinema' && lens?.anamorphic?.aspect) return lens.anamorphic.aspect;
  if (body?.aspect) return body.aspect;
  const s = sensorOf(body);
  return s.widthMm / s.heightMm;
}

export function computeParams({ body, lens, film, settings: userSettings = {}, srcW, srcH, maxLong = 1600, seed = 1 }) {
  const settings = { ...DEFAULT_SETTINGS, ...userSettings };
  const sensor = sensorOf(body);
  const sensorDiag = Math.hypot(sensor.widthMm, sensor.heightMm);
  const cropFactor = FF_DIAGONAL / sensorDiag;
  const focal = lensFocal(lens, settings);
  const eqFocal = focal * cropFactor;

  // ---------- geometria: proporção do quadro + campo de visão ----------
  let ta = frameAspect(body, lens, settings);
  const portrait = srcH > srcW;
  if (portrait && ta > 1) ta = 1 / ta;
  const srcAspect = srcW / srcH;
  let cw, ch;
  if (srcAspect > ta) { ch = srcH; cw = srcH * ta; } else { cw = srcW; ch = srcW / ta; }
  let zoom = settings.simulateFov ? Math.max(1, eqFocal / PHONE_EQ_FOCAL) : 1;
  const zoomClamped = zoom > MAX_FOV_ZOOM;
  zoom = Math.min(zoom, MAX_FOV_ZOOM);
  cw /= zoom; ch /= zoom;
  const cropTL = [(srcW - cw) / 2 / srcW, (srcH - ch) / 2 / srcH, cw / srcW, ch / srcH];
  const scale = Math.min(1, maxLong / Math.max(cw, ch));
  const outW = Math.max(16, Math.round(cw * scale));
  const outH = Math.max(16, Math.round(ch * scale));
  const outLong = Math.max(outW, outH);

  // área usada do filme/sensor, para converter mm -> px
  const sa = sensor.widthMm / sensor.heightMm;
  const taL = ta >= 1 ? ta : 1 / ta;
  const used = taL >= sa ? [sensor.widthMm, sensor.widthMm / taL] : [sensor.heightMm * taL, sensor.heightMm];
  const longMm = Math.max(used[0], used[1]);
  const pxPerMm = outLong / longMm;

  // ---------- lente ----------
  const maxAp = lens?.maxAperture || 2.8;
  const N = Math.max(maxAp, settings.aperture || maxAp);
  const stopsClosed = 2 * Math.log2(N / maxAp);
  const dist = lens?.distortion || {};
  let k1 = dist.k1 || 0;
  let k2 = dist.k2 || 0;
  if (Array.isArray(lens?.focalRange) && dist.atTele !== undefined) {
    const [a, b] = lens.focalRange;
    const t = (focal - a) / Math.max(1e-6, b - a);
    k1 = k1 + (dist.atTele - k1) * t;
    k2 = k2 * (1 - t);
  }
  // inverse mapping: amostra em p * (1 - k1 r² - k2 r⁴); k1<0 = barril
  let fMax = 1;
  for (let i = 0; i <= 20; i++) {
    const r2 = (i / 20) ** 2;
    fMax = Math.max(fMax, 1 - k1 * r2 - k2 * r2 * r2);
  }
  const distScale = 1 / fMax;

  const vig = lens?.vignette || { stops: 0.5, falloff: 2 };
  const vigStops = (vig.stops || 0) * (0.25 + 0.75 * Math.pow(0.5, stopsClosed));
  const vignetteStrength = 1 - Math.pow(2, -vigStops);

  const rend = lens?.rendering || {};
  const glow = (rend.glow || 0) * Math.pow(0.35, stopsClosed);
  const veil = (rend.veil || 0) * Math.pow(0.6, stopsClosed);
  const ca = lens?.chromaticAberration?.lateral || 0;

  // ---------- bokeh / desfoque simulado ----------
  const bk = lens?.bokeh || {};
  const ref = (50 * 50) / (1.4 * 36);
  const dofFactor = (focal * focal) / (N * longMm) / ref;
  const blurFrac = Math.min(0.05, 0.02 * (bk.softness ?? 0.6) * (settings.bokeh ?? 0) * dofFactor);
  const blurPx = blurFrac * outLong;
  const squeeze = lens?.anamorphic?.squeeze ? 1 + (lens.anamorphic.squeeze - 1) * 0.6 : 1;
  const focus = settings.focus || { x: 0.5, y: 0.5 };

  // ---------- filme / sensor ----------
  const isFilmBody = body?.cameraType === 'film' || (body?.cameraType === 'cinema' && body?.sensorType === 'film');
  const filmActive = !!film && (body?.cameraType === 'film' || body?.cameraType === 'cinema');
  const bodyColor = body?.color;
  const bodyStage = stageFrom(bodyColor);
  const filmStage = stageFrom(filmActive ? film.color : null);

  // halation (filme) + glow (lente) compartilham a passada de bloom
  const hal = filmActive ? (film.halation || {}) : {};
  const halStrength = hal.strength || 0;
  const halRadiusPx = (hal.radiusMm || 0.25) * pxPerMm;
  const glowRadiusPx = 0.004 * outLong;
  const bloomRadiusPx = halStrength > 0 && glow > 0 ? Math.max(halRadiusPx, glowRadiusPx)
    : halStrength > 0 ? halRadiusPx : glowRadiusPx;
  const bloomThreshold = halStrength > 0 ? (hal.threshold ?? 0.8) : 0.75;

  // grão ligado ao ISO
  const push = filmActive ? (settings.push || 0) : 0;
  let grain = { amount: 0, cellPx: 1, roughness: 0.5, chroma: 0 };
  if (filmActive && settings.grain !== false) {
    const g = film.grain || {};
    const iso = (film.iso || 400) * Math.pow(2, push);
    const factor = g.factor ?? 1;
    const rms = (g.rms ?? 0.010 * Math.sqrt(iso / 100)) * factor;
    const sizeMm = g.sizeMm ?? 0.008 * Math.pow(iso / 100, 0.33);
    let cellPx = sizeMm * pxPerMm;
    let amount = rms;
    if (cellPx < 1) { amount *= Math.max(cellPx, 0.3); cellPx = 1; }
    grain = { amount, cellPx, roughness: g.roughness ?? 0.5, chroma: g.chroma ?? 0, iso, sizeMm, rms };
  }

  // ruído digital do sensor
  let noise = { amount: 0, chroma: 0 };
  if (body?.noise && !isFilmBody) {
    const baseIso = body.baseIso || 100;
    const iso = settings.iso || baseIso;
    const amt = body.noise.amount * Math.sqrt(Math.max(1, iso / baseIso)) * Math.min(1, outLong / 6000) * 2.5;
    noise = { amount: amt, chroma: body.noise.chroma ?? 0.3, iso };
  }

  return {
    out: { w: outW, h: outH },
    aspect: outW / outH,
    crop: cropTL,                 // [x, y, w, h] normalizado, origem topo-esquerda
    zoom, zoomClamped, eqFocal, focal, aperture: N, pxPerMm, cropFactor,
    lens: { k1, k2, distScale, ca, vignetteStrength, vignetteFalloff: vig.falloff || 2, veil, glow },
    bokeh: {
      radiusPx: blurPx, focus: [focus.x, focus.y], focusRadius: 0.1, transition: 0.4,
      squeeze, swirl: bk.swirl || 0, highlight: bk.highlight ?? 0.5,
    },
    bloom: {
      threshold: bloomThreshold, radiusPx: bloomRadiusPx,
      halation: { strength: halStrength, tint: hal.tint || [1, 0.3, 0.1] }, glow,
    },
    streak: lens?.anamorphic?.streak ? {
      strength: lens.anamorphic.streak, tint: lens.anamorphic.streakTint || [0.4, 0.6, 1], lengthPx: 0.18 * outW, threshold: 0.85,
    } : { strength: 0, tint: [0, 0, 0], lengthPx: 0, threshold: 1 },
    exposure: settings.exposure || 0,
    body: bodyStage,
    film: { ...filmStage, pushContrast: 1 + 0.12 * push },
    noise,
    grain,
    intensity: settings.intensity ?? 1,
    seed,
  };
}

function stageFrom(color) {
  if (!color) {
    return { active: false, wb: [1, 1, 1], matrix: IDENTITY3.slice(), curves: {}, sat: [1, 1, 1],
      split: { shadows: [0, 0, 0], highlights: [0, 0, 0] }, mono: false, bwMix: [0.2126, 0.7152, 0.0722] };
  }
  const s = color.saturation || {};
  return {
    active: true,
    wb: color.wbGain || [1, 1, 1],
    matrix: Array.isArray(color.matrix) && color.matrix.length === 9 ? color.matrix : IDENTITY3.slice(),
    curves: color.curves || {},
    sat: [s.shadows ?? 1, s.midtones ?? 1, s.highlights ?? 1],
    split: { shadows: color.splitTone?.shadows || [0, 0, 0], highlights: color.splitTone?.highlights || [0, 0, 0] },
    mono: !!color.monochrome,
    bwMix: color.bwMix || [0.2126, 0.7152, 0.0722],
  };
}
