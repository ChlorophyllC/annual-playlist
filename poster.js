// All layouts use the same 1600-unit long edge. Zoom only scales the stage.
function posterSize(ratio) {
  if (ratio === 'wide') return {width: 1600, height: 900};
  return {width: ratio === 'square' ? 1600 : 1200, height: 1600};
}

function styleWallpaper(layer, {mode, tileWidth, opacity}) {
  layer.dataset.mode = mode;
  layer.dataset.tileWidth = tileWidth;
  layer.style.opacity = opacity / 100;
  layer.style.backgroundSize = mode === 'tile' ? tileWidth + '% auto'
    : mode === 'fill' ? '100% 100%' : 'cover';
  layer.style.backgroundRepeat = mode === 'tile' ? 'repeat' : 'no-repeat';
  layer.style.backgroundPosition = mode === 'tile' ? 'left top' : 'center';
}

// One layout for the interactive poster and detached export pages.
function buildPoster({
  state, items, page, format, pages, albumMode, selectedTheme, exporting, wallpaper,
  defaultTitle, titleSize, editable, ratingNode, imported, review, headline, editHeadline, playback
}) {
  const $ = id => document.getElementById(id);
  const text = (tag, className, content) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = content;
    return node;
  };
  const count = format.count;
  const start = format.start ?? page * count;
  const front = format.issue === 'front', indexPage = format.issue === 'index';
  const artImage = (className, src) => { const image = new Image(); image.className = `theme-art ${className}`; image.alt = ''; image.decoding = 'sync'; image.draggable = false; image.src = src; return image; };
  const local = selectedTheme === 'local' ? state.localTheme : null;
  const config = ThemeRegistry.catalog[local?.base || selectedTheme];
  const theme = {...config, id:selectedTheme};
  const artwork = config?.artwork && state.art !== 'text' ? config.artwork : null;
  const framed = theme.id === 'gallery' && state.galleryVariant === 'framed';
  const poster = text('article', `poster poster--${theme.id} ratio--${state.ratio} covers--${state.coverMode}${framed ? ' poster--framed' : ''}${format.issue || state.labels || state.art === 'text' ? '' : ' hide-labels'}${state.art === 'text' ? ' poster-text-only' : ''}`, '');
  if (theme.id === 'gallery') {
    const layout = state.galleryLayout || {};
    const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    poster.style.setProperty('--gallery-margin', galleryMargin(state) + 'cqw');
    poster.style.setProperty('--gallery-gap', clamp(layout.gap, .6, 3, 1.6) + 'cqw');
    poster.style.setProperty('--gallery-size', clamp(layout.size, 85, 130, 100) / 100);
  }
  const captions = !front || theme.frontCaptions;
  const allowRating = !indexPage && (!front || (format.includeFront && issueThemeFor(state).frontRatings));
  const numbered = captions && state.showRanks !== false;
  if (!numbered) poster.classList.add('no-ranks');
  if (format.mosaic) poster.classList.add('poster-mosaic');
  if (format.list) poster.classList.add(format.below ? 'list-below' : 'list-right');
  if (format.large) poster.classList.add('poster-featured');
  if (format.gap === 0) poster.classList.add('no-gaps');
  if (!format.mosaic && format.gap != null && (state.gridGap !== 'auto' || !format.classicGrid)) {
    poster.style.setProperty('--tile-gap', (format.gap / format.columns) + 'cqw');
    poster.classList.add('custom-gap');
  }
  if (state.art !== 'text' && !format.issue && !format.mosaic && !format.classicGrid) {
    poster.classList.add('dense-captions');
    const scale = Math.min(1, 6 / format.columns, (state.ratio === 'wide' ? 4 : 7) / format.rows);
    poster.style.setProperty('--caption-scale', scale);
  }
  if (local) {
    poster.classList.add('poster--'+local.base);
    poster.style.setProperty('--paper',local.paper);
    theme.kicker = local.kicker;
  }
  const custom = local || state.themeOptions?.[theme.id] || {};
  if (custom.font) poster.classList.add(`font-${custom.font}`);
  if (custom.ink) poster.style.setProperty('--ink', custom.ink);
  if (custom.accent) poster.style.setProperty('--accent', custom.accent);
  if (theme.id === 'editorial') { poster.style.setProperty('--paper', state.editorialBg); poster.style.setProperty('--accent', state.editorialAccent); }
  if (custom.accent) poster.style.setProperty('--custom-accent', custom.accent);
  if (custom.ink) poster.style.setProperty('--ink', custom.ink);
  if (config?.artwork?.background) poster.append(artImage('theme-art-background', config.artwork.background));
  poster.style.setProperty('--columns', format.columns);
  poster.style.setProperty('--rows', format.rows);
  const head = text('div', 'poster-head', '');
  const title = editable('h2', 'poster-title', defaultTitle(), 'title', '榜单标题', value => {
    state.title = value; $('poster-title').value = value;
    $('playlist-name').textContent = value;
    window.updateWorkspaceStatus(value, state.chartType, items.length, !imported);
    title.style.fontSize = titleSize(value);
  });
  title.style.fontSize = titleSize(title.textContent);
  const subtitle = text('div', 'poster-subtitle', '');
  subtitle.append(editable('span', '', `${items.length} ${albumMode ? 'ALBUMS' : 'TRACKS'}`, 'count', '作品数量文案'), editable('span', 'poster-separator', ' / ', 'separator', '分隔文字'), editable('span', '', 'MY YEAR IN MUSIC', 'signature', '署名', value => { state.signature = value; $('poster-signature').value = value; }));
  head.append(editable('div', 'poster-kicker', theme.kicker, local ? 'local:kicker:' + local.kicker : 'kicker', '页眉'), title, subtitle);
  const grid = text('div', 'poster-grid', '');
  const pageItems = items.slice(start, start + count);
  // Anchor each strip to its existing grid track, including a partial last row.
  if (artwork?.filmRows && format.classicGrid && format.gap !== 0) {
    grid.classList.add('film-grid');
    for (let i = 0; i < pageItems.length; i += format.columns) {
      const strip = text('span', 'film-strip', '');
      strip.setAttribute('aria-hidden', 'true');
      strip.style.gridRow = `${i / format.columns + 1} / span 1`;
      grid.append(strip);
    }
  }
  const sheet = text('div', 'poster-sheet', '');
  const directory = text('div', 'poster-directory', '');
  if (format.mosaic) {
    sheet.style.setProperty('--spacing', format.gap / 100);
    sheet.append(grid);
    if (format.list) {
      sheet.style.setProperty('--grid-share', format.gridShare);
      directory.style.setProperty('--list-columns', format.listColumns);
      directory.style.setProperty('--list-rows', format.listRows);
      sheet.append(directory);
    }
  }
  pageItems.forEach((item, index) => {
    const rank = start + index + 1;
    const card = text('figure', 'poster-item', '');
    if (index < format.large) card.classList.add('featured-cover');
    const slot = text('div', 'poster-cover-slot', '');
    const frame = text('div', 'poster-cover', '');
    frame.append(text('span', 'cover-placeholder', '♪'));
    if (artwork?.frame) frame.append(artImage('theme-art-frame', artwork.frame(rank)));
    const url = item.album?.cover;
    if (!indexPage && state.art !== 'text' && url && (/^https?:\/\//.test(url) || /^data:image\//.test(url))) {
      const image = new Image(); image.alt = item.album?.name || item.name || '专辑封面'; image.referrerPolicy = 'no-referrer';
      if (exporting) {
        image.dataset.cover = url;
        image.dataset.entry = rank + '. ' + (item.name || image.alt);
      }
      else {
        image.addEventListener('error', () => { image.style.visibility = 'hidden'; });
        image.src = url;
      }
      frame.append(image);
    }
    const itemKey = albumMode ? `album:${item.id}` : `item:${item.id}:${item.localId ?? item.position ?? rank}`;
    frame.dataset.jacket=itemKey;
    const rankNode = numbered && editable('span', 'poster-rank', String(rank).padStart(2, '0'), `${itemKey}:rank`, '排名文案');
    if (artwork?.ornament) { const source = artwork.ornament(rank); if (source) frame.append(artImage('theme-art-ornament', source)); }
    (artwork?.layers || []).forEach(layer => ({card, slot, frame}[layer.parent] || frame).append(text('span', `theme-art-layer ${layer.className}`, '')));
    const rankInCaption = format.issue || state.art === 'text' || (!format.mosaic && (artwork?.rankInCaption || framed));
    const badge = allowRating && ratingNode(item, albumMode, state.art === 'text', format.list);
    const caption = text('figcaption', 'poster-caption', '');
    if (numbered && !format.list) (rankInCaption ? caption : frame).append(rankNode);
    if (badge && !format.list) frame.append(badge);
    const name = item.name || `未匹配歌曲 ${item.id}`;
    if (!format.mosaic || format.list) {
      const title = editable('div', 'poster-song', name, `${itemKey}:name`, albumMode ? '专辑名' : '歌名');
      const artist = editable('div', 'poster-artist', (item.artists || []).map(a => a.name).join(' / ') || '待补全', `${itemKey}:artist`, '音乐人');
      if (format.list) {
        const line = text('div', 'directory-line', '');
        if (numbered) {
          rankNode.className = 'directory-rank';
          line.append(rankNode);
          if (state.coverRanks) {
            const copy = text('span','poster-rank',rankNode.textContent);
            rankNode.addEventListener('input', () => { copy.textContent = rankNode.textContent; });
            rankNode.addEventListener('blur', () => { copy.textContent = rankNode.textContent; });
            frame.append(copy);
          }
        }
        const separator = text('span', 'directory-dash', '—');
        if (state.listOrder === 'name') line.append(title);
        else if (state.listOrder === 'artist') line.append(artist, separator, title);
        else line.append(title, separator, artist);
        if (badge) line.append(badge);
        // Link the pair visually even when all numbering is turned off.
        if (!exporting) {
          const highlight = active => {
            card.classList.toggle('is-linked', active);
            line.classList.toggle('is-linked', active);
          };
          for (const node of [card, line]) {
            node.addEventListener('pointerenter', () => highlight(true));
            node.addEventListener('pointerleave', () => highlight(false));
          }
          line.addEventListener('focusin', () => highlight(true));
          line.addEventListener('focusout', () => highlight(false));
        }
        directory.append(line);
      } else caption.append(title, artist);
    }
    if (format.issue && !front && !indexPage && !format.continuous) {
      const note = review(itemKey);
      if (typeof note === 'string' && note.trim()) caption.append(editable('p', 'issue-review', note.trim(), itemKey + ':review', '短评', null, {limit:40}));
    }
    slot.append(frame);
    card.title = `${numbered ? rank + '. ' : ''}${name}${albumMode ? ` · 歌单内 ${item.tracks.length} 首：${item.tracks.map(track => track.name).join(' / ')}` : ''}`;
    if (!indexPage) card.append(slot);
    if (!format.mosaic && captions) card.append(caption);
    grid.append(card);
  });
  const footer = text('div', 'poster-footer', '');
  const imprint = {vinyl:'LP   /   33 ⅓ RPM     •     HIGH FIDELITY', swiss:'MUSIC SELECTION    /    CHART SERIES'};
  footer.append(editable('span', '', imprint[local?.base || theme.id] || 'SELECTED WITH LOVE', 'footer', '页脚'), editable('span', '', `${String(page + 1).padStart(2, '0')} / ${String(pages).padStart(2, '0')}`, `page:${page}`, '当前页码文案'));
  poster.append(head, format.mosaic ? sheet : grid, footer);
  if (theme.id === 'basic') {
    const paper = state.basicColor || '#f7f7f5';
    poster.style.setProperty('--paper',paper);
    const [r,g,b] = paper.slice(1).match(/../g).map(n=>parseInt(n,16));
    if (!custom.ink && r*.299+g*.587+b*.114<140) poster.style.setProperty('--ink','#ffffff');
  }
  if (wallpaper && wallpaperThemes.includes(theme.id)) {
    const classes = 'poster-wallpaper ' + theme.id + '-wallpaper';
    const layer = exporting ? artImage(classes, wallpaper) : text('div', classes, '');
    layer.setAttribute('aria-hidden', 'true');
    if (!exporting) layer.style.backgroundImage = `url("${wallpaper}")`;
    styleWallpaper(layer, state.wallpapers[theme.id]);
    poster.classList.add('has-wallpaper');
    poster.prepend(layer);
  }
  if (theme.id === 'chroma') CoverColors.decorate(poster,footer,pageItems,text);
  if (format.issue && config.compose) {
    config.compose({poster,head,grid,footer,state,format,pageItems,page,pages,albumMode,text,playback});
  } else if (ThemeRegistry.isIssue(theme.id) && !config.compose) {
    poster.classList.add('poster--annual');
    composeIssue({poster, head, grid, footer, state, format, total:items.length, albumMode, text, page, pages, editable, headline, editHeadline});
  }
  // Apply theme decorations using new theme system
  if (window.applyTheme && window.THEMES && window.THEMES[theme.id]) {
    const activeFilters = state.filters || [];
    window.applyTheme(poster, theme.id, activeFilters);
  }

  poster.style.setProperty('--rating-unit', `${posterSize(state.ratio).width * 0.0135}px`);
  return poster;
}

