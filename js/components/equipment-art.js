// Ilustrações vetoriais geradas a partir dos dados de cada perfil (formato do
// corpo, focal, abertura, tipo de lente). Usadas quando não há foto real em
// assets/equipment/. São ilustrações esquemáticas, não fotos do produto.

const CHROME = new Set(['leica-m6', 'canon-ae1p', 'pentax-k1000', 'olympus-om1', 'contax-t2']);
const ACCENT = { Canon: '#c8102e', Sony: '#e87722', Nikon: '#f2c200', RED: '#d0021b', ARRI: '#5b7fa6', Blackmagic: '#9aa3ad', Panavision: '#c9a227', Hasselblad: '#b5b5b5' };

const metal = (chrome) => (chrome ? ['#d9d9d6', '#a9a9a4'] : ['#2b2b2e', '#1b1b1d']);

function svg(inner, label) {
  return `<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>${inner}</svg>`;
}

function bodyStyle(b) {
  const id = b.id;
  if (b.cameraType === 'cinema') return b.sensorType === 'film' ? (id.includes('imax') ? 'cine-film-big' : 'cine-film') : 'cine-digital';
  if (id === 'contax-t2') return 'compact';
  if (id.startsWith('hasselblad')) return 'box6x6';
  if (id.startsWith('mamiya') || id === 'pentax-67') return 'mf-slr';
  if (id.startsWith('leica')) return 'rangefinder';
  if (b.cameraType === 'film') return 'slr';
  if (/a6400|fx30|fx3/.test(id)) return 'flat';
  if (/5div|d850/.test(id)) return 'dslr';
  return 'mirrorless';
}

