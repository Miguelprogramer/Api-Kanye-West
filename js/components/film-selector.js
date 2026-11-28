import { h, cardList, chip, calibrationChip } from './ui.js';

const TYPE_LABEL = { 'color-negative': 'negativo cor', slide: 'cromo (slide)', bw: 'P&B', 'cinema-negative': 'negativo cine' };

export function renderFilmSelector(el, { store, catalog }) {
  const st = store.get();
  const body = catalog.body(st.bodyId);
  if (!body || body.cameraType === 'digital') {
    el.replaceChildren(h('p', { class: 'empty' }, 'Câmeras digitais não usam filme. A cor vem da ciência de cor do corpo selecionado.'));
    return;
  }
  const films = catalog.filmsFor(body);
  const items = catalog.filmRequired(body) ? films : [{ id: '__none', name: 'Sem filme (sensor digital)', none: true }, ...films];
  el.replaceChildren(cardList(items, {
    selected: st.filmId ?? '__none',
    groupBy: (f) => (f.none ? 'Sensor' : f.brand),
    onSelect: (f) => store.set({ filmId: f.none ? null : f.id }),
    render: (f) => f.none
      ? [h('span', { class: 'card-main' }, h('strong', {}, f.name), h('small', {}, 'Usa apenas a ciência de cor da câmera'))]
      : [h('span', { class: 'card-main' },
        h('strong', {}, `${f.brand} ${f.name}`),
        h('small', {}, `ISO ${f.iso} · ${TYPE_LABEL[f.type] || f.type}`),
        h('span', { class: 'chips' },
          chip(grainLabel(f)),
          (f.halation?.strength || 0) >= 0.2 ? chip('halation forte') : null,
          f.color?.monochrome ? chip('preto e branco') : null,
          calibrationChip(f), f.user ? chip('meu perfil', 'ok') : null))],
  }));
}

function grainLabel(f) {
  const x = (f.grain?.factor ?? 1) * Math.sqrt(f.iso / 100);
  return x < 1 ? 'grão finíssimo' : x < 1.8 ? 'grão fino' : x < 3 ? 'grão médio' : 'grão forte';
}
