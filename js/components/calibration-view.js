// Tela "Calibrar perfil": interface do módulo de extração.
import { h, segmented, toast, calibrationChip } from './ui.js';
import { loadBitmap } from './preview.js';
import { extractFilmProfile, extractLensProfile, MODES } from '../extraction/extractor.js';
import { validateProfile } from '../profiles/schema.js';
import { saveUserProfile, listUserProfiles, deleteUserProfile } from '../profiles/user-store.js';

const FORMAT_WIDTHS = [
  { value: 36, label: '35mm (36 mm)' }, { value: 56, label: '6×6 (56 mm)' }, { value: 70, label: '6×7 (70 mm)' },
  { value: 24.89, label: 'Super 35 (24,9 mm)' }, { value: 12.52, label: 'Super 16 (12,5 mm)' },
];

export function createCalibrationView(root, { catalog, onProfilesChanged, onUseProfile }) {
  const state = { kind: 'film', mode: 'pair', files: {}, result: null };

  const render = () => {
    root.replaceChildren(
      h('header', { class: 'screen-head' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voltar', onclick: () => close() }, '←'),
        h('h2', {}, 'Calibrar perfil')),
      h('div', { class: 'screen-body' },
        h('p', { class: 'notice' }, 'Os perfis são calibrados a partir das amostras que você fornecer. O resultado é uma aproximação e pode não ser idêntico ao filme, lente ou câmera original — a fidelidade depende da qualidade das imagens de referência.'),
        segmented([{ value: 'film', label: 'Filme' }, { value: 'lens', label: 'Lente' }, { value: 'mine', label: 'Meus perfis' }], state.kind,
          (v) => { state.kind = v; state.result = null; render(); }),
        state.kind === 'film' ? filmForm() : state.kind === 'lens' ? lensForm() : myProfiles(),
        state.result ? resultView() : null),
    );
  };

  const fileField = (key, label, hint) => {
    const name = state.files[key]?.name;
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
    input.addEventListener('change', () => { const f = input.files?.[0]; if (f) { state.files[key] = f; render(); } });
    return h('div', { class: 'file-field' },
      h('span', { class: 'field-label' }, label), hint ? h('small', {}, hint) : null,
      h('button', { type: 'button', class: 'btn' + (name ? ' done' : ''), onclick: () => input.click() }, name ? `✓ ${name}` : 'Escolher imagem'),
      input);
  };
  const text = (id, label, value = '', type = 'text', extra = {}) =>
    h('label', { class: 'text-field' }, h('span', { class: 'field-label' }, label), h('input', { id, type, value, ...extra }));
  const select = (id, label, options, value) => {
    const s = h('select', { id }, options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
    return h('label', { class: 'text-field' }, h('span', { class: 'field-label' }, label), s);
  };
  const val = (id) => root.querySelector('#' + id)?.value;
  const checked = (id) => root.querySelector('#' + id)?.checked;

  function filmForm() {
    return h('form', { class: 'calib-form', onsubmit: (e) => { e.preventDefault(); runFilm(); } },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Método'),
        segmented([{ value: 'pair', label: 'Par' }, { value: 'chart', label: 'Carta' }, { value: 'single', label: 'Única' }], state.mode,
          (v) => { state.mode = v; render(); })),
      h('p', { class: 'hint' }, MODES[state.mode]),
      state.mode === 'pair' ? fileField('neutral', 'Imagem neutra', 'Foto digital sem filtro da mesma cena') : null,
      fileField('reference', state.mode === 'chart' ? 'Carta de cores (recortada)' : 'Imagem de referência',
        state.mode === 'chart' ? 'ColorChecker 24 fotografado com o filme, recortado na carta, "dark skin" no canto superior esquerdo'
          : 'Scan ou exemplo publicado do filme'),
      fileField('grain', 'Amostra de grão (opcional)', 'Scan em resolução total com área lisa (céu, parede)'),
      text('f-name', 'Nome do filme', ''), text('f-brand', 'Marca', ''),
      text('f-iso', 'ISO nominal', '400', 'number', { inputmode: 'numeric', min: 1 }),
      select('f-format', 'Uso', [{ value: 'photo', label: 'Fotografia (película)' }, { value: 'cinema', label: 'Cinema' }], 'photo'),
      select('f-width', 'Largura do quadro escaneado', FORMAT_WIDTHS, 36),
      text('f-hal', 'Halation manual (0 a 1)', '0', 'number', { step: 0.05, min: 0, max: 1, inputmode: 'decimal' }),
      h('label', { class: 'toggle' }, h('span', {}, 'Filme preto e branco'), h('input', { id: 'f-mono', type: 'checkbox', role: 'switch' })),
      h('button', { class: 'btn primary', type: 'submit' }, 'Extrair perfil'));
  }

  function lensForm() {
    return h('form', { class: 'calib-form', onsubmit: (e) => { e.preventDefault(); runLens(); } },
      fileField('flat', 'Campo plano (vinheta)', 'Parede branca uniforme ou céu limpo, na abertura máxima, desfocado'),
      fileField('detail', 'Imagem com bordas (aberração cromática)', 'Grade, prédio ou galhos contra o céu até os cantos — experimental'),
      text('l-name', 'Nome da lente', ''), text('l-brand', 'Marca', ''),
      text('l-focal', 'Distância focal (mm)', '50', 'number', { inputmode: 'numeric' }),
      text('l-ap', 'Abertura máxima (f/)', '2', 'number', { step: 0.1, inputmode: 'decimal' }),
      select('l-format', 'Formato', [{ value: '135', label: '35mm / digital' }, { value: '120', label: 'Médio formato' }, { value: 'cine', label: 'Cinema' }], '135'),
      text('l-k1', 'Distorção k1 manual (negativo = barril)', '0', 'number', { step: 0.005, inputmode: 'decimal' }),
      h('button', { class: 'btn primary', type: 'submit' }, 'Extrair perfil'));
  }

  async function imageData(file) {
    const bmp = await loadBitmap(file);
    const s = Math.min(1, 6000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height);
  }

  async function busy(fn) {
    const btn = root.querySelector('button[type=submit]');
    if (btn) { btn.disabled = true; btn.textContent = 'Analisando…'; }
    await new Promise((r) => setTimeout(r, 30));
    try { await fn(); } catch (e) { console.error(e); toast('Erro: ' + e.message, 4000); }
    render();
  }

  function runFilm() {
    const f = state.files;
    if (!f.reference) return toast('Escolha a imagem de referência.');
    if (state.mode === 'pair' && !f.neutral) return toast('Escolha a imagem neutra.');
    const meta = {
      name: val('f-name') || 'Filme personalizado', brand: val('f-brand'), iso: Number(val('f-iso')) || 400,
      format: val('f-format'), formatWidthMm: Number(val('f-width')) || 36, halation: Number(val('f-hal')) || 0, monochrome: checked('f-mono'),
    };
    return busy(async () => {
      const reference = await imageData(f.reference);
      const neutral = state.mode === 'pair' ? await imageData(f.neutral) : null;
      const grainSample = f.grain ? await imageData(f.grain) : null;
      const sources = [f.reference, f.neutral, f.grain].filter(Boolean).map((x) => x.name);
      state.result = extractFilmProfile({ mode: state.mode, reference, neutral, grainSample, meta, sources });
    });
  }

  function runLens() {
    const f = state.files;
    if (!f.flat && !f.detail) return toast('Escolha ao menos uma imagem.');
    const meta = {
      name: val('l-name') || 'Lente personalizada', brand: val('l-brand'), focal: Number(val('l-focal')) || 50,
      maxAperture: Number(val('l-ap')) || 2, lensFormat: val('l-format'), k1: Number(val('l-k1')) || 0,
    };
    return busy(async () => {
      const flatField = f.flat ? await imageData(f.flat) : null;
      const detail = f.detail ? await imageData(f.detail) : null;
      state.result = extractLensProfile({ flatField, detail, meta, sources: [f.flat, f.detail].filter(Boolean).map((x) => x.name) });
    });
  }

  function resultView() {
    const { profile, report } = state.result;
    const json = JSON.stringify(profile, null, 2);
    const plot = h('canvas', { class: 'curve-plot', width: 300, height: 300 });
    if (report.toneLuts) drawCurves(plot, report.toneLuts);
    else if (report.vignette) drawVignette(plot, report.vignette.profile, profile.vignette);
    const rows = [];
    if (profile.kind === 'film') {
      rows.push(['Grão (RMS)', profile.grain.rms], ['Tamanho do grão', `${(profile.grain.sizeMm * 1000).toFixed(1)} µm`],
        ['Grão cromático', profile.grain.chroma],
        ['Saturação (S/M/A)', `${profile.color.saturation.shadows} / ${profile.color.saturation.midtones} / ${profile.color.saturation.highlights}`]);
      if (profile.color.matrix) rows.push(['Matriz', profile.color.matrix.join(', ')]);
    } else {
      rows.push(['Vinheta', `${profile.vignette.stops} EV (expoente ${profile.vignette.falloff})`], ['Aberração cromática', profile.chromaticAberration.lateral]);
    }
    return h('section', { class: 'result' },
      h('h3', {}, 'Resultado'),
      h('div', { class: 'chips' }, calibrationChip(profile)),
      plot,
      h('dl', {}, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])),
      report.warnings.length ? h('ul', { class: 'warnings' }, report.warnings.map((w) => h('li', {}, w))) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => { saveUserProfile(profile); onProfilesChanged(); toast('Perfil salvo no aparelho.'); } }, 'Salvar no app'),
        h('button', { class: 'btn', type: 'button', onclick: () => download(profile.id + '.json', json) }, 'Baixar JSON')),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { saveUserProfile(profile); onProfilesChanged(); onUseProfile(profile); close(); } }, 'Salvar e usar agora'),
      h('details', {}, h('summary', {}, 'Ver JSON'), h('pre', {}, json)));
  }

  function myProfiles() {
    const list = listUserProfiles();
    const importInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      try {
        const p = JSON.parse(await file.text());
        const errs = validateProfile(p);
        if (errs.length) { toast('JSON inválido: ' + errs.join('; '), 5000); return; }
        saveUserProfile(p); onProfilesChanged(); toast('Perfil importado.'); render();
      } catch (e) { toast('Falha ao ler JSON: ' + e.message, 4000); }
    });
    return h('div', { class: 'mine' },
      h('button', { class: 'btn', type: 'button', onclick: () => importInput.click() }, 'Importar perfil JSON'), importInput,
      list.length ? h('ul', { class: 'mine-list' }, list.map((p) => h('li', {},
        h('span', {}, h('strong', {}, `${p.brand || ''} ${p.name}`), h('small', {}, ` ${p.kind}`)),
        h('span', { class: 'row' },
          h('button', { class: 'btn small', type: 'button', onclick: () => download(p.id + '.json', JSON.stringify(p, null, 2)) }, 'JSON'),
          h('button', { class: 'btn small danger', type: 'button', onclick: () => { deleteUserProfile(p.id); onProfilesChanged(); render(); } }, 'Excluir')))))
        : h('p', { class: 'empty' }, 'Nenhum perfil criado ainda.'));
  }

  function open() { state.result = null; render(); root.hidden = false; document.body.classList.add('screen-open'); }
  function close() { root.hidden = true; document.body.classList.remove('screen-open'); }
  return { open, close };
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function drawAxes(ctx, W, H) {
  ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#333'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(i * W / 4, 0); ctx.lineTo(i * W / 4, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * H / 4); ctx.lineTo(W, i * H / 4); ctx.stroke();
  }
}

function drawCurves(canvas, luts) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  drawAxes(ctx, W, H);
  ctx.strokeStyle = '#555'; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(W, 0); ctx.stroke(); ctx.setLineDash([]);
  ['#ff5a5a', '#5aff7a', '#5aa0ff'].forEach((col, c) => {
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 256; i++) { const x = i / 255 * W, y = H - luts[c][i] * H; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  });
}

function drawVignette(canvas, prof, fit) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  drawAxes(ctx, W, H);
  ctx.fillStyle = '#ffd25a';
  for (const [r, v] of prof) ctx.fillRect(r * W - 2, H - v * H - 2, 4, 4);
  const s = 1 - Math.pow(2, -fit.stops);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i <= 100; i++) { const r = i / 100, v = 1 - s * Math.pow(r, fit.falloff); i ? ctx.lineTo(r * W, H - v * H) : ctx.moveTo(0, H - v * H); }
  ctx.stroke();
}
