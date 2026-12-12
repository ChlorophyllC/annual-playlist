// Old projects stored two switches ("labels" and "art"). Keep the non-text
// layout when toggling text-only export, including across a project round trip.
function normalizePosterLayout(state) {
  if (!['caption', 'list', 'none'].includes(state.infoMode)) state.infoMode = state.labels === false ? 'none' : 'caption';
  state.labels = state.infoMode === 'caption';
  if (state.perPage !== 'all' && !(Number.isInteger(state.perPage) && state.perPage > 0 && state.perPage <= 100)) state.perPage = 12;
  state.showRanks = state.showRanks !== false;
  state.coverRanks = state.coverRanks === true;
  state.showScore = state.showScore !== false;
  if (!['title','artist','name'].includes(state.listOrder)) state.listOrder = 'title';
  if (!['auto','1','2','3','4'].includes(state.listColumns)) state.listColumns = 'auto';
  if (!['auto','0','2','5','9'].includes(state.gridGap)) state.gridGap = 'auto';
  if (state.gridMode !== 'featured') state.gridMode = 'even';
}

// Minimize wasted cells without forcing prime counts into very long strips.
// Featured covers occupy a 2×2 area in reading order, adding three cells each.
function fitCoverGrid(count, aspect, featured, listAxis = null) {
  const ideal = Math.sqrt(count * aspect);
  let best;
  for (let columns = 1; columns <= Math.ceil(ideal * 2 + 4); columns++) {
    const large = featured && count >= 4 ? Math.min(3, Math.floor(columns / 2), Math.floor(count / 4)) : 0;
    if (featured && count >= 4 && !large) continue;
    const cells = count + large * 3;
    const rows = Math.max(large ? 2 : 1, Math.ceil(cells / columns));
    const empty = columns * rows - cells;
    const ratio = columns / rows / aspect;
    const distortion = Math.abs(Math.log(ratio));
    // Favor a full grid only if it doesn't leave broad blank strips beside
    // the covers. Spare space along the list axis is usable by the directory.
    const fill = listAxis === 'below' ? ratio : listAxis === 'right' ? 1 / ratio : 1;
    const bonus = empty === 0 && distortion < .46 && fill >= .85 ? .36 : 0;
    const score = distortion + 2.8 * empty / cells + Math.max(0, 1 - fill) - bonus;
    if (!best || score < best.score) best = {columns, rows, large, score};
  }
  return best;
}

function galleryMargin(state) {
  const override = state.galleryLayout?.margin;
  if (Number.isFinite(override)) return Math.min(7, Math.max(2, override));
  return state.art !== 'text' && state.infoMode === 'list' ? 2.5 : 3.5;
}

function posterLayout(state, total, page = 0) {
  const wide = state.ratio === 'wide', portrait = state.ratio === 'portrait';
  if (state.art === 'text') {
    const columns = wide ? 3 : 2;
    return {columns, rows:12, count:columns * 12};
  }
  const count = state.perPage === 'all' ? Math.max(1, total) : state.perPage;
  const list = state.infoMode === 'list';
  const mosaic = list || state.infoMode === 'none';
  const featured = state.gridMode === 'featured';
  // Keep the original per-page geometry (including its final page) for small
  // captioned grids. A separate list balances just the entries on this sheet.
  const visible = Math.max(1, Math.min(count, total - page * count));
  const lines = portrait ? 24 : wide ? 44 : 46;
  const autoColumns = Math.min(Math.ceil(visible / lines), portrait ? 4 : 3);
  const listColumns = Math.min(visible, Number(state.listColumns) || autoColumns);
  const listRows = Math.ceil(visible / listColumns);
  // Leave room for rows below a portrait grid, or for each column alongside it.
  // The directory also gets any space left when square tiles fit the other axis.
  const gridShare = portrait ? 100 - Math.min(48, Math.max(16, listRows * 1.65))
    : Math.max(46, 70 - 9 * (listColumns - 1));
  const n = mosaic ? visible : count;
  const classicGrid = !mosaic && !featured && state.perPage !== 'all' && count <= 36;
  let grid;
  if (classicGrid) {
    const ideal = Math.sqrt(count * (wide ? 3 : portrait ? .75 : 4/3));
    const choices = Array.from({length:11}, (_, i) => i + 2).filter(c => count % c === 0);
    const columns = choices.length ? choices.reduce((a,b) => Math.abs(a-ideal) <= Math.abs(b-ideal) ? a : b) : Math.ceil(ideal);
    grid = {columns, rows:Math.ceil(count / columns), large:0};
  } else {
    const paperAspect = portrait ? .86 : wide ? 2.28 : 1.22;
    const aspect = !list ? paperAspect : paperAspect * (portrait ? 100 / gridShare : gridShare / 100);
    grid = fitCoverGrid(n, aspect, featured, list ? (portrait ? 'below' : 'right') : null);
  }
  const gap = state.gridGap === 'auto' ? (state.infoMode === 'none' ? 2 : 5) : Number(state.gridGap);
  return {...grid, count, list, mosaic, gap, classicGrid, below:portrait,
    gridShare, listColumns, listRows};
}
