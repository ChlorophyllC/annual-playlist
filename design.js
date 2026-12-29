(() => {
  const key = 'annual-playlist:design:v1';
  const themes = window.PLAYLIST_THEMES;
  let state = {theme: 'basic', chartType: 'songs', ratio: 'portrait', coverMode: 'square', title: 'SOTY 2026', signature: 'MY YEAR IN MUSIC', labels: true, editorialPalette: 'acid', editorialBg: '#ddf23b', editorialAccent: '#da2578', art: 'covers', ratingEnabled: false, ratingMode: 'stars', ratingLevels: '💣, C, B, A, A+', ratings: {}, filters: [], perPage: 12};
  try { Object.assign(state, JSON.parse(localStorage.getItem(key)) || {}); } catch (_) {}
  if (!Array.isArray(state.filters)) state.filters = [];
  const seasons = window.PLAYLIST_SEASONS || ['spring', 'summer', 'autumn', 'winter'];
  if (seasons.includes(state.theme)) { state.season = state.theme; state.theme = 'seasonal'; }
  if (!themes.some(t => t.id === state.theme)) state.theme = themes[0].id;
  if (!seasons.includes(state.season)) state.season = seasons[0];
  if (!['framed', 'simple'].includes(state.galleryVariant)) state.galleryVariant = 'framed';
  if (!['portrait','wide','square'].includes(state.ratio)) state.ratio = 'portrait';
  if (!['square', 'fill'].includes(state.coverMode)) state.coverMode = 'square';
  if (!['songs', 'albums'].includes(state.chartType)) state.chartType = 'songs';
  if (!state.textEdits || typeof state.textEdits !== 'object') state.textEdits = {};
  try { if (state.localTheme != null || state.theme === 'local') state.localTheme = LocalTheme.validate(state.localTheme); }
  catch { state.localTheme = null; if (state.theme === 'local') state.theme = 'basic'; }
  normalizePosterLayout(state);
  let sorting = false, selected = new Set(), currentItems = [], openKey = null;
  if (!state.orders) state.orders = {};
  if (!state.ratings || typeof state.ratings !== 'object') state.ratings = {};
  let data = null, sample = null, page = 0, imported = false;
  const $ = id => document.getElementById(id);
  const text = (tag, className, content) => { const node = document.createElement(tag); node.className = className; node.textContent = content; return node; };
  const icon = d => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d); svg.append(path); return svg;
  };
  function save() { try { localStorage.setItem(key, JSON.stringify(state)); } catch (_) { showStatus('本地保存失败，请下载工程文件备份', true); } }
  function layout(number = page, plan = issuePages(state, currentItems.length)) {
    if (plan) return {...plan[Math.min(number, plan.length - 1)], pages:plan.length};
    const result = posterLayout(state, currentItems.length);
    return {...result, pages: Math.max(1, Math.ceil(currentItems.length / result.count)), start:number * result.count};
  }
  function pageForItem(index) {
    const plan = issuePages(state, currentItems.length);
    if (!plan) return Math.floor(index / layout().count);
    return Math.max(0, plan.findIndex(p => (p.issue !== 'front' || p.includeFront) && p.issue !== 'index'
      && index >= p.start && index < p.start + p.count));
  }
  function editKey() { return String(data.playlist.id) + (state.chartType === 'albums' ? ':albums' : ''); }
  function edits() {
    const id = editKey();
    return state.textEdits[id] || (state.textEdits[id] = {});
  }
  // Undo/redo covers chart content only — text, order, ratings, covers and the
  // item list — so undoing an edit never drags unrelated design settings back.
  const historyLimit = 60, past = [], future = [];
  let historyBusy = false;
  function contentSnapshot() {
    if (!data) return null;
    return {
      textEdits: structuredClone(state.textEdits), orders: structuredClone(state.orders), ratings: structuredClone(state.ratings),
      title: state.title, signature: state.signature, issueYear:state.issueYear, issueName:state.issueName,
      publicationNames:Object.fromEntries(Object.entries(state.publications).map(([id,p])=>[id,p.issueName])),
      items: [...data.items], coverOverrides: {...(data.coverOverrides || {})},
      sourceCount: data.sourceCount, count: data.playlist.count,
      rangeStart:data.rangeStart, rangeEnd:data.rangeEnd, hasMore:data.hasMore,
    };
  }
  function syncHistory() {
    window.dispatchEvent(new Event('history-changed'));
    const undo = $('history-undo'), redo = $('history-redo');
    if (undo) { undo.disabled = historyBusy || !past.length; undo.title = past.length ? `撤销：${past[past.length - 1].label}（Ctrl/Cmd + Z）` : '撤销（Ctrl/Cmd + Z）'; }
    if (redo) { redo.disabled = historyBusy || !future.length; redo.title = future.length ? `重做：${future[future.length - 1].label}（Ctrl/Cmd + Shift + Z）` : '重做（Ctrl/Cmd + Shift + Z）'; }
  }
  // Items and cover overrides are compared by reference: uploaded covers can be
  // several megabytes of data URL, and stringifying them on every edit is slow.
  function sameContent(a, b) {
    if (!a || !b) return false;
    const {items: aItems, coverOverrides: aCovers, ...aRest} = a;
    const {items: bItems, coverOverrides: bCovers, ...bRest} = b;
    if (aItems.length !== bItems.length || Object.keys(aCovers).length !== Object.keys(bCovers).length) return false;
    if (JSON.stringify(aRest) !== JSON.stringify(bRest)) return false;
    for (let index = 0; index < aItems.length; index++) if (aItems[index] !== bItems[index]) return false;
    return Object.keys(aCovers).every(key => aCovers[key] === bCovers[key]);
  }
  function record(label, before) {
    if (!before || sameContent(before, contentSnapshot())) return false;
    past.push({label, snapshot: before});
    if (past.length > historyLimit) past.shift();
    future.length = 0;
    syncHistory();
    return true;
  }
  async function applySnapshot(snapshot) {
    state.textEdits = structuredClone(snapshot.textEdits);
    state.orders = structuredClone(snapshot.orders);
    state.ratings = structuredClone(snapshot.ratings);
    state.title = snapshot.title; state.signature = snapshot.signature;
    state.issueYear = snapshot.issueYear; state.issueName = snapshot.issueName;
    for (const [id,name] of Object.entries(snapshot.publicationNames)) state.publications[id].issueName = name;
    data.items = [...snapshot.items];
    data.coverOverrides = {...snapshot.coverOverrides};
    data.sourceCount = snapshot.sourceCount; data.playlist.count = snapshot.count;
    data.rangeStart = snapshot.rangeStart; data.rangeEnd = snapshot.rangeEnd; data.hasMore = snapshot.hasMore;
    syncImportRange(data);
    selected.clear(); openKey = null;
    save();
    await window.updateImportedData(data);
  }
  async function runStep(from, to, verb) {
    const entry = from[from.length - 1];
    if (!entry) return;
    historyBusy = true; syncHistory();
    const current = contentSnapshot();
    try {
      await applySnapshot(entry.snapshot);
      from.pop(); to.push({label: entry.label, snapshot: current});
      showStatus(`${verb}：${entry.label}`);
    } catch (error) { showStatus(error.message || '操作失败', true); }
    finally { historyBusy = false; syncHistory(); }
  }
  // Saving a snapshot is asynchronous, so steps queue instead of being dropped
  // when the user presses the shortcut again before the first one settles.
  let historyChain = Promise.resolve();
  function stepHistory(from, to, verb) {
    historyChain = historyChain.then(() => runStep(from, to, verb));
    return historyChain;
  }
  window.chartHistory = {
    undo: () => stepHistory(past, future, '已撤销'),
    redo: () => stepHistory(future, past, '已重做'),
    record,
    reset() { past.length = 0; future.length = 0; syncHistory(); },
  };
  function defaultTitle() { return data.playlist.name; }
  function ratingKey(item, albumMode) { return `${albumMode ? 'albums' : 'songs'}:${chartItemKey(item, albumMode ? 'albums' : 'songs')}`; }
  function rating(item, albumMode) { return state.ratings[ratingKey(item, albumMode)]; }
  function levels() { return state.ratingLevels.split(',').map(value => value.trim()).filter(Boolean).slice(0, 20); }
  function setRating(item, albumMode, value) { const before = contentSnapshot(); const key = ratingKey(item, albumMode); if (value === '' || value == null) delete state.ratings[key]; else state.ratings[key] = value; save(); record('修改评分', before); render(); }
  function paintStars(container, value) {
    container.replaceChildren();
    const score = Number(value || 0);
    for (let index = 1; index <= 5; index++) {
      const star = text('span', 'rating-star', '');
      const shape = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      shape.setAttribute('viewBox', '0 0 24 24'); shape.setAttribute('aria-hidden', 'true');
      const base = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      base.setAttribute('d', 'm12 2 3.1 6.3 7 .0-5.1 4.9 1.2 7-6.2-3.3-6.2 3.3 1.2-7L2 8.3l7-.0z');
      const fill = base.cloneNode(); fill.classList.add('rating-star-fill');
      // Preserve the fractional star when the SVG is nested inside the exported page.
      const fraction = score >= index ? 1 : score >= index - .5 ? .5 : 0;
      fill.style.clipPath = `inset(0 ${(1 - fraction) * 100}% 0 0)`;
      shape.append(base, fill); star.append(shape);
      if (fraction === 1) star.classList.add('is-full');
      else if (fraction === .5) star.classList.add('is-half');
      container.append(star);
    }
  }
  function ratingNode(item, albumMode, compact = false, list = false) {
    const value = rating(item, albumMode);
    if (!state.ratingEnabled || !state.showScore || value == null || value === '') return null;
    if (list) return text('span', 'directory-rating', state.ratingMode === 'stars' ? '★ ' + value : String(value));
    const node = text('span', `poster-rating${compact ? ' poster-rating--text' : ''}`, '');
    if (state.ratingMode === 'stars') {
      const numeric = Number(value);
      paintStars(node, numeric);
      node.setAttribute('aria-label', `${numeric} 分`);
    } else node.textContent = String(value);
    return node;
  }
  function ratingControl(item, albumMode) {
    const wrap = text('div', 'rating-control', '');
    const current = rating(item, albumMode);
    if (state.ratingMode === 'stars') {
      const stars = text('div', 'star-slider', ''); stars.setAttribute('role', 'slider'); stars.setAttribute('aria-label', `${item.name} 评分`); stars.setAttribute('aria-valuemin', '0'); stars.setAttribute('aria-valuemax', '5'); stars.setAttribute('aria-valuenow', current || 0); stars.tabIndex = 0; paintStars(stars, current);
      const scoreAt = event => { const rect = stars.getBoundingClientRect(); const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)); return ratio === 0 ? '' : Math.round(ratio * 10) / 2; };
      const preview = event => paintStars(stars, scoreAt(event));
      stars.addEventListener('pointerdown', event => { event.preventDefault(); stars.setPointerCapture(event.pointerId); preview(event); });
      stars.addEventListener('pointermove', event => { if (event.buttons || event.pressure > 0) preview(event); });
      stars.addEventListener('pointerup', event => setRating(item, albumMode, scoreAt(event)));
      stars.addEventListener('keydown', event => { if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); setRating(item, albumMode, Math.min(5, Number(current || 0) + .5)); } if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); setRating(item, albumMode, Math.max(.5, Number(current || 0) - .5)); } });
      wrap.append(stars, text('span', 'rating-value', current ? `${current}/5` : '未评分'));
    } else {
      const select = document.createElement('select'); select.className = 'level-select'; select.setAttribute('aria-label', `${item.name} 等级`);
      const empty = document.createElement('option'); empty.value = ''; empty.textContent = '未评分'; select.append(empty);
      levels().forEach((level, index) => { const option = document.createElement('option'); option.value = level; option.textContent = level; option.selected = current === level; select.append(option); });
      select.addEventListener('change', () => setRating(item, albumMode, select.value)); wrap.append(select);
    }
    return wrap;
  }
  function syncSongField(node, field, value) {
    if (!node.closest('.poster') || !/:(name|artist|review)$/.test(field)) return;
    const mirror = $('songs').querySelector(`[data-field="${CSS.escape(field)}"]`);
    if (mirror instanceof HTMLInputElement) mirror.value = value;
    else if (mirror) mirror.textContent = value;
    if (filterText) applyFilter();
  }
  function editable(tag, className, fallback, field, label, onChange, {model, limit} = {}) {
    const valueForField = () => model ? (model[field] || fallback) : (edits()[field] ?? fallback);
    const node = text(tag, className, valueForField());
    node.contentEditable = sorting ? 'false' : 'plaintext-only';
    node.setAttribute('role', 'textbox');
    node.setAttribute('aria-label', `编辑${label}`);
    node.setAttribute('aria-multiline', 'false');
    node.dataset.placeholder = label;
    node.dataset.field = field;
    node.spellcheck = false;
    let original, before;
    const commit = () => {
      let value = node.textContent.replace(/[\r\n]+/g, ' ');
      if (limit && value.length > limit) {
        value = value.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '');
        node.textContent = value;
        window.getSelection()?.collapse(node, node.childNodes.length);
      }
      if (value === String(valueForField())) return;
      (model || edits())[field] = value;
      syncSongField(node, field, value);
      if (onChange) onChange(value);
      save();
    };
    node.addEventListener('focus', () => { original = node.textContent; before = contentSnapshot(); });
    node.addEventListener('input', e => { if (!e.isComposing) commit(); });
    node.addEventListener('compositionend', commit);
    node.addEventListener('blur', () => {
      node.textContent = node.textContent.replace(/[\r\n]+/g, ' ');
      commit();
      if (model) node.textContent = valueForField();
      record('修改文字', before); before = null;
    });
    node.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Enter') { event.preventDefault(); node.blur(); }
      if (event.key === 'Escape') { event.preventDefault(); node.textContent = original; node.blur(); }
    });
    return node;
  }
  function chartData(source=data,design=state) {
    const chart = design.chartType === 'albums' ? buildAlbumChart(source.items) : {items: source.items.filter(item => item.kind !== 'album'), unresolved: []};
    const overrides = source.coverOverrides || {};
    chart.items = chart.items.map(item => {
      const cover = overrides[chartItemKey(item, design.chartType)];
      return cover ? {...item, album: {...item.album, cover: cover.data || cover.source || '', sourceCover: cover.source || ''}} : item;
    });
    return chart;
  }
  // A long title converges instead of pushing the grid down. CJK glyphs are about
  // twice as wide as Latin ones, so the framed variant measures them as two.
  function titleSize(value) {
    if (state.theme === 'gallery' && state.galleryVariant === 'framed') {
      const width = [...value].reduce((sum, char) => sum + (char.codePointAt(0) > 0x2e7f ? 2 : 1), 0);
      if (state.ratio === 'wide') return width > 32 ? '2.6cqw' : width > 18 ? '3.2cqw' : '';
      return width > 44 ? '3.4cqw' : width > 28 ? '4.4cqw' : width > 16 ? '5.6cqw' : '';
    }
    return value.length > 22 ? (state.ratio === 'wide' ? '3cqw' : '4.5cqw') : '';
  }
  function colorMode() {
    return sorting ? 'original' : state.chromaSort || 'hue';
  }
  function syncWallpaper() {
    const id = activeTheme();
    $('basic-options').hidden = !wallpaperThemes.includes(id);
    if ($('basic-options').hidden) return;
    $('basic-color').parentElement.hidden = id !== 'basic';
    $('basic-color').value = state.basicColor || '#f7f7f5';
    $('wallpaper-options').hidden = !data[id+'Background'];
    const {mode, tileWidth, opacity} = state.wallpapers[id];
    $('wallpaper-mode').value = mode;
    $('wallpaper-tile').hidden = mode !== 'tile';
    $('wallpaper-size').value = tileWidth;
    $('wallpaper-size-value').value = $('wallpaper-size').value + '%';
    $('basic-opacity').value = opacity;
    $('opacity-value').value = $('basic-opacity').value + '%';
  }
  function syncRegular(items) {
    const chroma = state.theme === 'chroma';
    syncWallpaper();
    $('chroma-options').hidden = !chroma;
    if (!chroma) { CoverColors.cancel(); return items; }
    $('chroma-sort').value = colorMode();
    $('chroma-sort').disabled = sorting;
    $('chroma-retry').hidden = true;
    const status = $('chroma-status');
    CoverColors.prepare(items, (n,total) => {
      status.textContent = `正在读取封面颜色 · ${n} / ${total}`;
    }, () => render());
    const ordered = CoverColors.order(items,colorMode());
    const palette = CoverColors.colors(ordered);
    $('chroma-strip').style.background = palette.length ?
      `linear-gradient(90deg,${[palette[0],...palette].join(',')})` : '';
    if (!CoverColors.busy) {
      const missing = items.length-palette.length;
      status.textContent = sorting ? '手动排序时显示原榜单，回到浏览后恢复色谱。' :
        '每页按封面生成背景，切换主题后恢复原顺序。';
      if (missing) status.textContent += ` ${missing} 项未取到颜色。`;
      $('chroma-retry').hidden = !items.some(i=>i.album?.cover && !CoverColors.colors([i]).length);
    }
    return ordered;
  }
  for (const [id,key] of [['basic-color','basicColor'],['chroma-sort','chromaSort']]) {
    $(id).addEventListener('input', e=>{
      state[key] = e.target.value;
      if (id==='chroma-sort') page=0;
      save(); render({skipList:id!=='chroma-sort'});
    });
  }
  for (const [id,field] of [['wallpaper-mode','mode'],['wallpaper-size','tileWidth'],['basic-opacity','opacity']]) {
    $(id).addEventListener('input', ({target}) => {
      const settings = state.wallpapers[activeTheme()];
      settings[field] = target.type === 'range' ? target.valueAsNumber : target.value;
      save();
      syncWallpaper();
      const layer = $('poster-mount').querySelector('.poster-wallpaper');
      if (layer) styleWallpaper(layer, settings);
    });
  }
  $('chroma-retry').addEventListener('click', () => { CoverColors.retry(); render(); });
  $('basic-upload').addEventListener('change', async e=>{
    const input=e.target, file=input.files[0], target=data, theme=activeTheme();
    if (!file || !target || !wallpaperThemes.includes(theme)) return;
    input.disabled=true;
    try {
      const image = await ChartAssets.normalize(file,true,2400);
      if (target!==data) return;
      target[theme+'Background']=image;
      await window.updateImportedData(target);
    } catch(error) { showStatus(error.message,true); }
    finally { input.value=''; input.disabled=false; }
  });
  $('basic-clear').addEventListener('click',async ()=>{
    delete data[activeTheme()+'Background'];
    try { await window.updateImportedData(data); } catch(error) { showStatus(error.message,true); }
  });
  function render(options = {}) {
    if (!data) return;
    const selectedTheme = state.theme === 'seasonal' ? (state.season || seasons[0]) : state.theme;
    const albumMode = state.chartType === 'albums';
    const chart = chartData();
    const items = syncRegular(applyChartOrder(chart.items, state.orders[editKey()] || [], state.chartType));
    currentItems = items;
    document.body.classList.toggle('sorting-mode', sorting);
    $('list-browse').setAttribute('aria-pressed', String(!sorting));
    $('list-sort-toggle').setAttribute('aria-pressed', String(sorting));
    $('sort-bar').hidden = !sorting;
    $('list-filter-wrap').hidden = sorting;

    $('sort-info').textContent = '拖动条目或右侧把手即可调整顺序，勾选可多选；聚焦把手后按 ↑ / ↓ 也能移动。修改即时保存。';
    $('album-summary').hidden = !albumMode;
    $('album-summary').textContent = `从 ${data.items.length} 首歌曲提取 ${items.length} 张专辑，按首次出现排序。${chart.unresolved.length ? `${chart.unresolved.length} 首缺少专辑信息，未纳入专辑榜；可在下方导入列表查看。` : ''}${items.some(item => item.artistSource === 'tracks') ? '部分音乐人来自已导入歌曲，可能不是完整专辑署名，可点击修改。' : ''}`;
    $('poster-title').value = edits().title ?? defaultTitle();
    window.updateWorkspaceStatus?.($('poster-title').value, state.chartType, items.length, !imported);
    $('poster-signature').value = edits().signature ?? 'MY YEAR IN MUSIC';
    const {pages} = layout();
    page = Math.max(0, Math.min(page, pages - 1));
    document.querySelectorAll('.theme-choice').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === state.theme)));
    $('tab-library').textContent = albumMode ? '专辑' : '歌曲';
    $('gallery-spacing').hidden = selectedTheme !== 'gallery';
    const format = layout();
    const {count} = format;
    LocalTheme.sync(state.localTheme);
    syncIssue(format);
    syncGallery();
    $('gallery-gap').disabled = !format.classicGrid || state.gridGap !== 'auto';
    $('gallery-size').disabled = !format.classicGrid;
    $('editorial-colors').hidden = selectedTheme !== 'editorial';
    renderCustomControls();
    syncLayoutControls(format);
    const poster = makePage(page, false, format);
    $('poster-mount').replaceChildren(poster);
    window.posterView?.layout(state.ratio);
    const unit = albumMode ? '张' : '首';
    $('page-info').textContent = !items.length ? '暂无可展示的作品'
      : format.issue ? `第 ${page+1} / ${pages} 页 · ${format.label}`
      : state.perPage === 'all' && state.art !== 'text' ? `单页 · 共 ${count} ${unit}`
      : `第 ${page + 1} / ${pages} 页 · 每页最多 ${count} ${unit}`;
    $('page-info').dataset.short = items.length ? `${page + 1} / ${pages}` : '0 / 0';
    $('page-prev').disabled = page === 0; $('page-next').disabled = page === pages - 1;
    if (!options.skipList) renderList(items, albumMode, format);
    PlaybackRoom.ready();
    $('preview-source').textContent = `${imported ? '你的歌单' : '示例歌单'} / ${data.playlist.name}`;
  }
  function makePage(number, exporting, format) {
    return buildPoster({
      state, items: currentItems, page: number, format, wallpaper:data[activeTheme()+'Background'],
      playback:state.theme==='playback' ? flowPlayback() : null,
      pages: format.pages, review: key => edits()[key + ":review"],
      headline: edits()[headlineKey()], editHeadline: !exporting && !sorting ? openHeadline : null,
      albumMode: state.chartType === 'albums', selectedTheme: activeTheme(),
      exporting, defaultTitle, titleSize, editable, ratingNode, installCustomElement, imported
    });
  }
  function updateSelection(value) {
    selected = value;
    document.querySelectorAll('[data-sort-key]').forEach(card => {
      const checked = selected.has(card.dataset.sortKey);
      card.classList.toggle('sort-selected', checked);
      const checkbox = card.querySelector('.sort-check');
      if (checkbox) checkbox.checked = checked;
    });
  }
  function nudge(key, delta) {
    if (!sorting || !data) return;
    const order = currentItems.map(item => chartItemKey(item, state.chartType));
    const moving = selected.has(key) ? order.filter(item => selected.has(item)) : [key];
    const first = order.indexOf(moving[0]);
    if (first < 0 || (delta < 0 ? first === 0 : first + moving.length >= order.length)) return;
    const rest = order.filter(item => !moving.includes(item));
    rest.splice(delta < 0 ? first - 1 : first + 1, 0, ...moving);
    const before = contentSnapshot();
    state.orders[editKey()] = rest;
    save(); record('调整顺序', before);
    const scope = document.activeElement?.closest('.library__scroll');
    render();
    scope?.querySelector(`[data-sort-key="${CSS.escape(key)}"] .drag-handle`)?.focus();
    showStatus(`已${delta < 0 ? '上移' : '下移'}到第 ${rest.indexOf(key) + 1} 位`);
  }
  function decorateSortCard(card, item, rank) {
    if (!sorting) return;
    const itemKey = chartItemKey(item, state.chartType);
    card.dataset.sortKey = itemKey;
    card.classList.toggle('sort-selected', selected.has(itemKey));
    const tools = text('div', 'card-sort-tools', '');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox'; checkbox.className = 'sort-check'; checkbox.checked = selected.has(itemKey);
    checkbox.setAttribute('aria-label', `选择第 ${rank} 项 ${item.name || item.id}`);
    checkbox.addEventListener('change', () => {
      const next = new Set(selected);
      if (checkbox.checked) next.add(itemKey); else next.delete(itemKey);
      updateSelection(next);
    });
    tools.append(checkbox);
    [[-1, '上移', 'M4 10l4-4 4 4'], [1, '下移', 'M4 6l4 4 4-4']].forEach(([delta, label, path]) => {
      const step = text('button', 'sort-step', '');
      step.type = 'button'; step.title = label;
      step.setAttribute('aria-label', `${label}第 ${rank} 项 ${item.name || item.id}`);
      step.disabled = delta < 0 ? rank === 1 : rank === currentItems.length;
      step.append(icon(path));
      step.addEventListener('click', () => nudge(itemKey, delta));
      tools.append(step);
    });
    const handle = text('span', 'drag-handle', '');
    handle.title = '拖动排序，或聚焦后用上下方向键移动';
    handle.tabIndex = 0; handle.setAttribute('role', 'button');
    handle.setAttribute('aria-label', `移动第 ${rank} 项 ${item.name || item.id}，按上下方向键调整位置`);
    handle.append(icon('M6 4h.01M6 8h.01M6 12h.01M10 4h.01M10 8h.01M10 12h.01'));
    handle.addEventListener('keydown', event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault(); event.stopPropagation();
      nudge(itemKey, event.key === 'ArrowUp' ? -1 : 1);
    });
    tools.append(handle); card.append(tools);
  }
  function renderList(items, albumMode, format) {
    $('result').hidden = false;
    $('playlist-name').textContent = edits().title ?? data.playlist.name;
    $('summary').textContent = `原始歌单 ${data.playlist.count} 首 · 当前 ${items.length} ${albumMode ? '张专辑' : '首歌曲'} · 与预览同步`;
    const cards = items.map((item, index) => {
      const card = text('article', 'song', '');
      const itemKey = chartItemKey(item, state.chartType);
      card.dataset.rank = String(index + 1);
      card.append(text('span', 'index', String(index + 1).padStart(2, '0')));
      // The artwork is the entry point for its own tools, so the row itself
      // stays free of hover strips.
      const cover = text('button', 'cover-button', '');
      cover.type = 'button';
      cover.setAttribute('aria-label', `更换封面：${item.name || item.id}`);
      cover.setAttribute('aria-expanded', 'false');
      const image = new Image(); image.className = 'cover'; image.alt = '专辑封面'; image.referrerPolicy = 'no-referrer'; image.draggable = false;
      if (item.album?.cover) image.src = item.album.cover;
      image.addEventListener('error', () => { image.removeAttribute('src'); }, {once: true});
      cover.append(image, text('span', 'cover-hint', '更换封面'));
      const info = text('div', 'song-info', '');
      const field = albumMode ? `album:${item.id}` : `item:${item.id}:${item.localId ?? item.position ?? index + 1}`;
      // Editing here writes the same fields the poster reads, so the preview
      // follows without rebuilding the row the caret is in.
      const refresh = () => render({skipList: true});
      info.addEventListener('focusout', () => { if (filterText) applyFilter(); });
      info.append(
        editable('div', 'song-name', item.name ?? `未匹配歌曲 ${item.id}`, `${field}:name`, albumMode ? '专辑名' : '歌名', refresh),
        editable('div', 'artist', (item.artists || []).map(a => a.name).join(' / '), `${field}:artist`, '音乐人', refresh)
      );
      info.append(albumMode
        ? text('div', 'album', `歌单内 ${item.tracks.length} 首歌曲`)
        : editable('div', 'album', item.album?.name || '专辑信息待补全', `${field}:album`, '专辑', refresh));
      if (format.issue && !format.continuous && !sorting) {
        const key = field + ':review';
        const note = document.createElement('input');
        note.className = 'issue-review-input';
        note.dataset.field = key;
        note.placeholder = '写短评 · 40 字以内';
        note.maxLength = 40;
        note.setAttribute('aria-label', `第 ${index+1} 位短评`);
        note.value = edits()[key] || '';
        let before;
        note.addEventListener('focus', () => {
          before = contentSnapshot();
          if (layout().issue) { page = pageForItem(index); refresh(); }
        });
        note.addEventListener('input', () => {
          if (note.value) edits()[key] = note.value;
          else delete edits()[key];
          save(); refresh();
        });
        note.addEventListener('keydown', event => {
          if (!event.isComposing && event.key === 'Enter') note.blur();
        });
        note.addEventListener('blur', () => record('编辑短评', before));
        info.append(note);
      }
      const coverTools = text('div', 'row-tools', '');
      coverTools.hidden = true;
      const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*'; file.className = 'cover-file'; file.id = `cover-file-${index}`;
      const upload = text('label', 'cover-action', '上传封面'); upload.htmlFor = file.id;
      const urlInput = document.createElement('input'); urlInput.className = 'cover-url'; urlInput.placeholder = 'Last.fm / 图片 URL'; urlInput.value = item.album?.sourceCover || (item.album?.cover?.startsWith('http') ? item.album.cover : '');
      const applyUrl = text('button', 'cover-action', '使用 URL'); applyUrl.type = 'button';
      const setCover = async (cover, source = '') => {
        const before = contentSnapshot();
        data.coverOverrides ||= {};
        const key = chartItemKey(item, state.chartType);
        if (!cover && !source) delete data.coverOverrides[key];
        else data.coverOverrides[key] = {data: cover, source};
        const stored = window.updateImportedData(data);
        record('更换封面', before);
        await stored;
      };
      file.addEventListener('change', async () => {
        const selectedFile = file.files?.[0]; if (!selectedFile) return;
        try { await setCover(await ChartAssets.normalize(selectedFile), ''); }
        catch (error) { showStatus(error.message, true); }
      });
      applyUrl.addEventListener('click', async () => {
        const value = urlInput.value.trim(); applyUrl.disabled = true;
        try {
          if (value && !/^https?:\/\//i.test(value)) throw new Error('请输入图片链接');
          await setCover('', value);
          showStatus(value ? '已保存封面链接；图片会从来源地址加载。' : '已恢复原始封面');
        }
        catch (error) { showStatus(error.message + '；原封面保持不变。', true); }
        finally { applyUrl.disabled = false; }
      });
      coverTools.append(file, upload, urlInput, applyUrl);
      const remove = text('button', 'row-action delete-action', '');
      remove.type = 'button'; remove.title = '删除';
      remove.setAttribute('aria-label', `删除${albumMode ? '专辑' : '歌曲'}：${item.name || item.id}`);
      remove.append(icon('M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4 4.5l.6 8a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9l.6-8'));
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          await window.deleteChartItem(item, albumMode);

        } catch (error) { remove.disabled = false; showStatus(error.message || '删除失败', true); }
      });
      const setOpen = open => {
        card.classList.toggle('is-open', open);
        coverTools.hidden = !open;
        cover.setAttribute('aria-expanded', String(open));
        openKey = open ? itemKey : null;
      };
      cover.addEventListener('click', () => {
        if (sorting) return;
        const open = !card.classList.contains('is-open');
        document.querySelectorAll('.song.is-open').forEach(node => {
          node.classList.remove('is-open');
          node.querySelector('.row-tools').hidden = true;
          node.querySelector('.cover-button')?.setAttribute('aria-expanded', 'false');
        });
        setOpen(open);
      });
      if (openKey === itemKey) setOpen(true);
      card.append(cover, info, remove, coverTools);
      if (state.ratingEnabled) card.append(ratingControl(item, albumMode));
      decorateSortCard(card, item, index + 1); return card;
    });
    $('songs').replaceChildren(...cards);
    applyFilter();
    // Preserve access to tracks that cannot be assigned to an album.
    if (albumMode) {
      const missing = buildAlbumChart(data.items).unresolved;
      if (missing.length) $('songs').append(text('p', 'hint', `未纳入：${missing.map(item => item.name || item.id).join('、')}`));
    }
  }
  // The filter only hides rows in the list; the poster and exports stay whole.
  let filterText = '';
  function applyFilter() {
    const query = filterText.trim().toLowerCase();
    let matches = 0;
    document.querySelectorAll('#songs .song').forEach(row => {
      const haystack = ['.song-name', '.artist', '.album'].map(selector => row.querySelector(selector)?.textContent || '').join(' ').toLowerCase();
      row.hidden = Boolean(query) && !haystack.includes(query);
      if (!row.hidden) matches++;
    });
    $('list-filter-info').textContent = query ? (matches ? `匹配 ${matches} 项` : '没有匹配的作品') : '';
  }
  const filterInput = $('list-filter');
  filterInput.addEventListener('input', () => { filterText = filterInput.value; applyFilter(); });
  filterInput.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !filterText.trim()) return;
    event.preventDefault();
    const row = document.querySelector('#songs .song:not([hidden])');
    if (!row) return;
    const rank = Number(row.dataset.rank);
    page = pageForItem(rank - 1);
    render();
    document.querySelector(`#songs .song[data-rank="${rank}"]`)?.scrollIntoView({block: 'center'});
    showStatus(`已定位到第 ${rank} 位`);
  });
  function setSorting(value) {
    if (sorting === value) return;
    sorting = value; window.posterView.sortMode(value); selected.clear(); openKey = null;
    if (sorting) { filterText = ''; filterInput.value = ''; }
    render();
  }
  $('list-sort-toggle').addEventListener('click', () => setSorting(true));
  $('list-browse').addEventListener('click', () => setSorting(false));
  $('rating-enabled').checked = state.ratingEnabled;
  $('rating-mode').value = state.ratingMode;
  $('rating-levels').value = state.ratingLevels;
  $('rating-settings').hidden = !state.ratingEnabled;
  $('rating-enabled').addEventListener('change', () => { state.ratingEnabled = $('rating-enabled').checked; $('rating-settings').hidden = !state.ratingEnabled; save(); render(); });
  $('rating-mode').addEventListener('change', () => { state.ratingMode = $('rating-mode').value; save(); render(); });
  $('rating-levels').addEventListener('input', () => { state.ratingLevels = $('rating-levels').value; save(); render(); });
  function applySort() {
    if (!data) return;
    const method = $('sort-method').value; const albumMode = state.chartType === 'albums';
    const before = contentSnapshot();
    if (method === 'manual') { delete state.orders[editKey()]; save(); record('恢复手动顺序', before); render(); return; }
    const ordered = [...currentItems];
    const original = new Map(ordered.map((item, index) => [chartItemKey(item, state.chartType), index]));
    if (method === 'rating-desc' || method === 'rating-asc') {
      ordered.sort((a, b) => {
        const av = rating(a, albumMode), bv = rating(b, albumMode), missingA = av == null || av === '', missingB = bv == null || bv === '';
        if (missingA !== missingB) return missingA ? 1 : -1;
        if (missingA) return original.get(chartItemKey(a, state.chartType)) - original.get(chartItemKey(b, state.chartType));
        const score = state.ratingMode === 'stars' ? Number(av) : levels().indexOf(String(av));
        const other = state.ratingMode === 'stars' ? Number(bv) : levels().indexOf(String(bv));
        return (method === 'rating-desc' ? other - score : score - other) || original.get(chartItemKey(a, state.chartType)) - original.get(chartItemKey(b, state.chartType));
      });
    } else {
      const collator = new Intl.Collator(['zh-CN', 'en'], {numeric: true, sensitivity: 'base'});
      const sortValue = item => {
        const prefix = albumMode ? `album:${item.id}` : `item:${item.id}:${item.localId ?? item.position}`;
        return method === 'artist'
          ? edits()[`${prefix}:artist`] ?? (item.artists || []).map(x => x.name).join(' ')
          : edits()[`${prefix}:name`] ?? item.name ?? '';
      };
      ordered.sort((a, b) => {
        const av = sortValue(a), bv = sortValue(b);
        return collator.compare(av, bv) || original.get(chartItemKey(a, state.chartType)) - original.get(chartItemKey(b, state.chartType));
      });
    }
    state.orders[editKey()] = ordered.map(item => chartItemKey(item, state.chartType)); selected.clear(); page = 0; save(); record('应用排序', before); render(); showStatus('排序已应用，可继续手动拖拽调整。');
  }
  $('sort-method').addEventListener('change', applySort);
  installChartDrag({
    active: () => sorting,
    selection: () => selected,
    select: updateSelection,
    move: (target, after) => {
      const order = currentItems.map(item => chartItemKey(item, state.chartType));
      const next = moveChartSelection(order, selected, target, after);
      if (next === order) return;
      const before = contentSnapshot();
      state.orders[editKey()] = next;
      save(); record('调整顺序', before); render();
    }
  });
  function seasonControl() {
    const holder = $('season-choices'); holder.replaceChildren();
    seasons.forEach(id => {
      const button = text('button', `season-choice season-choice--${id}`, window.THEMES?.[id]?.name || id);
      button.type = 'button'; button.dataset.season = id; button.setAttribute('aria-pressed', String(state.season === id));
      button.addEventListener('click', event => { event.preventDefault(); state.theme = 'seasonal'; state.season = id; save(); render(); }); holder.append(button);
    });
  }
  function galleryControl() {
    const holder = $('gallery-variant-choices'); holder.replaceChildren();
    [['framed', '装裱'], ['simple', '简单']].forEach(([id, name]) => {
      const button = text('button', 'season-choice', name);
      button.type = 'button'; button.dataset.variant = id; button.setAttribute('aria-pressed', String(state.galleryVariant === id));
      button.addEventListener('click', event => { event.preventDefault(); state.galleryVariant = id; save(); render(); }); holder.append(button);
    });
  }
  // Collapsing the controls is temporary UI state and must not reset the
  // current page, the poster content, or any of the saved issue settings.
  let issueCollapsed = false;
  function syncIssuePanel() {
    const open = ThemeRegistry.isIssue(state.theme) && !issueCollapsed;
    const panel = $('issue-options');
    panel.hidden = !open;
    for (const button of $('issue-themes').querySelectorAll(':scope > .theme-choice')) {
      const expanded = open && state.theme === button.dataset.theme;
      button.setAttribute('aria-expanded', String(expanded));
      // Move the shared controls only on a theme switch so edits retain focus.
      if (expanded && button.nextElementSibling !== panel) button.after(panel);
    }
  }
  themes.forEach(theme => {
    const button = text('button', `theme-choice theme-choice--${theme.id}`, '');
    button.type = 'button'; button.dataset.theme = theme.id;
    if (theme.families) button.setAttribute('aria-controls', 'issue-options');
    // A miniature of the poster this theme produces, instead of an emoji badge.
    const swatch = text('span', 'theme-swatch', '');
    const swatchGrid = text('span', 'theme-swatch__grid', '');
    for (let index = 0; index < 6; index++) swatchGrid.append(text('span', 'theme-swatch__cell', ''));
    swatch.append(text('span', 'theme-swatch__title', ''), swatchGrid);
    button.append(swatch, text('strong', '', theme.name), text('small', '', theme.caption));
    button.addEventListener('click', () => {
      if (theme.families && state.theme === theme.id) {
        issueCollapsed = !issueCollapsed;
        syncIssuePanel();
        return;
      }
      issueCollapsed = false;
      if (theme.id !== state.theme && [state.theme, theme.id].some(ThemeRegistry.isIssue)) page = 0;
      if (theme.families && !ThemeRegistry.publication(state,theme.id).issueFixed) {
        state.art = 'covers';
        state.issueYear ||= new Date().getFullYear();
      }
      state.theme = theme.id; save(); render();
      // WebKit can leave the selected card above the viewport when the
      // previous panel collapses higher up the list.
      if (theme.families) button.scrollIntoView({block:'nearest'});
    });
    if (theme.id === 'local') button.hidden = true;
    if (theme.author) button.querySelector('small').textContent += ' · ' + theme.author;
    $(theme.id === 'local' ? 'local-choice' : theme.families ? 'issue-themes' : 'theme-options').append(button);
  });

  $('local-file').addEventListener('change', async event => {
    const input = event.target, file = input.files[0];
    if (!file) return;
    input.disabled = true;
    const target = state;
    try {
      const theme = await LocalTheme.read(file);
      if (target !== state) return;
      state.localTheme = theme;
      state.theme = 'local';
      page = 0;
      save(); render();
      $('local-message').textContent = '已应用「' + theme.name + '」';
    } catch (error) {
      $('local-message').textContent = error.message;
    } finally {
      input.value = '';
      input.disabled = false;
    }
  });

  // Initialize filter choices
  if (window.FILTER_EFFECTS) {
    const filterContainer = $('filter-choices');
    Object.entries(window.FILTER_EFFECTS).forEach(([key, filter]) => {
      const button = text('button', 'filter-choice', filter.name);
      button.type = 'button';
      button.dataset.filter = key;
      button.setAttribute('aria-pressed', state.filters.includes(key) ? 'true' : 'false');
      button.title = filter.description || '';
      button.addEventListener('click', () => {
        const index = state.filters.indexOf(key);
        if (index >= 0) {
          state.filters.splice(index, 1);
        } else {
          state.filters.push(key);
        }
        button.setAttribute('aria-pressed', state.filters.includes(key) ? 'true' : 'false');
        save();
        render();
      });
      filterContainer.append(button);
    });
  }

  $('theme-options').addEventListener('click', event => {
    const button = event.target.closest('.theme-choice');
    if (button?.dataset.theme === 'seasonal') $('season-options').hidden = false;
  });
  function activeTheme() { return state.theme === 'seasonal' ? (state.season || seasons[0]) : state.theme; }
  function addElement(element) { state.customElements ||= []; state.customElements.push({id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, x: 8, y: 28, width: 24, rotation: 0, layer: 'top', z: 20, scope: $('custom-scope').value, page: page + 1, ...element}); save(); render(); }
  $('custom-text-add').addEventListener('click', () => { const value = $('custom-text').value.trim(); if (!value) return; addElement({kind: 'text', name: value.slice(0, 20), text: value, width: 28, color: $('custom-ink').value}); $('custom-text').value = ''; });
  $('custom-text').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); $('custom-text-add').click(); } });
  $('custom-font').addEventListener('input', () => { const id = activeTheme(); state.themeOptions ||= {}; state.themeOptions[id] ||= {}; state.themeOptions[id].font = $('custom-font').value; save(); render(); });
  ['custom-ink', 'custom-accent'].forEach(id => $(id).addEventListener('input', () => { const key = id === 'custom-ink' ? 'ink' : 'accent', themeId = activeTheme(); state.themeOptions ||= {}; state.themeOptions[themeId] ||= {}; state.themeOptions[themeId][key] = $(id).value; save(); render(); }));
  $('custom-image').addEventListener('change', async () => { const file = $('custom-image').files?.[0]; if (!file) return; try { const data = await ChartAssets.normalize(file); addElement({kind:'image', name:file.name, data}); } catch (error) { showStatus(error.message, true); } finally { $('custom-image').value = ''; } });
  function renderCustomControls() { const id = activeTheme(), options = state.themeOptions?.[id] || {}; $('season-options').hidden = state.theme !== 'seasonal'; seasonControl(); $('gallery-options').hidden = state.theme !== 'gallery'; galleryControl(); $('custom-font').value = options.font || ''; $('custom-ink').value = options.ink || (ThemeRegistry.isIssue(id) ? '#171518' : '#302d26'); $('custom-accent').value = options.accent || (ThemeRegistry.isIssue(id) ? issuePalette(state).accent : '#b34f36'); const list = $('custom-elements'); list.replaceChildren(...(state.customElements || []).map((item, index) => { const row = text('div','custom-element-row',''); const label = text('span','custom-element-name',`${item.kind === 'image' ? '图片' : '文字'} · ${item.name || '未命名'}`); const controls = text('div', 'custom-element-actions', '');
      const size = document.createElement('input'); size.type='range'; size.min='5'; size.max='70'; size.step='1'; size.value=String(item.width || 24); size.title='大小'; size.setAttribute('aria-label','调整大小'); size.addEventListener('input',()=>{item.width=Number(size.value); const node=document.querySelector(`[data-custom-id="${CSS.escape(item.id)}"]`); if(node) node.style.width=`${item.width}%`;}); size.addEventListener('change',save);
      const rotate = document.createElement('input'); rotate.type='range'; rotate.min='-180'; rotate.max='180'; rotate.step='1'; rotate.value=String(item.rotation || 0); rotate.title='旋转'; rotate.setAttribute('aria-label','调整旋转角度'); rotate.addEventListener('input',()=>{item.rotation=Number(rotate.value); const node=document.querySelector(`[data-custom-id="${CSS.escape(item.id)}"]`); if(node) node.style.transform=`rotate(${item.rotation}deg)`;}); rotate.addEventListener('change',save);
      const layer = document.createElement('select'); layer.title='图层'; layer.setAttribute('aria-label','图层位置'); layer.innerHTML='<option value="top">最上层</option><option value="bottom">最底层</option>'; layer.value=item.layer || ((item.z || 5) <= 1 ? 'bottom' : 'top'); layer.addEventListener('change',()=>{item.layer=layer.value; item.z=layer.value==='top'?20:0; save(); render();});
      controls.append(size, rotate, layer);
      if (item.kind === 'text') { const color=document.createElement('input'); color.type='color'; color.value=item.color || '#302d26'; color.title='文字颜色'; color.setAttribute('aria-label','文字颜色'); color.addEventListener('input',()=>{item.color=color.value; const node=document.querySelector(`[data-custom-id="${CSS.escape(item.id)}"]`); if(node) node.style.color=item.color; save();}); controls.append(color); }
      const remove = text('button','','删除'); remove.type='button'; remove.addEventListener('click',()=>{state.customElements.splice(index,1);save();render();}); controls.append(remove); row.append(label, controls); return row; })); }
  function installCustomElement(node, element, poster) {
    node.addEventListener('pointerdown', event => { if (event.button !== 0) return; event.preventDefault(); state.customElements.forEach(item => { item.selected = item.id === element.id; }); const start = {x: event.clientX, y: event.clientY, left: element.x ?? 72, top: element.y ?? 8}; node.setPointerCapture(event.pointerId); const move = e => { const rect = poster.getBoundingClientRect(); element.x = Math.max(0, Math.min(100 - (element.width || 18), start.left + (e.clientX - start.x) / rect.width * 100)); element.y = Math.max(0, Math.min(100 - 8, start.top + (e.clientY - start.y) / rect.height * 100)); node.style.left = `${element.x}%`; node.style.top = `${element.y}%`; }; const end = () => { node.releasePointerCapture?.(event.pointerId); node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', end); save(); render(); }; node.addEventListener('pointermove', move); node.addEventListener('pointerup', end); });
    node.addEventListener('dblclick', () => { const value = element.kind === 'text' ? window.prompt('修改装饰文字', element.text || '') : null; if (value != null) { element.text = value; element.name = value.slice(0,20); save(); render(); } });
  }
  [['chart-type', 'chartType'], ['poster-title', 'title'], ['poster-signature', 'signature'], ['poster-ratio', 'ratio'], ['poster-cover-mode', 'coverMode'], ['export-art', 'art'], ['editorial-palette', 'editorialPalette'], ['editorial-bg', 'editorialBg'], ['editorial-accent', 'editorialAccent']].forEach(([id, property]) => {
    const control = $(id), checkbox = control.type === 'checkbox';
    control[checkbox ? 'checked' : 'value'] = state[property];
    control.addEventListener('input', () => { state[property] = control[checkbox ? 'checked' : 'value']; const palettes = {acid:['#ddf23b','#da2578'],coral:['#ff604d','#7ee5ff'],violet:['#7e4be8','#f4ea3a'],mint:['#9be7c4','#a62662'],linen:['#eee2cf','#9d4336'],mist:['#ccdbe1','#25475e'],sage:['#ced7c5','#265343']};
      if (property === 'editorialPalette' && palettes[state.editorialPalette]) { [state.editorialBg, state.editorialAccent] = palettes[state.editorialPalette]; $('editorial-bg').value = state.editorialBg; $('editorial-accent').value = state.editorialAccent; }
      if (['editorialBg','editorialAccent'].includes(property)) { state.editorialPalette = 'custom'; $('editorial-palette').value = 'custom'; }
      if (property === 'chartType' || property === 'art') { page = 0; selected.clear(); } if (data && ['title', 'signature'].includes(property)) edits()[property] = state[property]; save(); render(); });
  });
  // The panel fields commit on every keystroke, so undo groups one focus session.
  [['poster-title', '榜单标题'], ['poster-signature', '署名']].forEach(([id, label]) => {
    const control = $(id); let before = null;
    control.addEventListener('focus', () => { before = contentSnapshot(); });
    control.addEventListener('blur', () => { record(`修改${label}`, before); before = null; });
  });
  const galleryDefaults = {margin: 3.5, gap: 1.6, size: 100};
  function syncGallery() {
    for (const [key, fallback] of Object.entries(galleryDefaults)) {
      const input = $('gallery-' + key);
      input.value = key === 'margin' ? galleryMargin(state) : state.galleryLayout?.[key] ?? fallback;
      $(key + '-value').textContent = input.value + '%';
    }
  }
  for (const key of Object.keys(galleryDefaults)) {
    $('gallery-' + key).addEventListener('input', event => {
      state.galleryLayout = {...state.galleryLayout, [key]: Number(event.target.value)};
      syncGallery(); save(); render({skipList:true});
    });
  }
  $('gallery-reset').addEventListener('click', () => {
    state.galleryLayout = {}; syncGallery(); save(); render({skipList:true});
  });
  syncGallery();
  // Preserve focus while editing text or flipping pages. Only rebuild the
  // choices when switching to a different collection.
  function syncEditions(series, family, variant) {
    const groups = $('issue-families'), variants = $('issue-variants'), swatches = $('issue-swatches');
    const groupKey = series.id + '.' + family.id;
    if (groups.dataset.series !== series.id) {
      groups.dataset.series = series.id;
      groups.hidden = series.families.length < 2;
      groups.replaceChildren(...series.families.map(f => {
        const btn = text('button','',f.label || series.name);
        btn.type = 'button';
        btn.dataset.family = f.id;
        btn.onclick = () => {
          ThemeRegistry.choose(state,f.id);
          page = 0; save(); render({skipList:true});
        };
        return btn;
      }));
    }
    const deck = variant.palettes ? groupKey+'.'+variant.id : series.id;
    if (swatches.dataset.deck !== deck) {
      swatches.dataset.deck = deck;
      swatches.replaceChildren(...(variant.palettes || series.palettes).map(palette => {
        const button = text('button', '', '');
        button.type = 'button';
        button.title = palette.name;
        button.setAttribute('aria-label', palette.name);
        button.dataset.palette = palette.id;
        for (const key of ['bg','panel']) button.style.setProperty('--sw-'+key, palette[key]);
        button.style.setProperty('--sw-text', palette.face);
        button.onclick = () => {
          state.issueColors[issuePaletteKey(state)] = palette.id;
          save(); render({skipList:true});
        };
        return button;
      }));
    }
    if (variants.dataset.group !== groupKey) {
      variants.dataset.group = groupKey;
      variants.hidden = $('issue-theme-label').hidden = family.variants.length < 2;
      $('issue-theme-label').textContent = family.label ? family.label + ' · 封面版式' : '子主题';
      variants.classList.toggle('labeled',Boolean(family.label));
      variants.replaceChildren(...family.variants.map(v => {
        const btn = text('button','',family.label ? v.id+' '+v.label : v.id);
        btn.type = 'button';
        btn.dataset.issueTheme = v.id;
        btn.dataset.cover = v.player || v.cover;
        btn.title = '封面类型 · ' + v.label;
        btn.onclick = () => {
          ThemeRegistry.choose(state,family.id,v.id);
          page = 0; save(); render({skipList:true});
        };
        return btn;
      }));
    }
    for (const btn of groups.children) btn.setAttribute('aria-pressed', String(btn.dataset.family === family.id));
    for (const btn of variants.children) btn.setAttribute('aria-pressed', String(btn.dataset.issueTheme === variant.id));
  }

  function applyBands(bands, position) {
    const saved = {...state.issueRanges};
    if (bands) {
      saved[state.chartType] = bands.map(({end, kind}, i) => ({
        kind, end:i === bands.length - 1 ? null : end
      }));
    } else delete saved[state.chartType];
    state.issueRanges = saved;
    page = position == null ? 0 : pageForItem(position);
    save(); render({skipList:true});
  }
  $('issue-reset').addEventListener('click', () => applyBands(null, null));

  function makeBandRow(i) {
    const row = text('div','issue-band','');
    const last = document.createElement('input');
    last.type = 'number';
    last.setAttribute('aria-label', `第 ${i+1} 段结束名次`);
    last.addEventListener('keydown', e => {
      if (e.key === 'Enter') last.blur();
    });
    const layoutSelect = document.createElement('select');
    layoutSelect.setAttribute('aria-label', `第 ${i+1} 段版式`);
    for (const [kind, layout] of Object.entries(issueLayouts)) {
      layoutSelect.add(new Option(`${layout.label} · ${layout.size} 项/页`, kind));
    }
    const split = text('button','','＋'), merge = text('button','','−');
    for (const button of [split,merge]) {
      button.type = 'button';
      button.title = button === split ? '拆分这一段' : '与相邻段合并';
      button.setAttribute('aria-label', `第 ${i+1} 段 · ${button.title}`);
    }
    last.addEventListener('change', () => {
      const bands = issueRanges(state, currentItems.length);
      const value = last.valueAsNumber;
      if (!last.checkValidity() || !Number.isInteger(value)) {
        last.value = bands[i].end;
        showStatus(`结束名次需为 ${last.min} 到 ${last.max} 之间的整数`, true);
        return;
      }
      bands[i].end = value;
      // Move later boundaries only if needed to keep at least one entry in every band.
      for (let j=i+1; j<bands.length; j++) bands[j].end = Math.max(bands[j].end, bands[j-1].end + 1);
      applyBands(bands, value - 1);
    });
    layoutSelect.addEventListener('change', () => {
      const bands = issueRanges(state, currentItems.length);
      bands[i].kind = layoutSelect.value;
      applyBands(bands, bands[i-1]?.end ?? 0);
    });
    split.addEventListener('click', () => {
      const bands = issueRanges(state, currentItems.length);
      const mid = Math.floor(((bands[i-1]?.end ?? 0) + bands[i].end) / 2);
      bands.splice(i,0,{kind:bands[i].kind, end:mid});
      applyBands(bands, mid);
    });
    merge.addEventListener('click', () => {
      const bands = issueRanges(state, currentItems.length);
      const position = bands[i-1]?.end ?? 0;
      bands.splice(i,1);
      applyBands(bands, position);
    });
    row.append(text('span','',''),last,layoutSelect,split,merge);
    return row;
  }

  function syncBands(plan) {
    const bands = issueRanges(state,currentItems.length);
    $('issue-section-count').textContent = `${bands.length} 段 · 共 ${plan.length} 页`;
    const rows = $('issue-ranges');
    while (rows.childElementCount > bands.length) rows.lastChild.remove();
    bands.forEach(({end,kind}, i) => {
      if (!rows.children[i]) rows.append(makeBandRow(i));
      const [label,last,select,split,merge] = rows.children[i].children;
      const first = (bands[i-1]?.end ?? 0) + 1;
      label.textContent = `${first} –`;
      last.value = end;
      last.min = first;
      last.max = currentItems.length - (bands.length - 1 - i);
      last.readOnly = i === bands.length - 1;
      last.title = last.readOnly ? '自动排到最后一名' : '修改结束名次';
      select.value = kind;
      split.disabled = first === end;
      merge.disabled = bands.length === 1;
    });
  }

  // Browsing someone else's project must never write it into the editor draft.
  function playerDesign(id,metal,base=state) {
    const design={...base,theme:'playback',art:'covers',
      issueColors:{...base.issueColors,'playback.flow.03':metal}};
    ThemeRegistry.choose(design,'flow',id);
    return design;
  }
  function collection(project) {
    const source=project ? project.playlist : data;
    const base=project ? project.design : state;
    if(!source) return null;
    const albums=base.chartType==='albums';
    const key=String(source.playlist.id)+(albums ? ':albums' : '');
    const fields=base.textEdits?.[key] || {};
    const items=project ? applyChartOrder(chartData(source,base).items,base.orders[key] || [],base.chartType) : currentItems;
    if(!items.length)return null;
    const selection={...base,theme:'playback'};
    const {variant}=ThemeRegistry.selection(selection);
    ThemeRegistry.choose(selection,'flow','03');
    const range=PlaybackFlow.playback(items.length,base.flowPlayback?.[key]);
    const title=fields.title ?? source.playlist.name ?? '';
    return {
      id:variant.id,metal:issuePalette(selection).id,range,albums,
      build(id,metal) {
        const design={...playerDesign(id,metal,base),ratio:'portrait',customElements:[]};
        const plan=issuePages(design,items.length);
        return buildPoster({
          state:design,items,format:plan[0],page:0,pages:plan.length,playback:range,
          selectedTheme:'playback',albumMode:albums,defaultTitle:()=>title,titleSize:()=>'',
          editable:(tag,cls,fallback,field)=>text(tag,cls,fields[field] ?? fallback)
        });
      },
      // A share copy is a snapshot of just the visible chart, including edited
      // names and order. No other charts, image sources or draft metadata.
      snapshot(id,metal) {
        const rows=items.map((item,i)=>{
          const key=albums ? 'album:'+item.id : 'item:'+item.id+':'+(item.localId ?? item.position ?? i+1);
          return {name:fields[key+':name'] ?? item.name ?? '未匹配歌曲',
            artist:fields[key+':artist'] ?? (item.artists || []).map(a=>a.name).join(' / '),
            rank:fields[key+':rank'],cover:item.album?.cover,duration:albums ? 0 : Number(item.duration)||0};
        });
        return {title,albums,rows,id,metal,range,showRanks:base.showRanks!==false,coverMode:base.coverMode};
      }
    };
  }
  PlaybackRoom.connect({
    collection,
    apply(id,metal) {
      state=playerDesign(id,metal);
      page=0;
      issueCollapsed=false;
      $('export-art').value='covers';
      save(); render();
      $('tab-theme').click();
    }
  });

  function flowPlayback() {
    return PlaybackFlow.playback(currentItems.length,state.flowPlayback?.[editKey()]);
  }
  function syncMotion(flow) {
    const playback=flow && flowPlayback();
    let summary='始终使用特刊首页';
    if (flow) {
      const {start,end,reverse,duration}=playback;
      for (const [key,value] of [['flow-start',start],['flow-end',end]]) {
        $(key).max=currentItems.length;
        $(key).value=value;
      }
      $('flow-order').value=reverse ? 'reverse' : 'forward';
      $('flow-order').disabled=currentItems.length===1;
      summary=start===end ? '第 '+start+' 名' : '第 '+start+' 名 → 第 '+end+' 名';
      $('flow-summary').textContent=summary+' · '+duration+' 秒';
    }
    if (!$('motion-export').disabled) $('motion-hint').textContent=(flow ? playback.duration : 4)+
      ' 秒循环 · 无声 · 长边 1600 px。'+summary+'。录制时请保持此页可见。';
  }
  function setFlowPlayback(value) {
    const saved={...state.flowPlayback};
    if (value) saved[editKey()]=value;
    else delete saved[editKey()];
    state.flowPlayback=saved;
    save();
    render({skipList:true});
  }
  for (const key of ['start','end']) {
    const input=$('flow-'+key);
    input.addEventListener('change',()=>{
      if (!input.checkValidity() || !Number.isSafeInteger(input.valueAsNumber)) {
        syncMotion(true);
        showStatus('名次需为 1 到 '+currentItems.length+' 之间的整数',true);
        return;
      }
      const {start,end,reverse}=flowPlayback();
      setFlowPlayback({start,end,reverse,[key]:input.valueAsNumber});
    });
  }
  $('flow-order').addEventListener('change',()=>{
    const {start,end}=flowPlayback();
    setFlowPlayback({start:end,end:start,reverse:$('flow-order').value==='reverse'});
  });
  $('flow-reset').addEventListener('click',()=>setFlowPlayback(null));
  $('flow-pages').addEventListener('change', e => {
    const first=layout().start;
    state.flowPages=e.target.value;
    page=pageForItem(first);
    save(); render({skipList:true});
  });

  function syncIssue(format) {
    const {series,family,variant} = ThemeRegistry.selection(state);
    $('motion-preview').hidden = $('motion-options').hidden = !format.issue || !variant.motion;
    const flow=!!format.issue && variant.cover==='flow';
    $('flow-options').hidden=!flow;
    if (flow) $('flow-pages').value=state.flowPages;
    syncMotion(flow);
    syncIssuePanel();
    if (!ThemeRegistry.isIssue(state.theme)) return;
    syncEditions(series,family,variant);
    const publication = ThemeRegistry.publication(state);
    const player=series.id==='playback';
    $('issue-options').classList.toggle('playback-options',player);
    $('issue-colors').hidden=player && variant.player!=='pocket' && state.flowPages!=='pocket';
    $('issue-name').placeholder = series.name;
    $('issue-cover-type').hidden = !format.issue || Boolean(family.label);
    $('issue-cover-type').querySelector('strong').textContent = variant.label;
    $('issue-themes').querySelector('[data-theme="'+series.id+'"]').dataset.cover = variant.cover;
    $('issue-mode').querySelector('[value=continuous]').hidden = !variant.sequence;
    $('issue-mode').value = format.continuous ? 'continuous' : format.issue ? 'auto' : 'fixed';
    const hint = $('issue-sequence-hint');
    hint.hidden = !format.continuous;
    if (player) hint.hidden=true;
    else if (format.continuous) {
      const lead = variant.sequence.includeFront ? '封面已列出曲目，内页接排' : '独立封面，内页从第 1 名开始';
      hint.textContent = format.pages === 1 ? '全部曲目已在封面列出。'
        : `${lead}。内页每页最多 ${variant.sequence.size} 项。`;
    }
    if (document.activeElement !== $('issue-name')) $('issue-name').value = publication.issueName || '';
    if (document.activeElement !== $('issue-year')) $('issue-year').value = issueYear(state);
    $('issue-headline-edit').hidden = !format.issue;
    $('issue-clear').hidden = !publication.issueLogo;
    const jump = $('issue-jump');
    const plan = issuePages(state, currentItems.length);
    $('issue-sections').hidden = !plan || !!format.continuous;
    if (plan && !format.continuous) syncBands(plan);
    const palette = issuePalette(state);
    $('issue-color-name').textContent = (player ? '机身颜色 · ' : '特刊配色 · ') + palette.name;
    for (const btn of $('issue-swatches').children) {
      btn.setAttribute('aria-pressed', String(btn.dataset.palette === palette.id));
    }
    jump.replaceChildren(...Array.from({length:format.pages}, (_, i) =>
      new Option(`${i+1} / ${format.pages}  ${plan?.[i].label || ''}`, String(i))));
    jump.value = String(page);
  }
  $('issue-jump').addEventListener('change', e => { page = Number(e.target.value); render(); });
  $('issue-mode').addEventListener('change', e => {
    const publication = ThemeRegistry.publication(state);
    publication.issueFixed = e.target.value === 'fixed';
    if (issueThemeFor(state).sequence) publication.continuous = e.target.value === 'continuous';
    if (!publication.issueFixed) state.art = 'covers';
    page = 0; save(); render();
  });
  // The illustrated titles are SVG. Edit the source text in one place and
  // render the exact same lettering here, on the sheet and during export.
  const headlineDialog = $('headline-dialog');
  const headlineKey = () => 'issue:headline:' + ThemeRegistry.selection(state).key;
  const headlineInput = $('headline-text');
  const headlineTime = $('headline-time');
  function previewHeadline() {
    const draft = {...state, issueYear:headlineTime.value};
    const svg = issueTitleArt(draft,currentItems.length,headlineInput.value);
    $('headline-preview').replaceChildren(svg);
    headlineDialog.querySelector('[type=submit]').disabled = !headlineInput.value.trim();
  }
  function openHeadline() {
    const tape = issueThemeFor(state).cover === 'tape';
    const preview = $('headline-preview');
    const palette = issuePalette(state);
    for (const key of ['bg','panel','face','line','ink']) preview.style.setProperty('--issue-'+key, palette[key]);
    preview.style.color = state.themeOptions?.[state.theme]?.accent || (issueThemeFor(state).orbit ? palette.line : palette.face);
    preview.classList.toggle('is-tape',tape);
    headlineInput.rows = tape ? 2 : 4;
    headlineInput.value = edits()[headlineKey()] ?? issueTitleTemplate(state,currentItems.length);
    headlineTime.value = issueYear(state);
    $('headline-hint').textContent = tape ? '字带排成一行，右侧单独显示时间范围。'
      : '回车换行。保留 {时间} 和 {数量} 可随榜单自动更新。';
    previewHeadline();
    headlineDialog.showModal();
    headlineInput.focus();
  }
  $('issue-headline-edit').addEventListener('click',openHeadline);
  headlineDialog.addEventListener('input',previewHeadline);
  headlineDialog.addEventListener('close',()=> $('headline-preview').replaceChildren());
  $('headline-default').addEventListener('click',()=>{
    headlineInput.value = issueTitleTemplate(state,currentItems.length);
    previewHeadline();
  });
  $('headline-cancel').addEventListener('click',()=>headlineDialog.close());
  headlineDialog.querySelector('form').addEventListener('submit',e=>{
    e.preventDefault();
    const before = contentSnapshot();
    const value = headlineInput.value.trim();
    if (value === issueTitleTemplate(state,currentItems.length)) delete edits()[headlineKey()];
    else edits()[headlineKey()] = value;
    if (headlineTime.value !== issueYear(state)) state.issueYear = headlineTime.value.trim();
    headlineDialog.close();
    save(); record('编辑封面大标题',before); render({skipList:true});
  });
  for (const [id,key] of [['issue-name','issueName'], ['issue-year','issueYear']]) {
    let before;
    const input = $(id);
    input.addEventListener('focus', () => { before = contentSnapshot(); });
    input.addEventListener('input', () => {
      const model = key === 'issueName' ? ThemeRegistry.publication(state) : state;
      model[key] = input.value;
      save(); render({skipList:true});
    });
    input.addEventListener('blur', () => {
      if (key === 'issueYear') input.value = issueYear(state);
      record('修改特刊文字', before); before = null;
    });
  }
  $('issue-logo').addEventListener('change', async event => {
    const input = event.target, file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片');
      ThemeRegistry.publication(state).issueLogo = await ChartAssets.normalize(file, false, 512);
      save(); render({skipList:true});
    } catch (error) { showStatus(error.message, true); }
    finally { input.value = ''; input.disabled = false; }
  });
  $('issue-clear').addEventListener('click', () => {
    delete ThemeRegistry.publication(state).issueLogo; save(); render({skipList:true});
  });
  const layoutFields = {
    'list-order':'listOrder', 'list-columns':'listColumns', 'poster-ranks':'showRanks',
    'cover-ranks':'coverRanks', 'show-score':'showScore', 'poster-grid-mode':'gridMode', 'poster-gap':'gridGap'
  };
  function syncLayoutControls(format) {
    const isText = state.art === 'text';
    $('poster-info').value = format.issue ? 'caption' : isText ? 'text' : state.infoMode;
    $('poster-info').disabled = Boolean(format.issue);
    $('poster-grid-mode').disabled = $('poster-gap').disabled = Boolean(format.issue);
    $('export-art').value = state.art;
    $('list-settings').hidden = !format.list;
    $('cover-settings').hidden = isText;
    $('cover-ranks-label').hidden = !format.list || !state.showRanks;
    $('show-score-label').hidden = !state.ratingEnabled;
    $('poster-per-page').disabled = isText || Boolean(format.issue);
    for (const [id, key] of Object.entries(layoutFields)) {
      const node = $(id);
      node[node.type === 'checkbox' ? 'checked' : 'value'] = state[key];
    }
    const select = $('poster-per-page'), value = String(state.perPage);
    if (![...select.options].some(option => option.value === value)) select.add(new Option(value + ' 项',value));
    select.value = value;
    if (format.issue && state.theme==='playback') {
      $('layout-summary').textContent='资料库封面与'+$('flow-pages').selectedOptions[0].textContent+' · 共 '+format.pages+' 页';
      return;
    }
    if (format.issue) {
      $('layout-summary').textContent = `${format.continuous ? '连续海报' : '特刊自动分级'} · 共 ${format.pages} 页。要自定排版，请在「主题」切换到「常规排版」。`;
      return;
    }
    const parts = [isText ? `纯文字每页 ${format.count} 项` : `${format.columns} 列 × ${format.rows} 行`];
    if (format.list) parts.push(`${format.below ? '下方' : '右侧'}名单 ${format.listColumns} 列`);
    parts.push(`共 ${Math.max(1, Math.ceil(currentItems.length / format.count))} 页`);
    const dense = format.count > 100 || (format.list && format.listRows > 50);
    $('layout-summary').textContent = parts.join(' · ') + (dense ? '。文字较小，建议分栏或分页。' : '');
  }
  for (const [id, key] of Object.entries(layoutFields)) {
    $(id).addEventListener('change', ({target}) => {
      state[key] = target.type === 'checkbox' ? target.checked : target.value;
      save(); render({skipList:true});
    });
  }
  $('poster-info').addEventListener('change', ({target}) => {
    const first = layout().start;
    state.art = target.value === 'text' ? 'text' : 'covers';
    if (state.art === 'covers') {
      state.infoMode = target.value;
      state.labels = target.value === 'caption';
    }
    page = pageForItem(first);
    save(); render({skipList:true});
  });
  $('poster-per-page').addEventListener('change', ({target}) => {
    state.perPage = target.value === 'all' ? 'all' : Number(target.value);
    page = 0; save(); render({skipList:true});
  });
  $('page-prev').addEventListener('click', () => { page--; render(); });
  $('page-next').addEventListener('click', () => { page++; render(); });
  window.captureChartPages = (all, frontOnly = false) => {
    document.activeElement?.blur();
    if (CoverColors.busy) throw new Error('正在为封面取色，完成后再导出');
    if (!currentItems.length) throw new Error('请先导入可展示的作品');
    const plan = issuePages(state, currentItems.length);
    const count = layout(page, plan).pages;
    const numbers = all ? Array.from({length: count}, (_, i) => i) : [frontOnly ? 0 : page];
    return {
      title: edits().title ?? defaultTitle(), ratio: state.ratio,
      playback:frontOnly && ThemeRegistry.selection(state).variant.cover==='flow' ? flowPlayback() : null,
      snapshots: numbers.map(i => {
        const format = layout(i, plan);
        return {page:i + 1, poster:makePage(i, true, format), layout:format};
      })
    };
  };
  $('reset-poster-text').addEventListener('click', () => {
    if (!data) return;
    const before = contentSnapshot();
    delete state.textEdits[editKey()];
    state.title = data.playlist.name; state.signature = 'MY YEAR IN MUSIC';
    $('poster-title').value = state.title; $('poster-signature').value = state.signature;
    save(); record('恢复默认文字', before); render();
  });
  window.addEventListener('playlist-refresh', event => {
    for (const id of [String(event.detail), `${event.detail}:albums`]) { delete state.orders[id]; delete state.textEdits[id]; }
    save(); window.chartHistory.reset();
  });
  window.addEventListener('playlist-loaded', event => {
    data = event.detail;
    filterText = filterInput.value = '';
    openKey = null;
    if (data.preferredType) state.chartType = $('chart-type').value = data.preferredType;
    imported = true;
    page = 0;
    selected.clear();
    if (state.playlistId !== data.playlist.id) {
      state.title = data.playlist.name;
      state.playlistId = data.playlist.id;
      save();
    }
    window.chartHistory.reset();
    render();
  });
  window.addEventListener('playlist-updated', event => { if (data?.playlist.id === event.detail.playlist.id) { data = event.detail; imported = true; render(); } });
  window.addEventListener('playlist-cleared', () => { imported = false; data = sample; page = 0; selected.clear(); render(); });
  fetch('sample-playlist.json').then(response => { if (!response.ok) throw new Error('sample'); return response.json(); }).then(value => { sample = value; if (!imported) { data = sample; render(); window.showSamplePosters(value.items); } }).catch(() => { if (!imported) $('preview-source').textContent = '请导入歌单以开始预览'; });
  window.hasUserChart = () => imported;
  window.getProjectState = () => { document.activeElement?.blur(); return {playlist: structuredClone(data), design: structuredClone(state)}; };
  window.loadProjectState = async project => {
    issueCollapsed = false;
    const design = {...project.design};
    design.localTheme = (design.localTheme != null || design.theme === 'local') ? LocalTheme.validate(design.localTheme) : null;
    $('local-message').textContent = '';
    normalizePosterLayout(design);
    state = {...state, textEdits:{}, themeOptions:{}, galleryLayout:{}, issueLogo:null, issueYear:null, issueName:'', issueFixed:false, issueRanges:{}, issueColors:{}, flowPlayback:{}, issueTheme:'01', basicColor:null, chromaSort:'hue', ...design};
    syncGallery();
    if (!['framed', 'simple'].includes(state.galleryVariant)) state.galleryVariant = 'framed';
    for (const [id, property] of [['chart-type','chartType'],['poster-title','title'],['poster-signature','signature'],['poster-ratio','ratio'],['poster-cover-mode','coverMode'],['export-art','art'],['editorial-palette','editorialPalette'],['editorial-bg','editorialBg'],['editorial-accent','editorialAccent']]) {
      const control = $(id); control[control.type === 'checkbox' ? 'checked' : 'value'] = state[property];
    }
    renderCustomControls();
    $('rating-enabled').checked = Boolean(state.ratingEnabled); $('rating-settings').hidden = !state.ratingEnabled;
    $('rating-mode').value = state.ratingMode === 'levels' ? 'levels' : 'stars'; $('rating-levels').value = state.ratingLevels || '💣, C, B, A, A+';
    window.chartHistory.reset();
    save(); await window.updateImportedData(project.playlist, true);
  };
  window.appendChartPage = async result => {
    const before = contentSnapshot();
    const stored = window.updateImportedData(result);
    record('追加歌单', before);
    await stored;
  };
  window.addChartItem = async entry => {
    const before = contentSnapshot();
    data.items.push({...entry, localId: crypto.randomUUID(), position: data.items.length});
    if (String(data.playlist.id).startsWith('manual:')) data.sourceCount = data.playlist.count = data.items.length;
    const stored = window.updateImportedData(data);
    record('添加作品', before);
    await stored;
  };
  window.deleteChartItem = async (item, albumMode = false) => {
    if (!data?.items) return;
    const before = contentSnapshot();
    const removedKeys = new Set();
    if (albumMode) {
      const albumId = String(item.album?.id ?? item.id);
      data.items = data.items.filter(track => {
        const keep = String(track.album?.id ?? '') !== albumId;
        if (!keep) removedKeys.add(chartItemKey(track, 'songs'));
        return keep;
      });
      removedKeys.add(chartItemKey(item, 'albums'));
    } else {
      const index = data.items.findIndex(track => chartItemKey(track, 'songs') === chartItemKey(item, 'songs'));
      if (index < 0) return;
      data.items.splice(index, 1);
      removedKeys.add(chartItemKey(item, 'songs'));
    }
    if (String(data.playlist.id).startsWith('manual:')) data.sourceCount = data.playlist.count = data.items.length;
    if (data.coverOverrides) for (const key of removedKeys) {
      delete data.coverOverrides[key];
      delete data.coverOverrides[key.replace(/^song:/, 'album:')];
    }
    for (const key of removedKeys) { delete state.ratings[`songs:${key}`]; delete state.ratings[`albums:${key}`]; }
    for (const chartType of ['songs', 'albums']) {
      const id = `${data.playlist.id}${chartType === 'albums' ? ':albums' : ''}`;
      state.orders[id] = (state.orders[id] || []).filter(key => !removedKeys.has(key));
    }
    save();
    const stored = window.updateImportedData(data);
    record('删除作品', before);
    window.dispatchEvent(new CustomEvent('chart-deleted', {detail: {name: item.name || item.id}}));
    await stored;
  };
  if (window.EyeDropper) {
    $('pick-color').hidden = false;
    $('pick-color').addEventListener('click', async () => { try { const result = await new EyeDropper().open(); $('editorial-accent').value = result.sRGBHex; $('editorial-accent').dispatchEvent(new Event('input')); } catch (_) {} });
  }
  window.getCurrentChartSnapshot = () => {
    if (!data) return null;
    const albumMode = state.chartType === 'albums';
    const chart = chartData();
    const items = currentItems;
    return {title: edits().title ?? defaultTitle(), type: state.chartType, items: items.map((item, index) => {
      const itemKey = albumMode ? `album:${item.id}` : `item:${item.id}:${item.localId ?? item.position ?? index + 1}`;
      return {rank: index + 1, name: edits()[`${itemKey}:name`] ?? item.name ?? `未匹配歌曲 ${item.id}`, artists: edits()[`${itemKey}:artist`] ?? (item.artists || []).map(a => a.name).join(' / '), album: edits()[`${itemKey}:album`] ?? item.album?.name ?? '', sourceId: item.id};
    }), unresolved: chart.unresolved};
  };
})();
