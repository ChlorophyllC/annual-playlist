(() => {
// The cover stock and title block are independent of the lighter reading pages.
// Both decks follow background hue. Keep the tape inks and the saved IDs.
const issuePalettes = [
  {id:'signal', name:'信号红', bg:'#fb2918', panel:'#f6f1e5', face:'#ef2919', accent:'#cd2617', line:'#ffc7ad', ink:'#fff5e4'},
  {id:'sun', name:'橘子汽水', bg:'#ff9446', panel:'#ffeb55', face:'#45392e', accent:'#bf4e16', line:'#985226', ink:'#281c12'},
  {id:'pop', name:'柠檬粉', bg:'#f4dc47', panel:'#fffaf0', face:'#ef268a', accent:'#e61d79', line:'#f64699', ink:'#181619'},
  {id:'acid', name:'荧光黄', bg:'#e4fb18', panel:'#f3f3ec', face:'#1e1d1b', accent:'#464b20', line:'#282723', ink:'#171711'},
  {id:'olive', name:'橄榄黑', bg:'#252b1d', panel:'#597325', face:'#f7f5df', accent:'#567124', line:'#99b553', ink:'#f5f5e9'},
  {id:'moss', name:'苔绿橙', bg:'#49533c', panel:'#f1efdf', face:'#e7480a', accent:'#c63b0c', line:'#ff6e25', ink:'#fff8df'},
  {id:'pulse', name:'电光紫', bg:'#533be5', panel:'#1c1a21', face:'#eeecf5', accent:'#553cda', line:'#b9b0ff', ink:'#ffffff'},
  {id:'cherry', name:'樱桃红', bg:'#ff61c8', panel:'#cc3034', face:'#fff0df', accent:'#cf2636', line:'#ffeac2', ink:'#30122b'}
];
const wavePalettes = [
  {id:'signal', name:'信号红', bg:'#e75240', panel:'#747474', face:'#e5e4e1', accent:'#be3929', line:'#d9d8d6', ink:'#211f1e'},
  {id:'sun', name:'橘子汽水', bg:'#ec8e52', panel:'#eed751', face:'#555451', accent:'#af4922', line:'#696461', ink:'#2b2826'},
  {id:'pop', name:'柠檬粉', bg:'#d4c84d', panel:'#e6e5e2', face:'#ec4eb9', accent:'#bf226c', line:'#ef57bd', ink:'#252424'},
  {id:'acid', name:'荧光黄', bg:'#d9eb37', panel:'#d5d4d2', face:'#242425', accent:'#495226', line:'#303030', ink:'#232321'},
  {id:'moss', name:'苔绿橙', bg:'#646c4f', panel:'#d5d4d2', face:'#e9541a', accent:'#ba4118', line:'#ed662a', ink:'#f1f0ed'},
  {id:'olive', name:'橄榄黑', bg:'#252821', panel:'#708932', face:'#dcdcd7', accent:'#597023', line:'#97ae58', ink:'#e6e6df'},
  {id:'pulse', name:'电光紫', bg:'#6351df', panel:'#232223', face:'#d9d8d7', accent:'#5440c3', line:'#d0cfcd', ink:'#f5f4ef'},
  {id:'cherry', name:'樱桃红', bg:'#ea60b7', panel:'#e94c3d', face:'#deddda', accent:'#c23835', line:'#dbd9d6', ink:'#282326'}
];

// Measure a single type size for the whole block. Short lines keep their
// natural right edge, including when the headline is edited.
function issueHeadline(lines) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = '900 200px Impact, "Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const metrics = lines.map(line => {
    const m = ctx.measureText(line);
    return {line,m,width:Math.max(1,m.actualBoundingBoxLeft + m.actualBoundingBoxRight),
      height:Math.max(1,m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)};
  });
  const width = Math.max(...metrics.map(row=>row.width));
  const gap = 6, pad = 9;
  const height = metrics.reduce((sum,row)=>sum+row.height+gap,-gap);
  svg.setAttribute('viewBox', `0 0 ${width+2*pad} ${height+2*pad}`);
  svg.setAttribute('preserveAspectRatio','xMinYMid meet');
  svg.setAttribute('aria-label', lines.join(' '));
  const paper = document.createElementNS(ns,'rect');
  paper.setAttribute('width',width+2*pad);
  paper.setAttribute('height',height+2*pad);
  paper.setAttribute('fill','var(--issue-panel)');
  svg.append(paper);
  let top = pad;
  for (const row of metrics) {
    const node = document.createElementNS(ns, 'text');
    node.style.font = ctx.font;
    node.setAttribute('x',pad+row.m.actualBoundingBoxLeft);
    node.setAttribute('y',top+row.m.actualBoundingBoxAscent);
    node.textContent = row.line;
    svg.append(node);
    top += row.height + gap;
  }
  return svg;
}

