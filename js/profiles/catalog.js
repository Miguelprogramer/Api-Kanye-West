// Carrega o catálogo de perfis JSON (profiles/index.json) e mescla os perfis
// do usuário. Fornece consultas filtradas por tipo de câmera.
import { validateProfile } from './schema.js';
import { listUserProfiles } from './user-store.js';

export const CAMERA_TYPES = [
  { id: 'cinema', label: 'Cinema', icon: '🎬', desc: 'Câmeras de cinema digitais e de película' },
  { id: 'film', label: 'Película', icon: '🎞️', desc: 'Câmeras fotográficas de filme' },
  { id: 'digital', label: 'Digital', icon: '📷', desc: 'Mirrorless e DSLR profissionais' },
];

export class Catalog {
  constructor() { this.bodies = []; this.lenses = []; this.films = []; this.errors = []; this.photos = {}; }

  async load(base = 'profiles/') {
    const index = await fetchJson(base + 'index.json');
    const [bodies, lenses, ...films] = await Promise.all([
      fetchJson(base + index.bodies),
      fetchJson(base + index.lenses),
      ...index.films.map((f) => fetchJson(base + f)),
    ]);
    this.bodies = this._accept(bodies.items);
    this.lenses = this._accept(lenses.items);
    this.films = this._accept(films);
    this.mergeUser();
    try { this.photos = (await fetchJson('assets/equipment/credits.json')).items || {}; } catch { this.photos = {}; }
    return this;
  }

  mergeUser() {
    const user = listUserProfiles();
    for (const kind of ['film', 'lens', 'body']) {
      const key = kind === 'film' ? 'films' : kind === 'lens' ? 'lenses' : 'bodies';
      this[key] = this[key].filter((p) => !p.user);
      this[key].push(...this._accept(user.filter((p) => p.kind === kind)));
    }
  }

  _accept(list) {
    const ok = [];
    for (const p of list) {
      const errs = validateProfile(p);
      if (errs.length) { this.errors.push({ id: p?.id, errs }); console.warn('Perfil inválido', p?.id, errs); }
      else ok.push(p);
    }
    return ok;
  }

  /** Foto real (com crédito) de um corpo/lente, se existir. */
  photo(id) {
    const p = this.photos[id];
    return p && p.file && p.license && p.author ? { ...p, src: 'assets/equipment/' + p.file } : null;
  }

  body(id) { return this.bodies.find((b) => b.id === id); }
  lens(id) { return this.lenses.find((l) => l.id === id); }
  film(id) { return this.films.find((f) => f.id === id); }

  bodiesFor(type) { return this.bodies.filter((b) => b.cameraType === type); }

  lensesFor(body) {
    if (!body) return [];
    if (body.fixedLens) return this.lenses.filter((l) => l.id === body.fixedLens);
    return this.lenses.filter((l) => l.lensFormat.includes(body.lensFormat)
      && !(l.apsOnly && !/APS/i.test(body.sensor?.format || '')));
  }

  /** Filmes disponíveis: só película/cinema. Cinema digital aceita "sem filme". */
  filmsFor(body) {
    if (!body || body.cameraType === 'digital') return [];
    const fmt = body.cameraType === 'cinema' ? 'cinema' : 'photo';
    return this.films.filter((f) => f.format === fmt);
  }

  filmRequired(body) {
    return body?.cameraType === 'film' || (body?.cameraType === 'cinema' && body?.sensorType === 'film');
  }
}

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falha ao carregar ${url}: ${r.status}`);
  return r.json();
}
