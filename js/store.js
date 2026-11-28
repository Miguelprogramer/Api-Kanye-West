// Estado global simples com pub/sub e persistência em localStorage.
import { DEFAULT_SETTINGS } from './engine/params.js';

const KEY = 'csim.state.v1';

const initial = {
  cameraType: 'film',
  bodyId: null,
  lensId: null,
  filmId: null,
  lastByType: {},            // { film: {bodyId, lensId, filmId}, ... }
  settings: { ...DEFAULT_SETTINGS },
  tab: 'type',
  disclaimerDismissed: false,
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) return { ...initial, ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings } };
  } catch { /* ignore */ }
  return structuredClone(initial);
}

export function createStore() {
  let state = load();
  const subs = new Set();
  let saveTimer = 0;
  return {
    get: () => state,
    set(patch) {
      const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => !k.startsWith('__')));
      state = { ...state, ...clean };
      if (patch.settings) state.settings = { ...state.settings };
      subs.forEach((fn) => fn(state, patch));
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* cota */ } }, 300);
    },
    setSettings(patch, flags = {}) { this.set({ settings: { ...state.settings, ...patch }, ...flags }); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