// One set of boundaries for the web inspector and layered still exports.
// Retain the layout boxes even when the user hides their contents.
const PosterParts = (() => {
  const groups = [
    ['titles','主标题','.poster-title,.issue-panel > svg,.studio-headline > svg,.orbit-title > svg,.type-title > svg,.tape-headline,.pb-title'],
    ['mast','刊头与副标题','.poster-kicker,.poster-subtitle > [data-field],.issue-mast [data-field],.issue-range,.issue-number'],
    ['names','作品名与短评','.poster-song,.issue-review,.pb-song'],
    ['artists','音乐人','.poster-artist,.directory-dash,.pb-artist'],
    ['credits','页脚与署名','.poster-footer > [data-field]:not(.poster-title),.pb-total,.pb-folio,.pb-summary'],
    ['numbers','序号与评分','.poster-rank,.poster-rating,.step-rank,.directory-rank'],
    ['covers','作品封面','.poster-cover > img:not(.theme-art),.cover-placeholder']
  ];
  function collect(poster) {
    const seen=new Map();
    const parts=groups.map(([id,label,selector])=>{
      const nodes=[...poster.querySelectorAll(selector)];
      const entries=new Map();
      for (const node of nodes) {
        const frame=node.closest('.poster-cover');
        const link=id==='covers' && frame;
        let key=link?.dataset?.partKey;
        if (!key) {
          const source=link ? frame.dataset.jacket : node.dataset.field || node.classList[0];
          const base='@'+id+'/'+(source || 'part');
          const index=seen.get(base)||0;
          seen.set(base,index+1);
          key=base+'/'+index;
          if (link) frame.dataset.partKey=key;
        }
        node.dataset.printKey=key;
        if (!entries.has(key)) entries.set(key,{id:key,kind:'native',group:id,label,nodes:[],node});
        const entry=entries.get(key);
        entry.nodes.push(node);
        if (node.tagName==='IMG') entry.node=node;
      }
      return {id,label,nodes,items:[...entries.values()]};
    }).filter(g=>g.nodes.length);
    return parts;
  }
  function apply(groups,hidden) {
    const off=new Set(hidden);
    for (const {id,nodes} of groups) {
      for (const node of nodes) node.toggleAttribute('data-print-hidden',off.has(id)||off.has(node.dataset.printKey));
    }
  }
  // Bottom to top. Runs already in template order can share a single paint
  // pass, regardless of the number of records on the page.
  function stack(groups,items,order=[]) {
    const base=groups.flatMap(g=>g.items);
    const priority=item=>item.group==='numbers'?2:item.group==='covers'?1:0;
    base.sort((a,b)=>priority(a)-priority(b));
    base.forEach((entry,index)=>entry.index=index);
    const lookup=new Map([...base,...items].map(item=>[item.id,item]));
    const saved=[];
    for (const id of order) {
      if (lookup.has(id)) {saved.push(lookup.get(id));lookup.delete(id);}
    }
    const all=[...base.filter(entry=>lookup.has(entry.id)),...saved,...items.filter(item=>lookup.has(item.id))];
    const runs=[{native:[]}];
    for (const item of all) {
      if (item.kind!=='native') { runs.push({item});continue; }
      const last=runs.at(-1).native;
      if (!last || last.at(-1)?.index>item.index) runs.push({native:[item]});
      else last.push(item);
    }
    const [, ...above]=runs;
    return {all,above,lifted:above.flatMap(run=>run.native?.map(item=>item.id)||[])};
  }
  return {collect,apply,stack};
})();