export function bodyArt(b) {
  const [m1, m2] = metal(CHROME.has(b.id));
  const acc = ACCENT[b.brand] || '#777';
  const lens = (x, y, r, l = 14) => `<rect x="${x - r}" y="${y}" width="${2 * r}" height="${l}" rx="2" fill="#141416"/><ellipse cx="${x}" cy="${y + l}" rx="${r}" ry="${r * 0.28}" fill="#0c0c0e" stroke="#3a3a40"/>`;
  const front = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#111" stroke="#444" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="#1d2a3a"/><circle cx="${x - r * 0.25}" cy="${y - r * 0.25}" r="${r * 0.18}" fill="#8fb3d9" opacity=".55"/>`;
  let s = '';
  switch (bodyStyle(b)) {
    case 'rangefinder':
      s = `<rect x="14" y="22" width="92" height="40" rx="7" fill="${m1}"/><rect x="14" y="22" width="92" height="12" rx="6" fill="${m2}"/>
        <rect x="18" y="34" width="84" height="28" rx="4" fill="#1a1a1a"/>
        <rect x="22" y="25" width="14" height="7" rx="1" fill="#2c3b4a"/><rect x="82" y="25" width="12" height="7" rx="1" fill="#2c3b4a"/><rect x="62" y="25" width="7" height="7" fill="#dcdcdc"/>
        <circle cx="96" cy="19" r="4" fill="${m2}"/>${front(58, 48, 13)}`;
      break;
    case 'compact':
      s = `<rect x="18" y="22" width="84" height="40" rx="12" fill="${m1}"/><rect x="18" y="22" width="84" height="40" rx="12" fill="url(#g)"/>
        <rect x="24" y="27" width="12" height="7" rx="2" fill="#2c3b4a"/><rect x="84" y="27" width="10" height="6" rx="2" fill="#eee"/>${front(62, 46, 13)}`;
      break;
    case 'box6x6':
      s = `<rect x="34" y="20" width="52" height="48" rx="3" fill="${m1}"/><rect x="34" y="12" width="52" height="10" rx="2" fill="#1a1a1a"/>
        <rect x="80" y="26" width="10" height="36" rx="2" fill="${m2}"/><circle cx="85" cy="44" r="6" fill="#333"/>${front(56, 46, 16)}`;
      break;
    case 'mf-slr':
      s = `<rect x="18" y="26" width="84" height="42" rx="5" fill="${m1}"/><path d="M42 26 L50 10 H74 L82 26Z" fill="${m2}"/>
        <rect x="12" y="30" width="10" height="34" rx="3" fill="#222"/>${front(62, 48, 17)}`;
      break;
    case 'slr':
      s = `<rect x="12" y="28" width="96" height="36" rx="6" fill="${m1}"/><path d="M46 28 L52 12 H70 L76 28Z" fill="${m2}"/>
        <rect x="12" y="40" width="96" height="24" rx="5" fill="#1b1b1b"/><circle cx="92" cy="24" r="5" fill="${m2}"/><circle cx="26" cy="24" r="4" fill="${m2}"/>${front(61, 48, 14)}`;
      break;
    case 'dslr':
      s = `<path d="M10 30 Q10 24 18 24 H44 L50 10 H72 L78 24 H102 Q110 24 110 32 V64 Q110 70 102 70 H18 Q10 70 10 62Z" fill="${m1}"/>
        <path d="M86 24 H102 Q110 24 110 32 V64 Q110 70 102 70 H90 Q84 50 86 24Z" fill="#141414"/><circle cx="100" cy="30" r="2" fill="${acc}"/>${front(60, 48, 17)}`;
      break;
    case 'flat':
      s = `<path d="M12 26 H106 Q110 26 110 30 V62 Q110 66 106 66 H16 Q12 66 12 62Z" fill="${m1}"/><path d="M86 26 H106 Q110 26 110 30 V62 Q110 66 106 66 H92 Q86 48 86 26Z" fill="#141414"/>
        <rect x="16" y="20" width="22" height="8" rx="2" fill="${m2}"/><circle cx="100" cy="23" r="3" fill="${acc}"/>${front(56, 46, 16)}`;
      break;
    case 'mirrorless':
      s = `<path d="M12 30 Q12 26 16 26 H46 L52 14 H68 L74 26 H104 Q110 26 110 32 V62 Q110 66 106 66 H16 Q12 66 12 62Z" fill="${m1}"/>
        <path d="M88 26 H104 Q110 26 110 32 V62 Q110 66 106 66 H94 Q87 48 88 26Z" fill="#141414"/><circle cx="100" cy="30" r="2" fill="${acc}"/>${front(60, 46, 16)}`;
      break;
    case 'cine-digital':
      s = `<rect x="22" y="26" width="72" height="42" rx="4" fill="${m1}"/><rect x="22" y="26" width="72" height="42" rx="4" fill="url(#g)"/>
        <rect x="34" y="14" width="44" height="6" rx="3" fill="#333"/><rect x="38" y="18" width="4" height="9" fill="#333"/><rect x="70" y="18" width="4" height="9" fill="#333"/>
        <rect x="74" y="30" width="16" height="10" rx="1" fill="#0f1720"/><rect x="26" y="60" width="64" height="4" fill="${acc}" opacity=".8"/>
        <rect x="94" y="34" width="10" height="28" rx="2" fill="#222"/><rect x="6" y="38" width="18" height="18" rx="2" fill="#151515"/><ellipse cx="6" cy="47" rx="3" ry="9" fill="#0c0c0e" stroke="#3a3a40"/>`;
      break;
    case 'cine-film':
    case 'cine-film-big': {
      const big = bodyStyle(b) === 'cine-film-big';
      const r = big ? 15 : 12;
      s = `<circle cx="${60 - r}" cy="${24 - (big ? 4 : 0)}" r="${r}" fill="${m2}"/><circle cx="${60 + r}" cy="${24 - (big ? 4 : 0)}" r="${r}" fill="${m2}"/>
        <rect x="28" y="30" width="68" height="38" rx="4" fill="${m1}"/><rect x="28" y="30" width="68" height="38" rx="4" fill="url(#g)"/>
        <rect x="96" y="40" width="14" height="6" rx="2" fill="#333"/><rect x="104" y="36" width="8" height="14" rx="3" fill="#222"/>
        <rect x="8" y="40" width="22" height="20" rx="2" fill="#151515"/><ellipse cx="8" cy="50" rx="3" ry="10" fill="#0c0c0e" stroke="#3a3a40"/><rect x="30" y="62" width="64" height="3" fill="${acc}" opacity=".8"/>`;
      break;
    }
    default:
      s = lens(60, 30, 10);
  }
  return svg(s, `Ilustração: ${b.name}`);
}

