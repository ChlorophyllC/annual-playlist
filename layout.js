function issueThemeFor(state) {
  return ThemeRegistry.selection(state).variant;
}

// Each season has its own paper. Uploaded images stay with the playlist
// in IndexedDB, following the original basicBackground naming convention.
const wallpaperThemes = PLAYLIST_THEMES
  .filter(theme => !theme.families && theme.id !== 'local')
  .flatMap(theme => theme.id === 'seasonal' ? PLAYLIST_SEASONS : theme.id);

// Old projects stored two switches ("labels" and "art"). Keep the non-text
// layout when toggling text-only export, including across a project round trip.
function normalizePosterLayout(state) {
  ThemeRegistry.normalize(state);
  state.wallpapers = Object.fromEntries(wallpaperThemes.map(id => {
    const saved = state.wallpapers?.[id];
    const opacity = saved?.opacity ?? (id === 'basic' ? state.basicOpacity : null);
    const size = saved?.tileWidth;
    return [id, {
      mode: ['cover','fill','tile'].includes(saved?.mode) ? saved.mode : 'cover',
      tileWidth: Number.isInteger(size) && size >= 10 && size <= 100 && size % 5 === 0 ? size : 25,
      opacity: Number.isFinite(opacity) && opacity >= 0 && opacity <= 100 ? opacity : 65
    }];
  }));
  delete state.basicOpacity;
  if (!['desktop','pocket'].includes(state.flowPages)) state.flowPages='list';
  delete state.issuePalette;
  delete state.issueStyle;
  delete state.issueEdition;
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
  if (state.art !== 'text' && state.infoMode === 'list') return 2.5;
  if (state.art !== 'text' && state.infoMode === 'none' && state.ratio === 'portrait') return 4.5;
  return 3.5;
}

function posterLayout(state, total) {
  const wide = state.ratio === 'wide', portrait = state.ratio === 'portrait';
  if (state.art === 'text') {
    const columns = wide ? 3 : 2;
    return {columns, rows:12, count:columns * 12};
  }
  const count = state.perPage === 'all' ? Math.max(1, total) : state.perPage;
  const list = state.infoMode === 'list';
  const mosaic = list || state.infoMode === 'none';
  const featured = state.gridMode === 'featured';
  // Size every sheet like the first. Only a single short chart should shrink
  // the mosaic and directory to its actual item count.
  const visible = Math.max(1, Math.min(count, total));
  const lines = portrait ? 24 : wide ? 44 : 46;
  const autoColumns = Math.min(Math.ceil(visible / lines), portrait ? 4 : 3);
  const listColumns = Math.min(visible, Number(state.listColumns) || autoColumns);
  const listRows = Math.ceil(visible / listColumns);
  // Leave room for rows below a portrait grid, or for each column alongside it.
  // The directory also gets any space left when square tiles fit the other axis.
  const minimal = state.theme === 'basic' || state.theme === 'chroma';
  const gridShare = portrait ? 100 - Math.min(48, Math.max(16, listRows * (minimal ? 1.35 : 1.65)))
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
    // The smaller masthead leaves more space for full rows of covers.
    const paperAspect = minimal ? (portrait ? .78 : wide ? 2.1 : 1.1)
      : (portrait ? .86 : wide ? 2.28 : 1.22);
    const aspect = !list ? paperAspect : paperAspect * (portrait ? 100 / gridShare : gridShare / 100);
    grid = fitCoverGrid(n, aspect, featured, list ? (portrait ? 'below' : 'right') : null);
  }
  // The 8 × 8 cover sheet uses an 8px gutter on a 137px pitch.
  const gap = state.gridGap === 'auto' ? (state.infoMode === 'none' ? 6 : 5) : Number(state.gridGap);
  return {...grid, count, list, mosaic, gap, classicGrid, below:portrait,
    gridShare, listColumns, listRows};
}

const issueLayouts = {
  lead:  {label:'单篇', size:1,  columns:1, wide:1},
  focus: {label:'精选', size:4,  columns:2, wide:4},
  notes: {label:'短评', size:10, columns:2, wide:5},
  chart: {label:'速览', size:20, columns:2, wide:4}
};
const defaultIssueRanges = [
  {end:1, kind:'lead'}, {end:5, kind:'focus'}, {end:25, kind:'notes'}, {end:null, kind:'chart'}
];

// Endpoints are inclusive ranks. The last band follows the length of the chart.
function issueRanges(state, total) {
  const saved = state.issueRanges?.[state.chartType];
  const valid = Array.isArray(saved) && saved.length > 0 && saved.every((band, i) =>
    band && Object.hasOwn(issueLayouts, band.kind) && (i === saved.length-1 ? band.end === null :
      Number.isSafeInteger(band.end) && band.end > (i ? saved[i-1].end : 0)));
  const ranges = [];
  for (const {end, kind} of valid ? saved : defaultIssueRanges) {
    ranges.push({end: Math.min(end ?? total, total), kind});
    if (end === null || end >= total) break;
  }
  return ranges;
}

// One page plan for the preview, search, navigation and the ZIP exporter.
// Only covers with full captions own search targets in a continuous edition.
function issuePages(state, total) {
  if (!ThemeRegistry.isIssue(state.theme) || state.art === 'text' || ThemeRegistry.publication(state).issueFixed || !total) return null;
  const pages = [];
  const wide = state.ratio === 'wide';
  function add(issue, label, start, count, columns) {
    columns = Math.min(count, columns);
    pages.push({issue, label, start, count, columns, rows:Math.ceil(count / columns)});
  }
  const {series,variant} = ThemeRegistry.selection(state);
  if (series.pages) return series.pages(state,total);
  const {columns,rows,slots} = series.frontLayout(state,variant,total);
  pages.push({issue:'front', label:'封面', start:0, count:Math.min(slots,total), columns, rows, slots});
  if (variant.sequence && ThemeRegistry.publication(state).continuous !== false) {
    const {size, includeFront} = variant.sequence;
    const front = pages[0];
    front.continuous = true;
    front.includeFront = includeFront;
    let start = includeFront ? front.count : 0;
    // Share the last two sheets rather than leave one or two orphan tracks.
    while (start < total) {
      const left = total - start;
      const count = left > size && left < size + Math.min(4,size) ? Math.ceil(left / 2) : Math.min(size, left);
      const label = count === 1 ? `第 ${start+1} 名` : `第 ${start+1}–${start+count} 名`;
      pages.push({issue:'sheet', continuous:true, label, start, count, columns:1, rows:1});
      start += count;
    }
    return pages;
  }
  let start = 0;
  for (const {end, kind} of issueRanges(state, total)) {
    const layout = issueLayouts[kind];
    while (start < end) {
      const count = Math.min(end - start, layout.size);
      const label = count === 1 ? `第 ${start+1} 名` : `第 ${start+1}–${start+count} 名`;
      add(kind, label, start, count, wide ? layout.wide : layout.columns);
      start += count;
    }
  }
  for (let start = 0; start < total; start += 100) {
    const count = Math.min(100, total - start);
    add('index', '完整索引', start, count, Math.ceil(count / (wide ? 25 : 34)));
  }
  return pages;
}
