(() => {
  const key = 'annual-playlist:design:v1';
  const themes = window.PLAYLIST_THEMES;
  const formats = {portrait: {columns: 3, rows: 4}, square: {columns: 4, rows: 3}, wide: {columns: 6, rows: 2}};
  let state = {theme: 'gallery', chartType: 'songs', ratio: 'portrait', coverMode: 'square', title: 'SOTY 2026', signature: 'MY YEAR IN MUSIC', labels: true, editorialPalette: 'acid', editorialBg: '#ddf23b', editorialAccent: '#da2578', art: 'covers', ratingEnabled: false, ratingMode: 'stars', ratingLevels: '💣, C, B, A, A+', ratings: {}, filters: [], perPage: 12};
  try { Object.assign(state, JSON.parse(localStorage.getItem(key)) || {}); } catch (_) {}
  if (!Array.isArray(state.filters)) state.filters = [];
  const seasons = window.PLAYLIST_SEASONS || ['spring', 'summer', 'autumn', 'winter'];
  if (seasons.includes(state.theme)) { state.season = state.theme; state.theme = 'seasonal'; }
  if (!themes.some(t => t.id === state.theme)) state.theme = themes[0].id;
  if (!seasons.includes(state.season)) state.season = seasons[0];
  if (!['framed', 'simple'].includes(state.galleryVariant)) state.galleryVariant = 'framed';
  if (!formats[state.ratio]) state.ratio = 'portrait';
  if (!['square', 'fill'].includes(state.coverMode)) state.coverMode = 'square';
  if (!['songs', 'albums'].includes(state.chartType)) state.chartType = 'songs';
  if (!state.textEdits || typeof state.textEdits !== 'object') state.textEdits = {};
  if (!Number.isInteger(state.perPage) || state.perPage < 1 || state.perPage > 60) state.perPage = 12;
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
  // Theme material as a decorative, synchronously decoded image node.
  const artImage = (className, src) => { const image = new Image(); image.className = `theme-art ${className}`; image.alt = ''; image.decoding = 'sync'; image.draggable = false; image.src = src; return image; };
  function save() { try { localStorage.setItem(key, JSON.stringify(state)); } catch (_) { showStatus('本地保存失败，请下载工程文件备份', true); } }
  // Cover pages follow the per-page setting; text-only pages keep their own grid.
  // A page is a fixed canvas, so a larger count widens the grid instead of
  // stacking more rows: covers keep their size and the last row is never ragged.
  function layout() {
    if (state.art === 'text') { const columns = state.ratio === 'wide' ? 3 : 2; return {columns, rows: 12, count: columns * 12}; }
    const base = formats[state.ratio];
    const ideal = Math.sqrt(state.perPage * base.columns / base.rows);
    const divisors = [];
    for (let candidate = 2; candidate <= 12; candidate++) if (state.perPage % candidate === 0) divisors.push(candidate);
    const columns = divisors.length ? divisors.reduce((best, candidate) => Math.abs(candidate - ideal) < Math.abs(best - ideal) ? candidate : best) : base.columns;
    return {columns, rows: Math.max(1, Math.ceil(state.perPage / columns)), count: state.perPage};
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
      title: state.title, signature: state.signature,
      items: [...data.items], coverOverrides: {...(data.coverOverrides || {})},
      sourceCount: data.sourceCount, count: data.playlist.count,
    };
  }
  function syncHistory() {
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
    data.items = [...snapshot.items];
    data.coverOverrides = {...snapshot.coverOverrides};
    data.sourceCount = snapshot.sourceCount; data.playlist.count = snapshot.count;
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
  function defaultTitle() { return state.chartType === 'albums' ? `${data.playlist.name} · 专辑榜` : data.playlist.name; }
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
      // Set the crop inline, not just via .is-full/.is-half class rules: SnapDOM
      // does not reliably capture a class-selector clip-path on an SVG child.
      const fraction = score >= index ? 1 : score >= index - .5 ? .5 : 0;
      fill.style.clipPath = `inset(0 ${(1 - fraction) * 100}% 0 0)`;
      shape.append(base, fill); star.append(shape);
      if (fraction === 1) star.classList.add('is-full');
      else if (fraction === .5) star.classList.add('is-half');
      container.append(star);
    }
  }
  function scaleRatingBadges(poster) {
    const width = poster.getBoundingClientRect().width;
    if (width) poster.style.setProperty('--rating-unit', `${width * 0.0135}px`);
  }
  const ratingResizeObserver = new ResizeObserver(() => {
    const poster = $('poster-mount').firstElementChild;
    if (poster) scaleRatingBadges(poster);
  });
  ratingResizeObserver.observe($('poster-mount'));
  function ratingNode(item, albumMode, compact = false) {
    const value = rating(item, albumMode);
    if (!state.ratingEnabled || value == null || value === '') return null;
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
  function editable(tag, className, fallback, field, label, onChange) {
    const node = text(tag, className, edits()[field] ?? fallback);
    node.contentEditable = sorting ? 'false' : 'plaintext-only';
    node.setAttribute('role', 'textbox');
    node.setAttribute('aria-label', `编辑${label}`);
    node.setAttribute('aria-multiline', 'false');
    node.dataset.placeholder = label;
    node.spellcheck = false;
    let original, before;
    const commit = () => {
      const value = node.textContent.replace(/[\r\n]+/g, ' ');
      edits()[field] = value;
      if (onChange) onChange(value);
      save();
    };
    node.addEventListener('focus', () => { original = node.textContent; before = contentSnapshot(); });
    node.addEventListener('input', commit);
    node.addEventListener('blur', () => { node.textContent = node.textContent.replace(/[\r\n]+/g, ' '); commit(); record('修改文字', before); before = null; });
    node.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Enter') { event.preventDefault(); node.blur(); }
      if (event.key === 'Escape') { event.preventDefault(); node.textContent = original; node.blur(); }
    });
    return node;
  }
  function chartData() {
    const chart = state.chartType === 'albums' ? buildAlbumChart(data.items) : {items: data.items.filter(item => item.kind !== 'album'), unresolved: []};
    const overrides = data.coverOverrides || {};
    chart.items = chart.items.map(item => {
      const cover = overrides[chartItemKey(item, state.chartType)];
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
  function render(options = {}) {
    if (!data) return;
    const selectedTheme = state.theme === 'seasonal' ? (state.season || seasons[0]) : state.theme;
    const albumMode = state.chartType === 'albums';
    const chart = chartData();
    const items = applyChartOrder(chart.items, state.orders[editKey()] || [], state.chartType);
    currentItems = items;
    document.body.classList.toggle('sorting-mode', sorting);
    $('list-browse').setAttribute('aria-pressed', String(!sorting));
    $('list-sort-toggle').setAttribute('aria-pressed', String(sorting));
    $('sort-bar').hidden = !sorting;
    $('list-filter-wrap').hidden = sorting;
    $('poster-per-page').disabled = state.art === 'text';
    $('sort-info').textContent = '拖动条目或右侧把手即可调整顺序，勾选可多选；聚焦把手后按 ↑ / ↓ 也能移动。修改即时保存。';
    $('album-summary').hidden = !albumMode;
    $('album-summary').textContent = `从 ${data.items.length} 首歌曲提取 ${items.length} 张专辑，按首次出现排序。${chart.unresolved.length ? `${chart.unresolved.length} 首缺少专辑信息，未纳入专辑榜；可在下方导入列表查看。` : ''}${items.some(item => item.artistSource === 'tracks') ? '部分音乐人来自已导入歌曲，可能不是完整专辑署名，可点击修改。' : ''}`;
    $('poster-title').value = edits().title ?? defaultTitle();
    $('poster-signature').value = edits().signature ?? 'MY YEAR IN MUSIC';
    const config = window.THEMES?.[selectedTheme];
    const theme = config ? {...themes.find(t => t.id === selectedTheme), id: selectedTheme, name: config.name, kicker: config.kicker} : themes.find(t => t.id === selectedTheme) || themes[0];
    const artwork = config?.artwork && state.art !== 'text' ? config.artwork : null;
    const framed = theme.id === 'gallery' && state.galleryVariant === 'framed';
    const format = layout(), count = format.count;
    const pages = Math.max(1, Math.ceil(items.length / count));
    page = Math.max(0, Math.min(page, pages - 1));
    document.querySelectorAll('.theme-choice').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === state.theme)));
    const poster = text('article', `poster poster--${theme.id} ratio--${state.ratio} covers--${state.coverMode}${framed ? ' poster--framed' : ''}${state.labels || state.art === 'text' ? '' : ' hide-labels'}${state.art === 'text' ? ' poster-text-only' : ''}`, '');
    const custom = state.themeOptions?.[theme.id] || {};
    if (custom.font) poster.classList.add(`font-${custom.font}`);
    if (custom.ink) poster.style.setProperty('--ink', custom.ink);
    if (custom.accent) poster.style.setProperty('--accent', custom.accent);
    if (state.theme === 'editorial') { poster.style.setProperty('--paper', state.editorialBg); poster.style.setProperty('--accent', state.editorialAccent); }
    if (custom.accent) poster.style.setProperty('--custom-accent', custom.accent);
    if (custom.ink) poster.style.setProperty('--ink', custom.ink);
    // Keep seasonal artwork as regular image nodes. CSS background images are
    // rendered in the live preview but are not embedded reliably by SnapDOM
    // in Safari, mobile browsers, and Edge exports.
    if (config?.artwork?.background) poster.append(artImage('theme-art-background', config.artwork.background));
    $('editorial-colors').hidden = selectedTheme !== 'editorial';
    renderCustomControls();
    poster.style.setProperty('--columns', format.columns);
    poster.style.setProperty('--rows', format.rows);
    const head = text('div', 'poster-head', '');
    const title = editable('h2', 'poster-title', defaultTitle(), 'title', '榜单标题', value => {
      state.title = value; $('poster-title').value = value;
      title.style.fontSize = titleSize(value);
    });
    title.style.fontSize = titleSize(title.textContent);
    const subtitle = text('div', 'poster-subtitle', '');
    subtitle.append(editable('span', '', `${items.length} ${albumMode ? 'ALBUMS' : 'TRACKS'}`, 'count', '作品数量文案'), editable('span', 'poster-separator', ' / ', 'separator', '分隔文字'), editable('span', '', 'MY YEAR IN MUSIC', 'signature', '署名', value => { state.signature = value; $('poster-signature').value = value; }));
    head.append(editable('div', 'poster-kicker', theme.kicker, 'kicker', '页眉'), title, subtitle);
    const grid = text('div', 'poster-grid', '');
    items.slice(page * count, (page + 1) * count).forEach((item, index) => {
      const rank = page * count + index + 1;
      const card = text('figure', 'poster-item', '');
      const slot = text('div', 'poster-cover-slot', '');
      const frame = text('div', 'poster-cover', '');
      frame.append(text('span', 'cover-placeholder', '♪'));
      if (artwork?.frame) frame.append(artImage('theme-art-frame', artwork.frame(rank)));
      const url = item.album?.cover;
      if (state.art !== 'text' && url && (/^https?:\/\//.test(url) || /^data:image\//.test(url))) {
        const image = new Image(); image.alt = item.album?.name || item.name || '专辑封面'; image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => { image.style.visibility = 'hidden'; }); image.src = url; frame.append(image);
      }
      const itemKey = albumMode ? `album:${item.id}` : `item:${item.id}:${item.position ?? rank}`;
      const rankNode = editable('span', 'poster-rank', String(rank).padStart(2, '0'), `${itemKey}:rank`, '排名文案');
      if (artwork?.ornament) { const source = artwork.ornament(rank); if (source) frame.append(artImage('theme-art-ornament', source)); }
      (artwork?.layers || []).forEach(layer => ({card, slot, frame}[layer.parent] || frame).append(text('span', `theme-art-layer ${layer.className}`, '')));
      const rankInCaption = state.art === 'text' || artwork?.rankInCaption || framed;
      if (!rankInCaption) frame.append(rankNode);
      const badge = ratingNode(item, albumMode, state.art === 'text'); if (badge) frame.append(badge);
      const caption = text('figcaption', 'poster-caption', '');
      if (rankInCaption) caption.append(rankNode);
      const name = item.name || `未匹配歌曲 ${item.id}`;
      caption.append(editable('div', 'poster-song', name, `${itemKey}:name`, albumMode ? '专辑名' : '歌名'), editable('div', 'poster-artist', (item.artists || []).map(a => a.name).join(' / ') || '待补全', `${itemKey}:artist`, '音乐人'));
      slot.append(frame);
      card.title = `${rank}. ${name}${albumMode ? ` · 歌单内 ${item.tracks.length} 首：${item.tracks.map(track => track.name).join(' / ')}` : ''}`; card.append(slot, caption); grid.append(card);
    });
    const footer = text('div', 'poster-footer', '');
    footer.append(editable('span', '', 'SELECTED WITH LOVE', 'footer', '页脚'), editable('span', '', `${String(page + 1).padStart(2, '0')} / ${String(pages).padStart(2, '0')}`, `page:${page}`, '当前页码文案'));
    poster.append(head, grid, footer); $('poster-mount').replaceChildren(poster);
    // The stage sizes the preview from the poster aspect ratio, so narrow
    // screens keep the whole poster visible instead of cropping it.
    document.documentElement.style.setProperty('--poster-ar', state.ratio === 'square' ? 1 : state.ratio === 'wide' ? 16 / 9 : .75);

    // Apply theme decorations using new theme system
    if (window.applyTheme && window.THEMES && window.THEMES[theme.id]) {
      const activeFilters = state.filters || [];
      window.applyTheme(poster, theme.id, activeFilters);
    }

    scaleRatingBadges(poster);
    (state.customElements || []).forEach(element => {
      if (element.scope === 'page' && Number(element.page) !== page + 1) return;
      const node = element.kind === 'text' ? text('div', 'custom-poster-element custom-poster-text', element.text || '') : new Image();
      if (element.kind !== 'text' && !element.data) return;
      if (element.selected) node.classList.add('is-selected');
      node.dataset.customId = element.id;
      if (element.kind !== 'text') { node.src = element.data; node.alt = element.name || '自定义装饰'; node.draggable = false; }
      node.style.left = `${element.x ?? 8}%`; node.style.top = `${element.y ?? 28}%`; node.style.width = `${element.width ?? 24}%`; node.style.height = element.height ? `${element.height}%` : (element.kind === 'text' ? 'auto' : 'auto'); node.style.minHeight = element.kind === 'text' ? '2.5cqw' : '4cqw'; node.style.zIndex = String(Math.max(10, element.z ?? 5)); node.style.transform = `rotate(${element.rotation || 0}deg)`;
      if (element.kind === 'text') { node.style.color = element.color || 'var(--ink)'; node.style.fontFamily = element.font || ''; }
      poster.append(node); installCustomElement(node, element, poster);
    });
    $('page-info').textContent = items.length ? `第 ${page + 1} / ${pages} 页 · 每页最多 ${count} ${albumMode ? '张' : '首'}` : '暂无可展示的作品';
    $('page-prev').disabled = page === 0; $('page-next').disabled = page === pages - 1;
    if (!options.skipList) renderList(items, albumMode);
    $('preview-source').textContent = `${imported ? '你的歌单' : '示例歌单'} / ${data.playlist.name}`;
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
  function renderList(items, albumMode) {
    $('result').hidden = false;
    $('playlist-name').textContent = `${data.playlist.name} · ${albumMode ? '专辑榜' : '歌曲榜'}`;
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
      const field = albumMode ? `album:${item.id}` : `item:${item.id}:${item.position ?? index + 1}`;
      // Editing here writes the same fields the poster reads, so the preview
      // follows without rebuilding the row the caret is in.
      const refresh = () => render({skipList: true});
      info.append(
        editable('div', 'song-name', item.name ?? `未匹配歌曲 ${item.id}`, `${field}:name`, albumMode ? '专辑名' : '歌名', refresh),
        editable('div', 'artist', (item.artists || []).map(a => a.name).join(' / '), `${field}:artist`, '音乐人', refresh)
      );
      info.append(albumMode
        ? text('div', 'album', `歌单内 ${item.tracks.length} 首歌曲`)
        : editable('div', 'album', item.album?.name || '专辑信息待补全', `${field}:album`, '专辑', refresh));
      const coverTools = text('div', 'row-tools', '');
      coverTools.hidden = true;
      const file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*'; file.className = 'cover-file'; file.id = `cover-file-${index}`;
      const upload = text('label', 'cover-action', '上传封面'); upload.htmlFor = file.id;
      const urlInput = document.createElement('input'); urlInput.className = 'cover-url'; urlInput.placeholder = 'Last.fm / 图片 URL'; urlInput.value = item.album?.sourceCover || (item.album?.cover?.startsWith('http') ? item.album.cover : '');
      const applyUrl = text('button', 'cover-action', '使用 URL'); applyUrl.type = 'button';
      const setCover = async (cover, source = '') => {
        const before = contentSnapshot();
        data.coverOverrides ||= {};
        data.coverOverrides[chartItemKey(item, state.chartType)] = {data: cover, source};
        await window.updateImportedData(data);
        record('更换封面', before);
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
          showStatus(`已删除${albumMode ? '专辑' : '歌曲'}「${item.name || item.id}」`);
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
    page = Math.floor((rank - 1) / layout().count);
    render();
    document.querySelector(`#songs .song[data-rank="${rank}"]`)?.scrollIntoView({block: 'center'});
    showStatus(`已定位到第 ${rank} 位`);
  });
  function setSorting(value) {
    if (sorting === value) return;
    sorting = value; selected.clear(); openKey = null;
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
      ordered.sort((a, b) => {
        const av = method === 'artist' ? (a.artists || []).map(x => x.name).join(' ') : a.name || '';
        const bv = method === 'artist' ? (b.artists || []).map(x => x.name).join(' ') : b.name || '';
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
  themes.forEach(theme => {
    const button = text('button', `theme-choice theme-choice--${theme.id}`, '');
    button.type = 'button'; button.dataset.theme = theme.id;
    // A miniature of the poster this theme produces, instead of an emoji badge.
    const swatch = text('span', 'theme-swatch', '');
    const swatchGrid = text('span', 'theme-swatch__grid', '');
    for (let index = 0; index < 6; index++) swatchGrid.append(text('span', 'theme-swatch__cell', ''));
    swatch.append(text('span', 'theme-swatch__title', ''), swatchGrid);
    button.append(swatch, text('strong', '', theme.name), text('small', '', theme.caption));
    button.addEventListener('click', () => { state.theme = theme.id; save(); render(); });
    $('theme-options').append(button);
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
  function renderCustomControls() { const id = activeTheme(), options = state.themeOptions?.[id] || {}; $('season-options').hidden = state.theme !== 'seasonal'; seasonControl(); $('gallery-options').hidden = state.theme !== 'gallery'; galleryControl(); $('custom-font').value = options.font || ''; $('custom-ink').value = options.ink || '#302d26'; $('custom-accent').value = options.accent || '#b34f36'; const list = $('custom-elements'); list.replaceChildren(...(state.customElements || []).map((item, index) => { const row = text('div','custom-element-row',''); const label = text('span','custom-element-name',`${item.kind === 'image' ? '图片' : '文字'} · ${item.name || '未命名'}`); const controls = text('div', 'custom-element-actions', '');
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
  [['chart-type', 'chartType'], ['poster-title', 'title'], ['poster-signature', 'signature'], ['poster-ratio', 'ratio'], ['poster-cover-mode', 'coverMode'], ['poster-labels', 'labels'], ['export-art', 'art'], ['editorial-palette', 'editorialPalette'], ['editorial-bg', 'editorialBg'], ['editorial-accent', 'editorialAccent']].forEach(([id, property]) => {
    const control = $(id), checkbox = control.type === 'checkbox';
    control[checkbox ? 'checked' : 'value'] = state[property];
    control.addEventListener('input', () => { state[property] = control[checkbox ? 'checked' : 'value']; const palettes = {acid:['#ddf23b','#da2578'],coral:['#ff604d','#7ee5ff'],violet:['#7e4be8','#f4ea3a'],mint:['#9be7c4','#a62662']};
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
  function syncPerPageControl() {
    const select = $('poster-per-page'), value = String(state.perPage);
    if (![...select.options].some(option => option.value === value)) { const option = document.createElement('option'); option.value = value; option.textContent = value; select.append(option); }
    select.value = value;
  }
  syncPerPageControl();
  $('poster-per-page').addEventListener('change', () => { state.perPage = Number($('poster-per-page').value) || 12; page = 0; save(); render(); showStatus(`每页 ${state.perPage} 项，共 ${Math.max(1, Math.ceil(currentItems.length / state.perPage))} 页。`); });
  $('page-prev').addEventListener('click', () => { page--; render(); });
  $('page-next').addEventListener('click', () => { page++; render(); });
  window.captureChartPages = (all, capture) => {
    if (!data || !currentItems.length) throw new Error('请先导入可展示的作品');
    document.activeElement?.blur();
    const originalPage = page;
    const format = layout();
    const pageCount = Math.ceil(currentItems.length / format.count);
    const snapshots = [];
    const title = edits().title ?? defaultTitle();
    try {
      for (const number of all ? Array.from({length: pageCount}, (_, i) => i) : [page]) {
        page = number; render();
        snapshots.push({page: number + 1, ...capture($('poster-mount').firstElementChild)});
      }
    } finally { page = originalPage; render(); }
    return {title, snapshots};
  };
  // Export needs to switch the live poster to each page in turn so SnapDOM
  // captures the right DOM, then restore whatever the user was viewing.
  window.getPosterPage = () => page;
  window.setPosterPage = value => { page = value; render(); };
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
  window.addEventListener('playlist-loaded', event => { data = event.detail; if (data.preferredType) { state.chartType = data.preferredType; $('chart-type').value = state.chartType; } imported = true; page = 0; selected.clear(); if (state.playlistId !== data.playlist.id) { state.title = data.playlist.name; state.playlistId = data.playlist.id; $('poster-title').value = state.title; save(); } window.chartHistory.reset(); render(); });
  window.addEventListener('playlist-updated', event => { if (data?.playlist.id === event.detail.playlist.id) { data = event.detail; render(); } });
  window.addEventListener('playlist-cleared', () => { imported = false; data = sample; page = 0; selected.clear(); render(); });
  fetch('sample-playlist.json').then(response => { if (!response.ok) throw new Error('sample'); return response.json(); }).then(value => { sample = value; if (!imported) { data = sample; render(); } }).catch(() => { if (!imported) $('preview-source').textContent = '请导入歌单以开始预览'; });
  window.getProjectState = () => { document.activeElement?.blur(); return {playlist: structuredClone(data), design: structuredClone(state)}; };
  window.loadProjectState = async project => {
    state = {...state, ...project.design};
    if (!Number.isInteger(state.perPage) || state.perPage < 1 || state.perPage > 60) state.perPage = 12;
    if (!['framed', 'simple'].includes(state.galleryVariant)) state.galleryVariant = 'framed';
    for (const [id, property] of [['chart-type','chartType'],['poster-title','title'],['poster-signature','signature'],['poster-ratio','ratio'],['poster-cover-mode','coverMode'],['poster-labels','labels'],['export-art','art'],['editorial-palette','editorialPalette'],['editorial-bg','editorialBg'],['editorial-accent','editorialAccent']]) {
      const control = $(id); control[control.type === 'checkbox' ? 'checked' : 'value'] = state[property];
    }
    syncPerPageControl();
    renderCustomControls();
    $('rating-enabled').checked = Boolean(state.ratingEnabled); $('rating-settings').hidden = !state.ratingEnabled;
    $('rating-mode').value = state.ratingMode === 'levels' ? 'levels' : 'stars'; $('rating-levels').value = state.ratingLevels || '💣, C, B, A, A+';
    window.chartHistory.reset();
    save(); await window.updateImportedData(project.playlist, true);
  };
  window.addChartItem = async entry => {
    const before = contentSnapshot();
    data.items.push({...entry, position: data.items.length}); data.sourceCount = data.items.length; data.playlist.count = data.items.length;
    await window.updateImportedData(data);
    record('添加作品', before);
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
      const index = data.items.findIndex(track => String(track.id) === String(item.id) && Number(track.position) === Number(item.position));
      if (index < 0) return;
      data.items.splice(index, 1);
      removedKeys.add(chartItemKey(item, 'songs'));
    }
    data.sourceCount = data.items.length;
    data.playlist.count = data.items.length;
    if (data.coverOverrides) for (const key of removedKeys) {
      delete data.coverOverrides[key];
      delete data.coverOverrides[key.replace(/^song:/, 'album:')];
    }
    for (const key of removedKeys) { delete state.ratings[`songs:${key}`]; delete state.ratings[`albums:${key}`]; }
    for (const chartType of ['songs', 'albums']) {
      const id = `${data.playlist.id}${chartType === 'albums' ? ':albums' : ''}`;
      state.orders[id] = (state.orders[id] || []).filter(key => !removedKeys.has(key));
    }
    await window.updateImportedData(data);
    record('删除作品', before);
    window.dispatchEvent(new CustomEvent('chart-deleted', {detail: {name: item.name || item.id}}));
  };
  if (window.EyeDropper) {
    $('pick-color').hidden = false;
    $('pick-color').addEventListener('click', async () => { try { const result = await new EyeDropper().open(); $('editorial-accent').value = result.sRGBHex; $('editorial-accent').dispatchEvent(new Event('input')); } catch (_) {} });
  }
  window.getCurrentChartSnapshot = () => {
    if (!data) return null;
    const albumMode = state.chartType === 'albums';
    const chart = chartData();
    const items = applyChartOrder(chart.items, state.orders[editKey()] || [], state.chartType);
    return {title: edits().title ?? defaultTitle(), type: state.chartType, items: items.map((item, index) => {
      const itemKey = albumMode ? `album:${item.id}` : `item:${item.id}:${item.position ?? index + 1}`;
      return {rank: index + 1, name: edits()[`${itemKey}:name`] ?? item.name ?? `未匹配歌曲 ${item.id}`, artists: edits()[`${itemKey}:artist`] ?? (item.artists || []).map(a => a.name).join(' / '), album: edits()[`${itemKey}:album`] ?? item.album?.name ?? '', sourceId: item.id};
    }), unresolved: chart.unresolved};
  };
})();