export function lensArt(l) {
  const focal = Array.isArray(l.focalRange) ? (l.focalRange[0] + l.focalRange[1]) / 2 : l.focal || 50;
  const cine = (l.lensFormat || []).includes('cine');
  const vintage = /helios|fd |ai-s|takumar|pré-asph|c\/y|super speed|k35/i.test(l.name);
  const chrome = /helios|takumar|pré-asph/i.test(l.name);
  const fisheye = (l.distortion?.k1 || 0) < -0.2;
  // comprimento ~ log da focal; diâmetro ~ pupila de entrada (focal/abertura)
  let len = Math.min(92, Math.max(26, 18 + Math.log2(focal) * 11 + (Array.isArray(l.focalRange) ? 14 : 0)));
  if (cine) len = Math.max(len, 58);
  const pupil = focal / (l.maxAperture || 2);
  let d = Math.min(56, Math.max(30, 22 + pupil * 0.55));
  if (cine) d = Math.max(d, 48);
  if (l.anamorphic) { d = 56; len = Math.max(len, 76); }
  const x0 = 60 - len / 2, y0 = 40 - d / 2;
  const [m1, m2] = metal(chrome);
  const mount = `<rect x="${x0 - 6}" y="${40 - d * 0.36}" width="7" height="${d * 0.72}" rx="1" fill="#8d8d8d"/>`;
  let body = `<rect x="${x0}" y="${y0}" width="${len}" height="${d}" rx="3" fill="${m1}"/><rect x="${x0}" y="${y0}" width="${len}" height="${d}" rx="3" fill="url(#g)"/>`;
  // anéis
  const ring = (fx, w, col = m2, knurl = false, gear = false) => {
    let r = `<rect x="${x0 + len * fx}" y="${y0 - (gear ? 2 : 0)}" width="${w}" height="${d + (gear ? 4 : 0)}" rx="1.5" fill="${col}"/>`;
    if (knurl || gear) for (let i = 0; i < w; i += 2) r += `<rect x="${x0 + len * fx + i}" y="${y0 - (gear ? 2 : 0)}" width="1" height="${d + (gear ? 4 : 0)}" fill="#000" opacity=".35"/>`;
    return r;
  };
  if (cine) body += ring(0.18, 9, '#3a3a3e', false, true) + ring(0.5, 9, '#3a3a3e', false, true) + `<rect x="${x0 + len - 3}" y="${y0 - 3}" width="4" height="${d + 6}" rx="1" fill="#2a2a2e"/>`;
  else if (Array.isArray(l.focalRange)) body += ring(0.2, Math.max(8, len * 0.22), '#1f1f22', true) + ring(0.58, Math.max(8, len * 0.22), '#1f1f22', true);
  else body += ring(0.45, Math.max(8, len * 0.3), vintage ? m2 : '#1f1f22', true);
  if (vintage && !cine) body += `<rect x="${x0 + len * 0.12}" y="${y0}" width="${len * 0.18}" height="${d}" fill="${m2}"/>`
    + Array.from({ length: 5 }, (_, i) => `<rect x="${x0 + len * 0.13 + i * len * 0.035}" y="${y0 + 2}" width=".8" height="3" fill="#ddd"/>`).join('');
  // detalhes por marca/linha (cores genéricas, sem logotipos)
  if (/L USM|L II|L$|f\/1\.2L/.test(l.name) && l.brand === 'Canon') body += `<rect x="${x0 + len - 7}" y="${y0}" width="2.5" height="${d}" fill="#c8102e"/>`;
  if (/GM/.test(l.name)) body += `<rect x="${x0 + len * 0.82}" y="${y0 + 3}" width="6" height="3" rx="1" fill="#e87722"/>`;
  if (/ S$| S |Z /.test(l.name) && l.brand === 'Nikon') body += `<rect x="${x0 + len - 6}" y="${y0}" width="1.5" height="${d}" fill="#c9a227"/>`;
  if (/Zeiss/.test(l.brand)) body += `<circle cx="${x0 + len * 0.85}" cy="${y0 + 5}" r="2" fill="#2f6fd6"/>`;
  if (/Art/.test(l.name)) body += `<rect x="${x0 + len * 0.84}" y="${y0 + 3}" width="5" height="3" fill="#bbb"/>`;
  // elemento frontal
  const fx = x0 + len;
  let frontEl;
  if (fisheye) frontEl = `<path d="M${fx} ${y0 + 4} Q${fx + 18} 40 ${fx} ${y0 + d - 4}Z" fill="#1d2a3a" stroke="#555"/><path d="M${fx} ${y0 - 2} l6 6 v${d - 8} l-6 6Z" fill="#222"/>`;
  else if (l.anamorphic) frontEl = `<ellipse cx="${fx + 1}" cy="40" rx="3" ry="${d / 2 - 3}" fill="#1d2a3a" stroke="#555"/><rect x="${fx - 10}" y="${y0 + 6}" width="2" height="${d - 12}" fill="#6a8fd6" opacity=".7"/>`;
  else frontEl = `<ellipse cx="${fx}" cy="40" rx="3" ry="${d / 2 - 2}" fill="#1d2a3a" stroke="#555"/><ellipse cx="${fx - 0.5}" cy="${40 - d * 0.18}" rx="1" ry="${d * 0.1}" fill="#8fb3d9" opacity=".5"/>`;
  return svg(mount + body + frontEl, `Ilustração: ${l.name}`);
}
