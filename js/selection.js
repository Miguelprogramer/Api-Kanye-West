// Regras de consistência entre tipo de câmera, corpo, lente e filme.

export function normalizeSelection(state, catalog) {
  let { cameraType, bodyId, lensId, filmId } = state;
  const remembered = state.lastByType?.[cameraType] || {};
  let body = catalog.body(bodyId);
  if (!body || body.cameraType !== cameraType) body = catalog.body(remembered.bodyId) || catalog.bodiesFor(cameraType)[0];
  const lenses = catalog.lensesFor(body);
  let lens = lenses.find((l) => l.id === lensId) || lenses.find((l) => l.id === remembered.lensId) || pickDefaultLens(lenses);
  const films = catalog.filmsFor(body);
  let film = films.find((f) => f.id === filmId) || null;
  if (!film && filmId !== null && remembered.filmId) film = films.find((f) => f.id === remembered.filmId) || null;
  if (!film && catalog.filmRequired(body)) film = films[0] || null;
  if (body?.cameraType === 'digital') film = null;
  return { cameraType, bodyId: body?.id ?? null, lensId: lens?.id ?? null, filmId: film?.id ?? null };
}

function pickDefaultLens(lenses) {
  // prefere uma 50mm "normal" ou a primeira
  return lenses.find((l) => l.focal >= 35 && l.focal <= 58) || lenses[0];
}

export function rememberSelection(state) {
  return { ...state.lastByType, [state.cameraType]: { bodyId: state.bodyId, lensId: state.lensId, filmId: state.filmId } };
}