// Keep joined characters (including combining marks) on the same moving tile.
const issueGraphemes = new Intl.Segmenter(undefined,{granularity:'grapheme'});
function tapePeriodLines(period) {
  // Only a standalone year is split between digits. Keep dates and words
  // together for labels such as “2000至今”, “2026年7月” and “Summer 2026”.
  if (/^\d{4}$/.test(period)) return [period.slice(0,2),period.slice(2)];
  const dated = period.match(/^(\d{4}年?)(?:\s*)(\D.*|\d{1,2}月.*)$/);
  if (dated) return [dated[1],dated[2]];
  const words = period.split(/\s+/);
  if (words.length > 1) {
    const mid = Math.ceil(words.length/2);
    return [words.slice(0,mid).join(' '),words.slice(mid).join(' ')];
  }
  const chars = [...issueGraphemes.segment(period)].map(s=>s.segment);
  if (chars.length <= 3 || /^[a-z0-9]+$/i.test(period)) return [period];
  const mid = Math.ceil(chars.length/2);
  return [chars.slice(0,mid).join(''),chars.slice(mid).join('')];
}

function tapeHeadline(title, period) {
  const node = tag => document.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg = node('svg');
  svg.classList.add('tape-headline');
  svg.setAttribute('aria-label', title + ' ' + period);
  const ctx = document.createElement('canvas').getContext('2d');
  const font = '400 180px "Helvetica Neue", Arial, sans-serif';
  ctx.font = font;
  const cap = ctx.measureText('H').actualBoundingBoxAscent;
  const height = cap + 30;
  const steps = [12,-11,4,-16,6,17,-9,-16,9,-4,14];
  let x = 0, space = 0;
  // Fit both the advance and the actual ink in each strip. Otherwise a
  // descender or CJK glyph can cross the crop used by the video encoder.
  function block(lines, isPeriod) {
    const metrics = lines.map(s=>ctx.measureText(s));
    const maxWidth = Math.max(...metrics.map(m=>Math.max(m.width, m.actualBoundingBoxLeft+m.actualBoundingBoxRight)));
    const ascent = Math.max(cap,...metrics.map(m=>m.actualBoundingBoxAscent));
    const descent = Math.max(0,...metrics.map(m=>m.actualBoundingBoxDescent));
    const lineHeight = height / lines.length;
    const scale = Math.min(isPeriod ? .48 : 1, (lineHeight-10)/(ascent+descent),
      isPeriod ? 260 / maxWidth : 1);
    const width = Math.ceil(maxWidth * scale) + space + (isPeriod ? 10 : 2);
    const group = node('g');
    const step = steps[svg.childElementCount % steps.length];
    group.setAttribute('transform', 'translate(' + x + ' ' + (20 + step) + ')');
    const paper = node('rect');
    paper.setAttribute('width', width);
    paper.setAttribute('height', height);
    group.append(paper);
    lines.forEach((s,j)=>{
      const glyph = node('text');
      glyph.style.font = font;
      const m = metrics[j];
      const left = (width + space + (m.actualBoundingBoxLeft-m.actualBoundingBoxRight)*scale)/2;
      const baseline = (j+.5)*lineHeight + (ascent-descent)*scale/2;
      glyph.setAttribute('transform','translate(' + left + ' ' + baseline + ') scale(' + scale + ')');
      glyph.textContent = s;
      group.append(glyph);
    });
    svg.append(group);
    x += width;
    space = 0;
  }
  for (const {segment} of issueGraphemes.segment(title.trim())) {
    if (/^\s+$/.test(segment)) space = 24;
    else block([segment], false);
  }
  x += 16;
  block(tapePeriodLines(period), true);
  svg.setAttribute('viewBox','0 0 ' + x + ' ' + (height + 40));
  return svg;
}

