// Inicialização e orquestração da interface.
import { createStore } from './store.js';
import { Catalog } from './profiles/catalog.js';
import { normalizeSelection, rememberSelection } from './selection.js';
import { Preview } from './components/preview.js';
import { Capture } from './components/capture.js';
import { renderTypeSelector } from './components/type-selector.js';
import { renderBodySelector } from './components/body-selector.js';
import { renderLensSelector } from './components/lens-selector.js';
import { renderFilmSelector } from './components/film-selector.js';
import { renderAdjustments } from './components/adjustments.js';
import { createCalibrationView } from './components/calibration-view.js';
import { toast, fstop } from './components/ui.js';
import { CAMERA_TYPES } from './profiles/catalog.js';

const $ = (s) => document.querySelector(s);

async function main() {
  const store = createStore();
  const catalog = new Catalog();
  try { await catalog.load(); } catch (e) {
    $('#panel').textContent = 'Falha ao carregar perfis: ' + e.message;
    return;
  }

  const preview = new Preview({
    viewport: $('#viewport'), canvas: $('#preview'), original: $('#original'), focusRing: $('#focus'),
    onFocus: (focus) => store.setSettings({ focus }, { __skipPanel: true }),
  });
  $('#engine').textContent = preview.engineName;

  let liveOverride = null; // ajustes durante arraste (sem persistir)
  const selection = () => {
    const st = store.get();
    return {
      body: catalog.body(st.bodyId), lens: catalog.lens(st.lensId), film: catalog.film(st.filmId),
      settings: liveOverride ? { ...st.settings, ...liveOverride } : st.settings,
    };
  };

  const capture = new Capture({
    galleryInput: $('#file-gallery'), cameraInput: $('#file-camera'), video: $('#video'),
    onFile: async (f) => { try { await preview.setImageFile(f); refreshActions(); } catch (e) { toast('Não foi possível abrir a imagem.'); console.error(e); } },
    onLiveStart: (video) => { preview.update(selection()); preview.startLive(video); refreshActions(); },
    onLiveStop: () => { preview.stopLive(); refreshActions(); },
  });

  // ---------- painéis ----------
  const TABS = [
    { id: 'type', label: 'Tipo', render: renderTypeSelector },
    { id: 'body', label: 'Corpo', render: renderBodySelector },
    { id: 'lens', label: 'Lente', render: renderLensSelector },
    { id: 'film', label: 'Filme', render: renderFilmSelector },
    { id: 'adjust', label: 'Ajustes', render: renderAdjustments },
  ];
  const tabsEl = $('#tabs');
  const panel = $('#panel');
  const ctx = {
    store, catalog,
    onLive: (patch) => { liveOverride = { ...(liveOverride || {}), ...patch }; preview.update(selection(), { quality: 'low' }); },
    getInfo: () => {
      const P = preview.lastParams;
      if (!P) return null;
      return `Focal equivalente: ${Math.round(P.eqFocal)} mm (fator ${P.cropFactor.toFixed(2)}×) · recorte ${P.zoom.toFixed(2)}×`
        + (P.zoomClamped ? ' — limitado a 4× para preservar resolução' : '');
    },
  };

  function renderTabs() {
    const st = store.get();
    const body = catalog.body(st.bodyId);
    tabsEl.replaceChildren(...TABS.map((t) => {
      const disabled = t.id === 'film' && body?.cameraType === 'digital';
      const b = document.createElement('button');
      b.type = 'button'; b.role = 'tab';
      b.className = (st.tab === t.id ? 'on' : '') + (disabled ? ' disabled' : '');
      b.setAttribute('aria-selected', st.tab === t.id ? 'true' : 'false');
      b.innerHTML = `<span>${t.label}</span><small>${tabSummary(t.id, st)}</small>`;
      b.onclick = () => store.set({ tab: t.id });
      return b;
    }));
  }

  function tabSummary(id, st) {
    const body = catalog.body(st.bodyId), lens = catalog.lens(st.lensId), film = catalog.film(st.filmId);
    switch (id) {
      case 'type': return CAMERA_TYPES.find((t) => t.id === st.cameraType)?.label || '';
      case 'body': return body ? short(body.name) : '—';
      case 'lens': return lens ? `${lens.focalRange ? lens.focalRange.join('-') : lens.focal}mm` : '—';
      case 'film': return film ? short(film.name) : body?.cameraType === 'digital' ? 'n/a' : 'nenhum';
      case 'adjust': return fstop(st.settings.aperture ?? lens?.maxAperture ?? 2.8);
      default: return '';
    }
  }
  const short = (s) => (s.length > 14 ? s.slice(0, 13) + '…' : s);

  let lastTab = null;
  function renderPanel() {
    const t = TABS.find((x) => x.id === store.get().tab) || TABS[0];
    t.render(panel, ctx);
    if (t.id !== lastTab) { panel.scrollTop = 0; lastTab = t.id; }
  }

  function renderInfo() {
    const { body, lens, film } = selection();
    const st = store.get();
    const parts = [body?.name, lens ? `${lens.name.split(' ').slice(0, 3).join(' ')} ${fstop(st.settings.aperture ?? lens.maxAperture)}` : null,
      film ? `${film.brand} ${film.name}` : null].filter(Boolean);
    $('#infobar').textContent = parts.join(' · ');
  }

  function refreshActions() {
    $('#btn-save').disabled = !preview.source || capture.live;
    $('#shutter').classList.toggle('live', capture.live);
    $('#btn-flip').hidden = !capture.live;
    $('#btn-close-live').hidden = !capture.live;
  }

  // ---------- reação ao estado ----------
  let lastSel = '';
  function sync(state, patch = {}) {
    const norm = normalizeSelection(state, catalog);
    if (norm.bodyId !== state.bodyId || norm.lensId !== state.lensId || norm.filmId !== state.filmId) {
      store.set({ ...norm, lastByType: rememberSelection({ ...state, ...norm }) });
      return; // set() dispara sync de novo
    }
    const key = `${state.bodyId}|${state.lensId}|${state.filmId}`;
    if (key !== lastSel) { lastSel = key; store.set({ lastByType: rememberSelection(state) }); return; }
    liveOverride = null;
    preview.update(selection());
    renderTabs();
    renderInfo();
    if (!patch.__skipPanel) renderPanel();
  }
  store.subscribe(sync);
  sync(store.get(), { tab: true });

  // ---------- ações ----------
  $('#btn-gallery').onclick = () => capture.openGallery();
  $('#empty-gallery').onclick = () => capture.openGallery();
  $('#empty-native').onclick = () => capture.openNativeCamera();
  $('#empty-live').onclick = () => capture.startLive();
  $('#btn-flip').onclick = () => capture.flip();
  $('#btn-close-live').onclick = () => capture.stopLive();
  $('#shutter').onclick = async () => {
    if (!capture.live) { await capture.startLive(); return; }
    const blob = await capture.takePhoto(() => preview.captureFrame());
    capture.stopLive();
    if (blob) await preview.setImageFile(blob);
    refreshActions();
  };
  $('#btn-save').onclick = async () => {
    const btn = $('#btn-save');
    btn.disabled = true;
    toast('Renderizando em resolução total…');
    try {
      const blob = await preview.exportBlob();
      if (!blob) return;
      const { film, body } = selection();
      const name = `filmsim-${(film?.id || body?.id || 'foto')}-${Date.now()}.jpg`;
      const file = new File([blob], name, { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Simulação' }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Imagem salva.');
    } catch (e) { console.error(e); toast('Falha ao exportar.'); } finally { btn.disabled = false; }
  };

  // aviso de calibração
  const disc = $('#disclaimer');
  disc.hidden = !!store.get().disclaimerDismissed;
  $('#disclaimer-close').onclick = () => { disc.hidden = true; store.set({ disclaimerDismissed: true }); };
  $('#btn-about').onclick = () => $('#about').showModal();
  $('#about-close').onclick = () => $('#about').close();

  // calibração
  const calib = createCalibrationView($('#calibrate'), {
    catalog,
    onProfilesChanged: () => { catalog.mergeUser(); sync(store.get(), { tab: true }); },
    onUseProfile: (p) => {
      if (p.kind === 'film') {
        const type = p.format === 'cinema' ? 'cinema' : 'film';
        store.set({ cameraType: type, filmId: p.id, tab: 'film' });
      } else if (p.kind === 'lens') store.set({ lensId: p.id, tab: 'lens' });
    },
  });
  $('#btn-calibrate').onclick = () => calib.open();

  window.addEventListener('resize', () => preview.schedule());
  refreshActions();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  }
}

main();
