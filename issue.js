// Existing projects store a number. New charts may describe any period.
function issueYear(state) {
  const value = state.issueYear;
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0,32);
  return String(Number.isInteger(value) ? value : new Date().getFullYear());
}

function issuePaletteKey(state) {
  // A Pocket sheet and a Pocket cover share the same hardware finish.
  if (state.theme==='playback' && state.flowPages==='pocket') return 'playback.flow.03';
  return ThemeRegistry.selection(state).key;
}

function issuePalette(state) {
  const {series,variant} = ThemeRegistry.selection(state);
  const palettes = variant.palettes || series.palettes;
  const id = state.issueColors?.[issuePaletteKey(state)];
  return palettes.find(p => p.id === id) || palettes.find(p => p.id === variant.palette);
}

function issueTitleTemplate(state, total) {
  return ThemeRegistry.selection(state).series.template(state,total);
}

function issueTitleArt(state, total, custom) {
  const period = issueYear(state);
  const template = typeof custom === 'string' && custom.trim() ? custom : issueTitleTemplate(state,total);
  const title = template.slice(0,96).replace(/\{(时间|数量)\}/g, (_,key)=>key === '数量' ? total : period);
  return ThemeRegistry.selection(state).series.headline(state,title,period);
}

function composeIssue({poster, head, grid, footer, state, format, total, albumMode, text, page, pages, editable, headline, editHeadline}) {
  const {series, family, variant} = ThemeRegistry.selection(state);
  const publication = ThemeRegistry.publication(state);
  // Old Kitschfork keys remain readable. New series own their editorial labels.
  const prefix = series.id === 'annual' ? 'issue:' : 'issue:' + series.id + ':';
  const palette = issuePalette(state);
  for (const key of ['bg','panel','face','line','ink']) poster.style.setProperty('--issue-' + key, palette[key]);
  poster.style.setProperty('--accent', state.themeOptions?.[series.id]?.accent || palette.accent);
  poster.style.setProperty('--lemon', palette.bg);
  const mast = text('div','issue-mast','');
  const badge = text('div','issue-brand','');
  if (publication.issueLogo) {
    const logo = new Image();
    logo.src = publication.issueLogo;
    logo.alt = '刊标';
    badge.append(logo);
  } else badge.append(text('i','issue-mark',''));
  badge.append(editable('strong','',series.name,'issueName','刊名', value=>{
    document.getElementById('issue-name').value = value;
  },{model:publication, limit:28}));
  poster.dataset.cover = variant.cover;
  if (variant.className) poster.classList.add(variant.className);
  let titleArt, holder;
  const drawTitle = () => {
    const svg = issueTitleArt(state,total,headline);
    if (editHeadline) {
      svg.setAttribute('role','button');
      svg.setAttribute('tabindex','0');
      svg.setAttribute('aria-haspopup','dialog');
      svg.addEventListener('click', editHeadline);
      svg.addEventListener('keydown', e=>{
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); editHeadline(); }
      });
    }
    if (titleArt) titleArt.replaceWith(svg);
    else holder.append(svg);
    titleArt = svg;
  };
  mast.append(badge, editable('span','issue-number',String(new Date().getFullYear()),'issueYear','时间范围',()=>{
    document.getElementById('issue-year').value = issueYear(state);
    if (holder) drawTitle();
  },{model:state, limit:32}));
  head.prepend(mast);
  if (!format.issue) return;
  const {issue, start, count} = format;
  poster.classList.add('issue', 'issue-' + issue);
  const title = head.querySelector('.poster-title');
  const signature = head.querySelector('[data-field="signature"]');
  const type = (albumMode ? 'ALBUM' : 'SONG') + (total === 1 ? '' : 'S');
  const folio = n => String(n).padStart(2, '0');
  const section = {
    front:variant.frontLabel || 'THE ANNUAL ISSUE', sheet:family.label?.toUpperCase() || series.name, lead:start ? 'SPOTLIGHT' : albumMode ? 'ALBUM OF THE YEAR' : 'SONG OF THE YEAR',
    focus:'IN FOCUS', notes:'LISTENING NOTES', chart:'THE SHORTLIST', index:'FULL INDEX'
  }[issue];
  const sectionKey = issue === 'lead' && start ? 'spotlight' : issue;
  const sheetPrefix = (issue === 'sheet' && family.id !== 'gallery') || (issue === 'front' && variant.frontLabel) ? prefix+family.id+':' : prefix;
  mast.insertBefore(editable('span','issue-section',section,sheetPrefix+'section:'+sectionKey,'栏目名'), mast.lastChild);
  head.replaceChildren(mast);
  footer.replaceChildren(signature, editable('span','', `${folio(page+1)}   /   ${folio(pages)}`,
    prefix+'folio:'+page,'当前页码文案'));
  if (issue === 'front') {
    footer.prepend(title);
    holder = series.composeFront({poster,grid,format,total,type,text,editable,variant,state});
    drawTitle();
  } else {
    const range = format.issue === 'index' || state.showRanks === false
      ? `${total} ${type}` : count === 1 ? `Nº ${folio(start+1)}` : `${folio(start+1)}—${folio(start+count)}`;
    const rangeNode = editable('span','issue-range',range,sheetPrefix+'range:'+issue+':'+start,'本页名次');
    if (issue === 'sheet') {
      footer.prepend(title);
      series.composeSheet({poster,grid,format,total,range:rangeNode,page,pages,variant,state,text,editable});
      return;
    }
    const ribbon = text('div','issue-ribbon','');
    ribbon.append(title, rangeNode);
    head.append(ribbon);
    if (issue === 'index') {
      grid.style.setProperty('--index-size', Math.min(2.1, 72 / format.rows, 4.5 / format.columns));
    }
  }
}
