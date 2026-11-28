// Helpers de UI sem framework.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Lista de cartões selecionáveis (rolagem vertical, alvos grandes). */
export function cardList(items, { selected, onSelect, render, groupBy } = {}) {
  const wrap = h('div', { class: 'cards', role: 'listbox' });
  let lastGroup = null;
  for (const it of items) {
    const g = groupBy ? groupBy(it) : null;
    if (g && g !== lastGroup) { wrap.append(h('div', { class: 'group-title' }, g)); lastGroup = g; }
    const isSel = it.id === selected;
    const card = h('button', {
      class: 'card' + (isSel ? ' selected' : ''), role: 'option', 'aria-selected': isSel ? 'true' : 'false', type: 'button',
      onclick: () => onSelect(it),
    }, render(it));
    wrap.append(card);
  }
  return wrap;
}

export function chip(text, cls = '') { return h('span', { class: 'chip ' + cls }, text); }

export function calibrationChip(p) {
  const c = p?.calibration;
  if (!c) return chip('sem calibração', 'warn');
  const m = {
    'manual-estimate': 'estimado', 'geometry-only': 'geometria', 'pair-histogram': 'extraído (par)',
    colorchecker: 'extraído (carta)', 'single-image': 'extraído (estimativa)', 'extracted-lens': 'extraído',
  }[c.method] || c.method;
  const conf = Math.round((c.confidence ?? 0) * 100);
  return chip(`${m} · ${conf}%`, conf >= 60 ? 'ok' : conf >= 30 ? 'mid' : 'warn');
}

export function slider({ label, min, max, step, value, format = (v) => v, onInput, onChange }) {
  const out = h('output', {}, format(value));
  const input = h('input', { type: 'range', min, max, step, value });
  input.addEventListener('input', () => { out.textContent = format(Number(input.value)); onInput?.(Number(input.value)); });
  input.addEventListener('change', () => onChange?.(Number(input.value)));
  return h('label', { class: 'slider' }, h('span', { class: 'slider-head' }, h('span', {}, label), out), input);
}

export function toggle({ label, checked, onChange, hint }) {
  const input = h('input', { type: 'checkbox', role: 'switch' });
  input.checked = !!checked;
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'toggle' }, h('span', {}, label, hint ? h('small', {}, hint) : null), input);
}

export function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'segmented', role: 'radiogroup' });
  for (const o of options) {
    wrap.append(h('button', {
      type: 'button', class: String(o.value) === String(value) ? 'on' : '', role: 'radio',
      'aria-checked': String(o.value) === String(value) ? 'true' : 'false', onclick: () => onChange(o.value),
    }, o.label));
  }
  return wrap;
}

let toastTimer = 0;
export function toast(msg, ms = 2600) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function fstop(n) { return 'f/' + (Math.round(n * 10) / 10).toString().replace(/\.0$/, ''); }

/**
 * Imagem do equipamento: foto real (com crédito) quando existe em
 * assets/equipment/credits.json; senão, ilustração gerada a partir do perfil.
 */
export function equipmentImage(profile, catalog, art, { size = 'thumb' } = {}) {
  const photo = catalog.photo(profile.id) || (profile.image?.src ? profile.image : null);
  const fig = h('figure', { class: `equip ${size}` + (photo ? ' photo' : ' art') });
  const drawArt = () => { fig.classList.remove('photo'); fig.classList.add('art'); fig.innerHTML = art(profile); fig.title = 'Ilustração esquemática'; };
  if (photo) {
    const img = h('img', { src: photo.src, alt: profile.name, loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', drawArt, { once: true });
    fig.append(img);
    fig.title = `Foto: ${photo.author} · ${photo.license}`;
  } else drawArt();
  return fig;
}

export function photoCredit(profile, catalog) {
  const p = catalog.photo(profile.id) || profile.image;
  if (!p?.author) return h('small', { class: 'credit' }, 'Ilustração esquemática (sem foto disponível)');
  return h('small', { class: 'credit' }, 'Foto: ', p.source ? h('a', { href: p.source, target: '_blank', rel: 'noopener' }, p.author) : p.author, ` · ${p.license}`);
}

/** Destaque do item selecionado no topo do painel. */
export function hero(profile, catalog, art, subtitle) {
  if (!profile) return null;
  return h('div', { class: 'hero' }, equipmentImage(profile, catalog, art, { size: 'large' }),
    h('div', { class: 'hero-text' }, h('strong', {}, profile.name), subtitle ? h('small', {}, subtitle) : null, photoCredit(profile, catalog)));
}