// Repeat short charts only inside the cover artwork. The first sleeve can
// start on the first full row, leaving the end of the strip above the crop.
function fillSleeves(grid,slots,bleed=0) {
  const originals = [...grid.children];
  if (!originals.length) return;
  for (let i=originals.length; i<slots; i++) {
    const copy = originals[i % originals.length].cloneNode(true);
    copy.setAttribute('aria-hidden','true');
    grid.append(copy);
  }
  if (bleed) grid.prepend(...[...grid.children].slice(-bleed));
}

function composeTape({grid, format, total, type, text, editable}) {
  const stage = text('div','tape-stage','');
  grid.replaceWith(stage);
  fillSleeves(grid,format.slots);
  [...grid.children].forEach((card,i)=>{
    card.style.setProperty('--direction', Math.floor(i/format.columns)%2 ? 1 : -1);
  });
  const frame = text('div','tape-frame','');
  frame.setAttribute('aria-hidden','true');
  for (let i=0; i<format.rows; i++) {
    const row = text('div','tape-marks','');
    for (let j=0; j<7; j++) row.append(text('i','issue-mark',''));
    frame.append(row);
  }
  const count = editable('span','tape-count',String(total).padStart(2,'0') + '  /  ' + type,
    'issue:count','封面角标');
  stage.append(grid, frame, count);
  return stage;
}

ThemeRegistry.register({
  id:'annual', name:'Kitschfork', caption:'年度乐评特刊', kicker:'THE YEAR IN MUSIC',
  families:[{id:'covers', variants:[
    {id:'01', cover:'wave', label:'声波拼贴', palette:'pop', palettes:wavePalettes, motion:true},
    {id:'02', cover:'tape', className:'issue-tape', label:'错位字带', palette:'signal', motion:true}
  ]}],
  palettes:issuePalettes,
  frontLayout(state,variant) {
    const wide = state.ratio === 'wide', tape = variant.cover === 'tape';
    if (tape) return wide ? {columns:4,rows:2,slots:8} : {columns:3,rows:4,slots:12};
    // Reserve the title first. The rest of the grid forms a sleeve strip.
    if (wide) return {columns:6,rows:4,slots:14};
    return state.ratio==='portrait' ? {columns:5,rows:7,slots:22} : {columns:5,rows:5,slots:16};
  },
  template(state,total) {
    const noun = (state.chartType === 'albums' ? 'ALBUM' : 'SONG') + (total === 1 ? '' : 'S');
    if (issueThemeFor(state).cover === 'tape') return 'BEST ' + noun;
    const intro = total === 1 ? 'THE' : 'THE {数量}';
    if (state.ratio==='square') return [intro,'BEST '+noun,'OF {时间}'].join('\n');
    return state.ratio === 'portrait' ? [intro,'BEST',noun,'OF {时间}'].join('\n')
      : [intro + ' BEST',noun,'OF {时间}'].join('\n');
  },
  headline(state,title,period) {
    if (issueThemeFor(state).cover === 'tape') return tapeHeadline(title, period);
    const lines = title.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    return issueHeadline(lines);
  },
  composeFront({grid, format, total, type, text, editable, variant}) {
    if (variant.cover === 'tape') return composeTape({grid, format, total, type, text, editable});
    const panel = text('div','issue-panel','');
    const stage = text('div','issue-stage','');
    grid.replaceWith(stage);
    const frame = text('div','issue-window','');
    frame.append(grid);
    stage.append(frame);
    const art = text('div','issue-art','');
    art.setAttribute('aria-hidden', 'true');
    for (const name of ['wave','axis']) art.append(text('i','issue-' + name,''));
    stage.prepend(art);
    fillSleeves(grid,format.slots,format.columns-1);
    grid.prepend(panel);
    const dial = text('i','issue-dial','');
    dial.setAttribute('aria-hidden','true');
    dial.append(text('i','issue-disc',''));
    grid.append(dial);
    return panel;
  }
});
})();
