#!/usr/bin/env node
// CLI do módulo de extração: gera um perfil JSON a partir de imagens de referência.
// Requer as dependências opcionais (npm install): pngjs e jpeg-js.
//
// Exemplos:
//   node tools/extract-profile.mjs film --mode pair --neutral digital.jpg --reference portra.jpg \
//        --name "Portra 400" --brand Kodak --iso 400 --out profiles/films/user-portra-400.json --register
//   node tools/extract-profile.mjs film --mode chart --reference carta.png --name "Gold 200" --iso 200
//   node tools/extract-profile.mjs film --mode single --reference exemplo.jpg --grain scan_full.jpg --width 36
//   node tools/extract-profile.mjs lens --flat parede.jpg --detail predio.jpg --name "Helios 44-2" --focal 58 --aperture 2
import fs from 'node:fs';
import path from 'node:path';
import { extractFilmProfile, extractLensProfile } from '../js/extraction/extractor.js';
import { validateProfile } from '../js/profiles/schema.js';

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[k] = true; else { out[k] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

async function decode(file) {
  const buf = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  try {
    if (ext === '.png') {
      const { PNG } = await import('pngjs');
      const png = PNG.sync.read(buf);
      return { width: png.width, height: png.height, data: png.data };
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      const jpeg = (await import('jpeg-js')).default;
      const img = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024 });
      return { width: img.width, height: img.height, data: img.data };
    }
  } catch (e) {
    if (e.code === 'ERR_MODULE_NOT_FOUND') {
      console.error('Instale as dependências opcionais: npm install');
      process.exit(2);
    }
    throw e;
  }
  throw new Error(`Formato não suportado: ${ext} (use PNG ou JPEG)`);
}

const HELP = `Uso:
  extract-profile film --mode pair|chart|single --reference IMG [--neutral IMG] [--grain IMG]
                  --name NOME [--brand MARCA] [--iso N] [--format photo|cinema] [--width MM]
                  [--bw] [--halation 0..1] [--out ARQUIVO.json] [--register]
  extract-profile lens [--flat IMG] [--detail IMG] --name NOME [--brand MARCA] [--focal MM]
                  [--aperture F] [--lens-format 135|120|cine] [--k1 N] [--out ARQUIVO.json] [--register]`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const kind = args._[0];
  if (!kind || args.help) { console.log(HELP); return; }
  let result;
  if (kind === 'film') {
    const mode = args.mode || 'single';
    if (!args.reference) throw new Error('--reference é obrigatório');
    const reference = await decode(args.reference);
    const neutral = args.neutral ? await decode(args.neutral) : null;
    const grainSample = args.grain ? await decode(args.grain) : null;
    result = extractFilmProfile({
      mode, reference, neutral, grainSample,
      sources: [args.reference, args.neutral, args.grain].filter(Boolean).map((f) => path.basename(f)),
      meta: {
        name: args.name, brand: args.brand, iso: Number(args.iso) || 400, format: args.format || 'photo',
        formatWidthMm: Number(args.width) || 36, monochrome: !!args.bw, halation: Number(args.halation) || 0,
      },
    });
  } else if (kind === 'lens') {
    const flatField = args.flat ? await decode(args.flat) : null;
    const detail = args.detail ? await decode(args.detail) : null;
    if (!flatField && !detail) throw new Error('Informe --flat e/ou --detail');
    result = extractLensProfile({
      flatField, detail,
      sources: [args.flat, args.detail].filter(Boolean).map((f) => path.basename(f)),
      meta: { name: args.name, brand: args.brand, focal: args.focal, maxAperture: args.aperture, lensFormat: args['lens-format'], k1: args.k1 },
    });
  } else throw new Error(`Tipo desconhecido: ${kind}\n${HELP}`);

  const { profile, report } = result;
  if (args.id) profile.id = args.id;
  const errs = validateProfile(profile);
  if (errs.length) throw new Error('Perfil gerado inválido: ' + errs.join('; '));
  for (const w of report.warnings) console.warn('⚠', w);
  console.error(`Confiança estimada: ${Math.round(profile.calibration.confidence * 100)}%`);
  const json = JSON.stringify(profile, null, 2) + '\n';
  if (!args.out) { process.stdout.write(json); return; }
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, json);
  console.error(`Perfil salvo em ${args.out}`);
  if (args.register) register(profile, args.out);
}

/** Adiciona o perfil ao catálogo (index.json para filmes, lenses.json para lentes). */
function register(profile, outFile) {
  const profilesDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'profiles');
  if (profile.kind === 'film') {
    const idxFile = path.join(profilesDir, 'index.json');
    const idx = JSON.parse(fs.readFileSync(idxFile));
    const rel = path.relative(profilesDir, path.resolve(outFile)).split(path.sep).join('/');
    if (rel.startsWith('..')) throw new Error('Para --register, salve o filme dentro de profiles/films/');
    if (!idx.films.includes(rel)) idx.films.push(rel);
    fs.writeFileSync(idxFile, JSON.stringify(idx, null, 2) + '\n');
    console.error('Registrado em profiles/index.json (o service worker lê o índice e fará o cache automaticamente).');
  } else {
    const lf = path.join(profilesDir, 'lenses.json');
    const lenses = JSON.parse(fs.readFileSync(lf));
    lenses.items = lenses.items.filter((l) => l.id !== profile.id);
    lenses.items.push(profile);
    fs.writeFileSync(lf, JSON.stringify(lenses, null, 2) + '\n');
    console.error('Lente adicionada a profiles/lenses.json');
  }
}

main().catch((e) => { console.error('Erro:', e.message); process.exit(1); });
