import { h, cardList, chip, calibrationChip, fstop, equipmentImage, hero } from './ui.js';
import { lensArt } from './equipment-art.js';

export function lensTags(l) {
  const tags = [];
  const k1 = l.distortion?.k1 || 0;
  if (k1 < -0.2) tags.push('olho de peixe');
  else if (k1 < -0.01) tags.push('distorção barril');
  else if (k1 > 0.003) tags.push('almofada');
  if ((l.vignette?.stops || 0) >= 1.5) tags.push(`vinheta ${l.vignette.stops} EV`);
  if ((l.chromaticAberration?.lateral || 0) >= 0.001) tags.push('aberração cromática');
  if ((l.bokeh?.softness || 0) >= 0.85) tags.push('bokeh suave');
  if ((l.bokeh?.swirl || 0) >= 0.3) tags.push('bokeh giratório');
  if ((l.rendering?.glow || 0) >= 0.1) tags.push('glow');
  if (l.anamorphic) tags.push(`anamórfica ${l.anamorphic.squeeze}×`);
  return tags;
}

export function renderLensSelector(el, { store, catalog }) {
  const st = store.get();
  const body = catalog.body(st.bodyId);
  const lenses = catalog.lensesFor(body);
  if (!lenses.length) { el.replaceChildren(h('p', { class: 'empty' }, 'Nenhuma lente compatível com este corpo.')); return; }
  const sel = catalog.lens(st.lensId);
  el.replaceChildren(
    hero(sel, catalog, lensArt, sel ? `${sel.brand} · ${sel.focalRange ? sel.focalRange.join('–') : sel.focal} mm · ${fstop(sel.maxAperture)}` : ''),
    body?.fixedLens ? h('p', { class: 'note' }, 'Este corpo tem lente fixa.') : null,
    cardList(lenses, {
      selected: st.lensId,
      groupBy: (l) => l.brand,
      onSelect: (l) => store.set({ lensId: l.id, settings: { ...store.get().settings, aperture: null, focal: null } }),
      render: (l) => [
        equipmentImage(l, catalog, lensArt),
        h('span', { class: 'card-main' },
          h('strong', {}, l.name),
          h('small', {}, `${l.focalRange ? l.focalRange.join('–') : l.focal} mm · ${fstop(l.maxAperture)}`),
          h('span', { class: 'chips' }, ...lensTags(l).map((t) => chip(t)), calibrationChip(l), l.user ? chip('meu perfil', 'ok') : null)),
      ],
    }),
  );
}
