import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bakeCurves } from '../js/engine/curves.js';
import { srgbToLinear, linearToSrgb } from '../js/engine/color.js';
import { grainField } from '../js/engine/cpu-pipeline.js';
import { extractToneFromPair } from '../js/extraction/tone.js';
import { extractFromColorChecker, COLORCHECKER_SRGB } from '../js/extraction/colorchecker.js';
import { extractGrain } from '../js/extraction/grain.js';
import { extractVignette } from '../js/extraction/vignette.js';
import { extractChromaticAberration } from '../js/extraction/chromatic.js';
import { extractFilmProfile } from '../js/extraction/extractor.js';
import { validateProfile } from '../js/profiles/schema.js';
import { makeImage, scene } from './helpers.mjs';

const TRUE = { r: [[0, 0.04], [0.5, 0.56], [1, 0.97]], g: [[0, 0.02], [0.5, 0.5], [1, 0.98]], b: [[0, 0.06], [0.5, 0.44], [1, 0.9]] };

test('modo par recupera curvas por canal', () => {
  const W = 300, H = 200;
  const luts = bakeCurves(TRUE);
  const neutral = makeImage(W, H, (x, y) => scene(x, y, W, H));
  const ref = makeImage(W, H, (x, y) => scene(x, y, W, H).map((v, c) => luts['rgb'[c]][Math.round(v * 255)]));
  const t = extractToneFromPair(neutral, ref);
  for (const [c, k] of [[0, 'r'], [1, 'g'], [2, 'b']]) {
    let maxErr = 0;
    for (let i = 40; i <= 215; i++) maxErr = Math.max(maxErr, Math.abs(t.luts[c][i] - luts[k][i]));
    assert.ok(maxErr < 0.03, `canal ${k} erro ${maxErr}`);
  }
});

test('carta de cores recupera curva e matriz', () => {
  const lut = bakeCurves({ master: [[0, 0.03], [0.5, 0.52], [1, 0.96]] });
  const M = [1.1, -0.07, -0.03, -0.05, 1.1, -0.05, -0.02, -0.08, 1.1];
  const patches = COLORCHECKER_SRGB.map((p) => {
    const l = p.map((v) => srgbToLinear(v / 255));
    return [0, 1, 2].map((c) => lut['rgb'[c]][Math.round(Math.min(1, linearToSrgb(Math.max(0, M[c * 3] * l[0] + M[c * 3 + 1] * l[1] + M[c * 3 + 2] * l[2]))) * 255)]);
  });
  const img = makeImage(600, 400, (x, y) => patches[Math.floor(y / 100) * 6 + Math.floor(x / 100)]);
  const res = extractFromColorChecker(img);
  assert.ok(res.meanError < 4, `erro ${res.meanError}`);
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(res.matrix[i] - M[i]) < 0.06, `M[${i}] ${res.matrix[i]} vs ${M[i]}`);
});

test('grão: recupera rms e tamanho', () => {
  for (const cell of [1.5, 3]) {
    const G = { cellPx: cell, roughness: 0.5 };
    const amp = 0.04;
    const img = makeImage(512, 512, (x, y) => { const v = 0.5 + amp * grainField(x, y, G, 11.3); return [v, v, v]; });
    const res = extractGrain(img, { formatWidthMm: 36 });
    const pxPerMm = 512 / 36;
    assert.ok(Math.abs(res.grain.rms - amp) / amp < 0.2, `rms ${res.grain.rms} vs ${amp}`);
    assert.ok(Math.abs(res.grain.sizeMm * pxPerMm - cell) / cell < 0.25, `cell ${res.grain.sizeMm * pxPerMm} vs ${cell}`);
  }
});

test('vinheta: recupera stops em campo plano', () => {
  const W = 600, H = 400, rn = Math.hypot(1.5, 1) / 2;
  const s = 1 - Math.pow(2, -1.5);
  const img = makeImage(W, H, (x, y) => {
    const r = Math.hypot(((x + 0.5) / W - 0.5) * 1.5, (y + 0.5) / H - 0.5) / rn;
    const v = linearToSrgb(0.6 * (1 - s * Math.pow(r, 2.5)));
    return [v, v, v];
  });
  const res = extractVignette(img);
  assert.ok(Math.abs(res.vignette.stops - 1.5) < 0.2, `stops ${res.vignette.stops}`);
});

test('aberração cromática: detecta escala dos canais', () => {
  const W = 800, H = 600, ca = 0.002;
  const pattern = (x, y) => 0.5 + 0.35 * Math.tanh(3 * Math.sin(x / 7.3) * Math.sin(y / 7.3));
  const img = makeImage(W, H, (x, y) => {
    const cx = x + 0.5 - W / 2, cy = y + 0.5 - H / 2;
    return [pattern(W / 2 + cx * (1 + ca), H / 2 + cy * (1 + ca)), pattern(x + 0.5, y + 0.5), pattern(W / 2 + cx * (1 - ca), H / 2 + cy * (1 - ca))];
  });
  const res = extractChromaticAberration(img);
  assert.ok(Math.abs(res.lateral - ca) < 0.0005, `ca ${res.lateral}`);
});

test('perfil gerado é válido para o motor', () => {
  const W = 200, H = 150;
  const neutral = makeImage(W, H, (x, y) => scene(x, y, W, H));
  const { profile } = extractFilmProfile({ mode: 'pair', reference: neutral, neutral, meta: { name: 'Teste', iso: 200 } });
  assert.deepEqual(validateProfile(profile), []);
});
