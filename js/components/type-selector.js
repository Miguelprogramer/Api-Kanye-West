import { h, cardList } from './ui.js';
import { CAMERA_TYPES } from '../profiles/catalog.js';

export function renderTypeSelector(el, { store, catalog }) {
  const st = store.get();
  el.replaceChildren(cardList(CAMERA_TYPES, {
    selected: st.cameraType,
    onSelect: (t) => { store.set({ cameraType: t.id, bodyId: null, lensId: null, filmId: undefined }); store.set({ tab: 'body' }); },
    render: (t) => [
      h('span', { class: 'card-icon', 'aria-hidden': 'true' }, t.icon),
      h('span', { class: 'card-main' }, h('strong', {}, t.label), h('small', {}, t.desc),
        h('small', { class: 'muted' }, `${catalog.bodiesFor(t.id).length} corpos`)),
    ],
  }));
}
