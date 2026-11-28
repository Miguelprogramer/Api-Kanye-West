import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sampleCurve, bakeCurves, invertLut, monotoneSpline } from '../js/engine/curves.js';
import { computeParams } from '../js/engine/params.js';
import { processImage } from '../js/engine/cpu-pipeline.js';
import { validateProfile } from '../js/profiles/schema.js';
import { makeImage, scene } from './helpers.mjs';

const load = (p) => JSON.parse(fs.readFileSync(new URL('../profiles/' + p, import.meta.url)));

test('curva identidade e monotonicidade', () => {
  const id = sampleCurve([[0, 0], [1, 1]]);
  for (let i = 0; i < 256; i++) assert.ok(Math.abs(id[i] - i / 255) < 1e-6);
  const s = sampleCurve([[0, 0.05], [0.3, 0.2], [0.5, 0.5], [0.7, 0.85], [1, 0.95]]);
  for (let i = 1; i < 256; i++) assert.ok(s[i] >= s[i - 1] - 1e-7);
  const f = monotoneSpline([[0, 0], [0.5, 0.7], [1, 1]]);
  assert.ok(Math.abs(f(0.5) - 0.7) < 1e-9);
});

test('inversão de LUT', () => {
  const lut = bakeCurves({ master: [[0, 0], [0.5, 0.65], [1, 1]] }).r;
  const inv = invertLut(lut);
  for (let i = 10; i < 246; i += 20) {
    const y = lut[i];
    assert.ok(Math.abs(inv[Math.round(y * 255)] - i / 255) < 0.01);
  }
});

test('todos os perfis JSON são válidos', () => {
  const index = load('index.json');
  const all = [...load(index.bodies).items, ...load(index.lenses).items, ...index.films.map(load)];
  for (const p of all) assert.deepEqual(validateProfile(p), [], p.id);
  const ids = all.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ids únicos');
});

test('parâmetros: proporção, campo de visão e grão ligado ao ISO', () => {
  const bodies = load('bodies.json').items;
  const lenses = load('lenses.json').items;
  const hassel = bodies.find((b) => b.id === 'hasselblad-500cm');
  const planar = lenses.find((l) => l.id === 'zeiss-planar-80-cf');
  const P = computeParams({ body: hassel, lens: planar, film: load('films/kodak-portra-400.json'), srcW: 4000, srcH: 3000 });
  assert.equal(P.out.w, P.out.h, '6x6 é quadrado');
  // 80mm em 6x6 ≈ 50mm equivalente -> zoom ~1.9
  assert.ok(P.zoom > 1.6 && P.zoom < 2.2, `zoom ${P.zoom}`);
  const m6 = bodies.find((b) => b.id === 'leica-m6');
  const lux = lenses.find((l) => l.id === 'leica-summilux-35-preasph');
  const g400 = computeParams({ body: m6, lens: lux, film: load('films/kodak-portra-400.json'), srcW: 4000, srcH: 3000, maxLong: 4000 }).grain;
  const g3200 = computeParams({ body: m6, lens: lux, film: load('films/ilford-delta-3200.json'), srcW: 4000, srcH: 3000, maxLong: 4000 }).grain;
  assert.ok(g3200.rms > g400.rms && g3200.sizeMm > g400.sizeMm);
  const push = computeParams({ body: m6, lens: lux, film: load('films/kodak-portra-400.json'), settings: { push: 2 }, srcW: 4000, srcH: 3000, maxLong: 4000 }).grain;
  assert.ok(push.iso === 1600 && push.rms > g400.rms);
});

test('pipeline CPU aplica transformação real', () => {
  const src = makeImage(120, 80, (x, y) => scene(x, y, 120, 80));
  const body = load('bodies.json').items.find((b) => b.id === 'nikon-f3');
  const lens = load('lenses.json').items.find((l) => l.id === 'nikkor-50-14-ais');
  const film = load('films/fuji-velvia-50.json');
  const P = computeParams({ body, lens, film, settings: { simulateFov: false }, srcW: 120, srcH: 80, maxLong: 120 });
  const out = processImage(src, P);
  assert.equal(out.width, 120);
  let diff = 0;
  for (let i = 0; i < out.data.length; i += 4) diff += Math.abs(out.data[i] - src.data[i]);
  assert.ok(diff / (out.data.length / 4) > 3, 'imagem alterada');
  // vinheta: canto mais escuro que o centro numa imagem cinza uniforme
  const gray = makeImage(120, 80, () => [0.5, 0.5, 0.5]);
  const Q = { ...P, grain: { ...P.grain, amount: 0 }, film: { ...P.film, active: false } };
  const o2 = processImage(gray, Q);
  const c = o2.data[(40 * 120 + 60) * 4], k = o2.data[(1 * 120 + 1) * 4];
  assert.ok(k < c - 10, `vinheta ${k} < ${c}`);
});
