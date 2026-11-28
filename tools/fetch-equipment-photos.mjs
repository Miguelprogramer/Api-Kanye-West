#!/usr/bin/env node
// Baixa fotos reais dos corpos e lentes do Wikimedia Commons, aceitando apenas
// licenças livres (CC0, domínio público, CC BY, CC BY-SA), e registra autor,
// licença e origem em assets/equipment/credits.json (exibidos no app).
//
// Uso:
//   node tools/fetch-equipment-photos.mjs              # todos sem foto
//   node tools/fetch-equipment-photos.mjs --only leica-m6,helios-44-2
//   node tools/fetch-equipment-photos.mjs --dry-run    # só mostra o que escolheria
//   node tools/fetch-equipment-photos.mjs --force      # refaz os que já têm foto
//
// A busca automática pode escolher a foto errada: revise o resultado (--dry-run)
// e fixe o arquivo certo em assets/equipment/sources.json quando necessário.
// Atrás de um proxy, rode com Node >= 24 e NODE_USE_ENV_PROXY=1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'assets/equipment');
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'FilmSim-equipment-fetcher/1.0 (open-source PWA; https://commons.wikimedia.org/wiki/Commons:API)';
const FREE = /^(cc0|public domain|pd|cc by(-sa)? ?\d?(\.\d)?)/i;
const WIDTH = 480;

const args = process.argv.slice(2);
const flag = (k) => args.includes('--' + k);
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const only = opt('only')?.split(',');

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f)));
const bodies = readJson('profiles/bodies.json').items;
const lenses = readJson('profiles/lenses.json').items;
const creditsFile = path.join(dir, 'credits.json');
const credits = JSON.parse(fs.readFileSync(creditsFile));
const sources = fs.existsSync(path.join(dir, 'sources.json')) ? readJson('assets/equipment/sources.json').items || {} : {};

/** Termo de busca a partir do perfil (remove anotações entre parênteses). */
function query(p) {
  if (p.photoQuery) return p.photoQuery;
  const name = p.name.replace(/\(.*?\)/g, '').replace(/[α]/g, 'Alpha ').trim();
  const brand = name.toLowerCase().startsWith(p.brand.toLowerCase()) ? '' : p.brand + ' ';
  return `${brand}${name}`;
}

async function api(params) {
  const url = API + '?' + new URLSearchParams({ format: 'json', origin: '*', ...params });
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

async function candidates(p) {
  if (sources[p.id]) return [sources[p.id]];
  const res = await api({ action: 'query', list: 'search', srsearch: `${query(p)} filetype:bitmap`, srnamespace: '6', srlimit: '8' });
  return (res.query?.search || []).map((s) => s.title);
}

async function info(title) {
  const res = await api({ action: 'query', titles: title, prop: 'imageinfo', iiprop: 'url|extmetadata|mime', iiurlwidth: String(WIDTH) });
  const page = Object.values(res.query?.pages || {})[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const md = ii.extmetadata || {};
  return {
    title, thumb: ii.thumburl || ii.url, mime: ii.mime, source: ii.descriptionurl,
    author: strip(md.Artist?.value) || 'desconhecido', license: strip(md.LicenseShortName?.value), licenseUrl: md.LicenseUrl?.value || '',
  };
}

async function main() {
  const all = [...bodies, ...lenses].filter((p) => !only || only.includes(p.id));
  let ok = 0, miss = 0;
  for (const p of all) {
    if (credits.items[p.id] && !flag('force')) continue;
    try {
      let chosen = null;
      for (const t of await candidates(p)) {
        const i = await info(t);
        if (i && /jpe?g|png|webp/.test(i.mime) && FREE.test(i.license)) { chosen = i; break; }
      }
      if (!chosen) { miss++; console.log(`✗ ${p.id}: nenhuma foto com licença livre para "${query(p)}"`); continue; }
      console.log(`✓ ${p.id}: ${chosen.title} — ${chosen.author} (${chosen.license})`);
      if (flag('dry-run')) continue;
      const r = await fetch(chosen.thumb, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error(`download HTTP ${r.status}`);
      const ext = chosen.mime.includes('png') ? 'png' : chosen.mime.includes('webp') ? 'webp' : 'jpg';
      const file = `${p.id}.${ext}`;
      fs.writeFileSync(path.join(dir, file), Buffer.from(await r.arrayBuffer()));
      credits.items[p.id] = { file, author: chosen.author, license: chosen.license, licenseUrl: chosen.licenseUrl, source: chosen.source, title: chosen.title };
      fs.writeFileSync(creditsFile, JSON.stringify(credits, null, 2) + '\n');
      ok++;
      await new Promise((res) => setTimeout(res, 300)); // gentil com a API
    } catch (e) {
      miss++;
      console.log(`! ${p.id}: ${e.message}`);
    }
  }
  console.log(`\n${ok} foto(s) baixada(s), ${miss} sem foto. Revise as imagens em assets/equipment/ antes de publicar.`);
}

main();
