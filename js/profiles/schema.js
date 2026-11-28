// Validação leve dos perfis JSON (sem dependências). Puro: roda no Node também.

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(isNum);
const isPoints = (v) => Array.isArray(v) && v.length >= 2 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum));

function checkColor(c, errs, path) {
  if (c == null) return;
  if (typeof c !== 'object') { errs.push(`${path}: deve ser objeto`); return; }
  if (c.matrix !== undefined && !(Array.isArray(c.matrix) && c.matrix.length === 9 && c.matrix.every(isNum))) errs.push(`${path}.matrix: 9 números`);
  if (c.wbGain !== undefined && !isVec3(c.wbGain)) errs.push(`${path}.wbGain: [r,g,b]`);
  if (c.curves) {
    for (const k of Object.keys(c.curves)) {
      if (!['master', 'r', 'g', 'b'].includes(k)) errs.push(`${path}.curves.${k}: canal desconhecido`);
      else if (!isPoints(c.curves[k])) errs.push(`${path}.curves.${k}: lista de [x,y]`);
    }
  }
  if (c.saturation) for (const k of ['shadows', 'midtones', 'highlights']) {
    if (c.saturation[k] !== undefined && !isNum(c.saturation[k])) errs.push(`${path}.saturation.${k}: número`);
  }
  if (c.splitTone) for (const k of ['shadows', 'highlights']) {
    if (c.splitTone[k] !== undefined && !isVec3(c.splitTone[k])) errs.push(`${path}.splitTone.${k}: [r,g,b]`);
  }
}

export function validateProfile(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['perfil inválido'];
  if (!p.id || typeof p.id !== 'string') errs.push('id obrigatório (string)');
  if (!p.name) errs.push('name obrigatório');
  if (p.image !== undefined) {
    if (!p.image || typeof p.image.src !== 'string') errs.push('image.src: string');
    else if (!p.image.author || !p.image.license) errs.push('image: author e license obrigatórios (crédito da foto)');
  }
  switch (p.kind) {
    case 'film':
      if (!['photo', 'cinema'].includes(p.format)) errs.push('format: "photo" ou "cinema"');
      if (!isNum(p.iso)) errs.push('iso: número');
      checkColor(p.color, errs, 'color');
      if (p.grain) for (const k of ['factor', 'rms', 'sizeMm', 'roughness', 'chroma']) {
        if (p.grain[k] !== undefined && !isNum(p.grain[k])) errs.push(`grain.${k}: número`);
      }
      if (p.halation && p.halation.tint !== undefined && !isVec3(p.halation.tint)) errs.push('halation.tint: [r,g,b]');
      break;
    case 'lens':
      if (!isNum(p.maxAperture)) errs.push('maxAperture: número');
      if (!isNum(p.focal) && !(Array.isArray(p.focalRange) && p.focalRange.length === 2)) errs.push('focal ou focalRange');
      if (!Array.isArray(p.lensFormat)) errs.push('lensFormat: lista (ex.: ["135"])');
      break;
    case 'body':
      if (!['digital', 'film', 'cinema'].includes(p.cameraType)) errs.push('cameraType: digital | film | cinema');
      if (!p.sensor || !isNum(p.sensor.widthMm) || !isNum(p.sensor.heightMm)) errs.push('sensor.widthMm/heightMm');
      checkColor(p.color, errs, 'color');
      break;
    default:
      errs.push('kind: "film" | "lens" | "body"');
  }
  return errs;
}
