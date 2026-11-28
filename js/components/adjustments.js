import { h, slider, toggle, segmented, fstop } from './ui.js';
import { lensFocal } from '../engine/params.js';

const FSTOPS = [0.95, 1, 1.2, 1.4, 1.8, 2, 2.3, 2.8, 3.5, 4, 5.6, 8, 11, 16, 22];
const CINE_ASPECTS = [1.33, 1.43, 1.66, 1.78, 1.85, 2.0, 2.2, 2.39];

export function renderAdjustments(el, { store, catalog, onLive, getInfo }) {
  const st = store.get();
  const s = st.settings;
  const body = catalog.body(st.bodyId);
  const lens = catalog.lens(st.lensId);
  const film = catalog.film(st.filmId);
  const set = (patch) => store.setSettings(patch);
  const live = (patch) => onLive(patch); // atualização contínua durante o arraste
  const nodes = [];

  if (lens) {
    const stops = FSTOPS.filter((f) => f >= lens.maxAperture - 0.01);
    if (!stops.length || stops[0] > lens.maxAperture) stops.unshift(lens.maxAperture);
    const cur = s.aperture ?? lens.maxAperture;
    let idx = stops.findIndex((f) => f >= cur - 0.01); if (idx < 0) idx = 0;
    nodes.push(slider({
      label: 'Abertura', min: 0, max: stops.length - 1, step: 1, value: idx,
      format: (i) => fstop(stops[i]),
      onInput: (i) => live({ aperture: stops[i] }), onChange: (i) => set({ aperture: stops[i] }),
    }));
    if (lens.focalRange) {
      nodes.push(slider({
        label: 'Distância focal', min: lens.focalRange[0], max: lens.focalRange[1], step: 1, value: lensFocal(lens, s),
        format: (v) => `${v} mm`, onInput: (v) => live({ focal: v }), onChange: (v) => set({ focal: v }),
      }));
    }
  }

  nodes.push(slider({
    label: 'Exposição', min: -2, max: 2, step: 0.1, value: s.exposure,
    format: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' EV', onInput: (v) => live({ exposure: v }), onChange: (v) => set({ exposure: v }),
  }));

  if (body?.isoRange && !film) {
    const isos = [];
    for (let i = body.isoRange[0]; i <= body.isoRange[1]; i *= 2) isos.push(Math.round(i));
    const cur = s.iso || body.baseIso || isos[0];
    let idx = isos.findIndex((v) => v >= cur); if (idx < 0) idx = 0;
    nodes.push(slider({
      label: 'ISO do sensor', min: 0, max: isos.length - 1, step: 1, value: idx,
      format: (i) => `ISO ${isos[i]}`, onInput: (i) => live({ iso: isos[i] }), onChange: (i) => set({ iso: isos[i] }),
    }));
  }

  if (film) {
    nodes.push(slider({
      label: `Push/Pull (ISO ${film.iso})`, min: -2, max: 2, step: 1, value: s.push,
      format: (v) => (v === 0 ? 'normal' : `${v > 0 ? 'push +' : 'pull '}${v} · ISO ${Math.round(film.iso * 2 ** v)}`),
      onInput: (v) => live({ push: v }), onChange: (v) => set({ push: v }),
    }));
  }

  nodes.push(slider({
    label: film ? 'Intensidade do filme' : 'Intensidade da cor', min: 0, max: 100, step: 1, value: Math.round(s.intensity * 100),
    format: (v) => `${v}%`, onInput: (v) => live({ intensity: v / 100 }), onChange: (v) => set({ intensity: v / 100 }),
  }));

  nodes.push(slider({
    label: 'Desfoque simulado (bokeh)', min: 0, max: 100, step: 1, value: Math.round(s.bokeh * 100),
    format: (v) => (v ? `${v}%` : 'desligado'), onInput: (v) => live({ bokeh: v / 100 }), onChange: (v) => set({ bokeh: v / 100 }),
  }));
  nodes.push(h('p', { class: 'hint' }, 'Toque na foto para definir o ponto de foco. Sem mapa de profundidade, o desfoque cresce radialmente a partir do foco.'));

  if (body?.cameraType === 'cinema') {
    const opts = [{ value: 'auto', label: 'Auto' }, ...CINE_ASPECTS.map((a) => ({ value: a, label: a.toFixed(2) }))];
    nodes.push(h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Proporção de tela'),
      segmented(opts, s.aspect, (v) => set({ aspect: v }))));
  }

  nodes.push(toggle({ label: 'Simular campo de visão', hint: 'recorta conforme a focal equivalente (ref.: celular 26 mm)', checked: s.simulateFov, onChange: (v) => set({ simulateFov: v }) }));
  if (film) nodes.push(toggle({ label: 'Granulação', checked: s.grain, onChange: (v) => set({ grain: v }) }));

  const info = getInfo?.();
  if (info) nodes.push(h('p', { class: 'hint info' }, info));
  nodes.push(h('button', { type: 'button', class: 'btn ghost', onclick: () => store.setSettings({ aperture: null, focal: null, exposure: 0, push: 0, intensity: 1, iso: null, aspect: 'auto', bokeh: 0.3, grain: true, simulateFov: true }) }, 'Restaurar ajustes'));
  el.replaceChildren(h('div', { class: 'adjust' }, nodes));
}
