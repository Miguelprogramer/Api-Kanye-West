// Fachada do módulo de extração: gera perfis JSON (filme ou lente) a partir de
// imagens de referência. Puro (sem DOM) — usado pela interface e pela CLI.
import { downscale } from './image-utils.js';
import { extractToneFromPair, extractToneFromSingle } from './tone.js';
import { extractFromColorChecker } from './colorchecker.js';
import { extractGrain } from './grain.js';
import { extractVignette } from './vignette.js';
import { extractChromaticAberration } from './chromatic.js';

export const MODES = {
  pair: 'Par: foto neutra + mesma cena com o visual-alvo',
  chart: 'Carta de cores (ColorChecker 24) fotografada com o filme',
  single: 'Imagem única (estimativa, baixa confiança)',
};

export function slugify(s) {
  return String(s || 'perfil').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'perfil';
}

/**
 * Gera um perfil de FILME.
 * @param {object} o
 * @param {'pair'|'chart'|'single'} o.mode
 * @param {ImageLike} o.reference   imagem com o visual-alvo (scan do filme, carta, exemplo)
 * @param {ImageLike} [o.neutral]   modo par: mesma cena em digital neutro
 * @param {ImageLike} [o.grainSample] opcional: scan em resolução total para medir o grão
 * @param {object} o.meta { name, brand, iso, format: 'photo'|'cinema', type, formatWidthMm, monochrome }
 */
export function extractFilmProfile({ mode, reference, neutral, grainSample, meta = {}, sources = [] }) {
  const warnings = [];
  const ref = downscale(reference, 1200);
  let tone;
  if (mode === 'pair') {
    if (!neutral) throw new Error('Modo par exige a imagem neutra.');
    tone = extractToneFromPair(downscale(neutral, 1200), ref);
  } else if (mode === 'chart') {
    tone = extractFromColorChecker(ref);
  } else {
    tone = extractToneFromSingle(ref);
    warnings.push('Modo imagem única: curvas inferidas sem a cena original. Use o modo par ou carta para fidelidade.');
  }
  if (tone.warnings) warnings.push(...tone.warnings);

  const g = extractGrain(grainSample || reference, { formatWidthMm: meta.formatWidthMm || 36 });
  warnings.push(...g.warnings);

  const iso = Number(meta.iso) || 400;
  const monochrome = !!meta.monochrome;
  const color = {
    curves: tone.curves,
    saturation: tone.saturation,
    splitTone: tone.splitTone,
  };
  if (tone.matrix) color.matrix = tone.matrix;
  if (monochrome) { color.monochrome = true; color.bwMix = [0.3, 0.55, 0.15]; g.grain.chroma = 0; }

  const name = meta.name || 'Filme personalizado';
  const confidence = Math.round((tone.confidence * 0.7 + g.confidence * 0.3) * 100) / 100;
  const profile = {
    kind: 'film',
    id: 'user-' + slugify((meta.brand ? meta.brand + ' ' : '') + name),
    brand: meta.brand || 'Personalizado',
    name,
    format: meta.format === 'cinema' ? 'cinema' : 'photo',
    type: monochrome ? 'bw' : (meta.type || 'color-negative'),
    iso,
    color,
    grain: g.grain,
    halation: { strength: Number(meta.halation) || 0, radiusMm: 0.3, threshold: 0.8, tint: [1, 0.32, 0.12] },
    calibration: {
      method: mode === 'pair' ? 'pair-histogram' : mode === 'chart' ? 'colorchecker' : 'single-image',
      confidence,
      samples: sources,
      created: new Date().toISOString(),
      notes: 'Gerado automaticamente pelo módulo de extração. Halation não é medida automaticamente.',
      measured: { grain: g.measured, chartError: tone.meanError },
    },
  };
  return { profile, report: { warnings, toneLuts: tone.luts, confidence, grain: g, tone } };
}

/**
 * Gera um perfil de LENTE (vinheta + aberração cromática). Distorção e bokeh
 * continuam manuais (ver docs/PROFILES.md).
 */
export function extractLensProfile({ flatField, detail, meta = {}, sources = [] }) {
  const warnings = [];
  const v = flatField ? extractVignette(flatField) : null;
  if (v) warnings.push(...v.warnings);
  const ca = detail ? extractChromaticAberration(detail) : null;
  if (ca) warnings.push(...ca.warnings);
  const name = meta.name || 'Lente personalizada';
  const focal = Number(meta.focal) || 50;
  const conf = [v?.confidence, ca?.confidence].filter((x) => x != null);
  const profile = {
    kind: 'lens',
    id: 'user-' + slugify((meta.brand ? meta.brand + ' ' : '') + name),
    brand: meta.brand || 'Personalizada',
    name,
    focal,
    maxAperture: Number(meta.maxAperture) || 2,
    lensFormat: meta.lensFormat ? [meta.lensFormat] : ['135'],
    distortion: { k1: Number(meta.k1) || 0 },
    vignette: v ? v.vignette : { stops: 1, falloff: 2 },
    chromaticAberration: { lateral: ca ? ca.lateral : 0 },
    bokeh: { softness: 0.7, swirl: 0.1, highlight: 0.6 },
    rendering: { veil: 0, glow: 0 },
    calibration: {
      method: 'extracted-lens',
      confidence: conf.length ? Math.round(conf.reduce((a, b) => a + b, 0) / conf.length * 100) / 100 : 0.1,
      samples: sources,
      created: new Date().toISOString(),
      notes: 'Vinheta medida a partir de campo plano na abertura máxima; distorção/bokeh manuais.',
    },
  };
  return { profile, report: { warnings, vignette: v, ca } };
}
