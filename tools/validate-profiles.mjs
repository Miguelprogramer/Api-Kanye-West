#!/usr/bin/env node
// Valida todos os perfis listados em profiles/index.json.
import fs from 'node:fs';
import { validateProfile } from '../js/profiles/schema.js';

const base = new URL('../profiles/', import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, base)));
const idx = read('index.json');
const all = [...read(idx.bodies).items, ...read(idx.lenses).items, ...idx.films.map(read)];
let bad = 0;
for (const p of all) {
  const errs = validateProfile(p);
  if (errs.length) { bad++; console.error(`✗ ${p.id}: ${errs.join('; ')}`); }
}
const ids = all.map((p) => p.id);
const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dup.length) { bad++; console.error('IDs duplicados:', dup.join(', ')); }
console.log(bad ? `${bad} problema(s)` : `✓ ${all.length} perfis válidos`);
process.exit(bad ? 1 : 0);
