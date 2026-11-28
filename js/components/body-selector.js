import { h, cardList, chip, calibrationChip, equipmentImage, hero } from './ui.js';
import { bodyArt } from './equipment-art.js';

export function renderBodySelector(el, { store, catalog }) {
  const st = store.get();
  const bodies = catalog.bodiesFor(st.cameraType);
  const group = (b) => {
    if (b.cameraType === 'cinema') return b.sensorType === 'film' ? 'Cinema — película' : 'Cinema — digital';
    return b.brand;
  };
  const sorted = bodies.slice().sort((a, b) => group(a).localeCompare(group(b)));
  const sel = catalog.body(st.bodyId);
  el.replaceChildren(hero(sel, catalog, bodyArt, sel ? `${sel.brand} · ${sel.sensor.format}` : ''), cardList(sorted, {
    selected: st.bodyId,
    groupBy: group,
    onSelect: (b) => store.set({ bodyId: b.id }),
    render: (b) => [
      equipmentImage(b, catalog, bodyArt),
      h('span', { class: 'card-main' },
        h('strong', {}, b.name),
        h('small', {}, `${b.sensor.format} · ${b.sensor.widthMm}×${b.sensor.heightMm} mm · ${aspectLabel(b.aspect)}`),
        h('span', { class: 'chips' },
          b.fixedLens ? chip('lente fixa') : null,
          b.isoRange ? chip(`ISO ${b.isoRange[0]}–${b.isoRange[1]}`) : null,
          calibrationChip(b), b.user ? chip('meu perfil', 'ok') : null)),
    ],
  }));
}

export function aspectLabel(a) {
  const known = { 1: '1:1', 1.5: '3:2', 1.7778: '16:9', 1.85: '1.85:1', 2.39: '2.39:1', 1.43: '1.43:1 (IMAX)', 2.2: '2.20:1', 1.6667: '1.66:1' };
  return known[a] || `${(Math.round(a * 100) / 100)}:1`;
}
