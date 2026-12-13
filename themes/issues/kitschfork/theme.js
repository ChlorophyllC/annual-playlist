(() => {
// The cover stock and title block are independent of the lighter reading pages.
const signalRed = {id:'signal', name:'信号红', bg:'#fb2918', panel:'#f6f1e5', face:'#ef2919', accent:'#cd2617', line:'#ffc7ad', ink:'#fff5e4'};
const issuePalettes = [
  {id:'pop', name:'柠檬粉', bg:'#f4dc47', panel:'#fffaf0', face:'#ef268a', accent:'#e61d79', line:'#f64699', ink:'#181619'},
  {id:'olive', name:'橄榄黑', bg:'#252b1d', panel:'#597325', face:'#f7f5df', accent:'#567124', line:'#99b553', ink:'#f5f5e9'},
  {id:'acid', name:'荧光黄', bg:'#e4fb18', panel:'#f3f3ec', face:'#1e1d1b', accent:'#464b20', line:'#282723', ink:'#171711'},
  {id:'pulse', name:'电光紫', bg:'#533be5', panel:'#1c1a21', face:'#eeecf5', accent:'#553cda', line:'#b9b0ff', ink:'#ffffff'},
  {id:'sun', name:'橘子汽水', bg:'#ff9446', panel:'#ffeb55', face:'#45392e', accent:'#bf4e16', line:'#985226', ink:'#281c12'},
  {id:'cherry', name:'樱桃红', bg:'#ff61c8', panel:'#cc3034', face:'#fff0df', accent:'#cf2636', line:'#ffeac2', ink:'#30122b'},
  {id:'moss', name:'苔绿橙', bg:'#49533c', panel:'#f1efdf', face:'#e7480a', accent:'#c63b0c', line:'#ff6e25', ink:'#fff8df'},
  signalRed
];

// Each line has one uniform scale. Fit its actual ink box rather than stretching
// the glyphs to the width and height of the grid independently.
function issueHeadline(lines, recordLine) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = '900 200px "Helvetica Neue", Arial, sans-serif';
  ctx.letterSpacing = '1.5px';
  const metrics = lines.map((line, i) => {
    const m = ctx.measureText(line);
    const width = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
    const height = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    const scale = 1000 / (width + (i === recordLine ? height * 1.1 : 0));
    return {m, scale, height:height * scale};
  });
  const content = metrics.reduce((sum, row) => sum + row.height, 0);
  // Base spacing on the printed capital height. Extra panel space stays
  // above and below the block instead of pushing the lines apart.
  const gap = .14 * Math.min(...metrics.map(row => row.height));
  const blockHeight = content + gap * (lines.length-1);
  svg.setAttribute('viewBox', `-10 -10 1020 ${blockHeight+20}`);
  svg.setAttribute('aria-label', lines.join(' '));
  let top = 0;
  lines.forEach((line, i) => {
    const {m, scale, height} = metrics[i];
    const node = document.createElementNS(ns, 'text');
    node.style.font = ctx.font;
    node.style.letterSpacing = ctx.letterSpacing;
    node.setAttribute('transform', `translate(0 ${top}) scale(${scale})`);
    node.setAttribute('x', m.actualBoundingBoxLeft);
    node.setAttribute('y', m.actualBoundingBoxAscent);
    node.textContent = line;
    svg.append(node);
    if (i === recordLine) {
      const record = document.createElementNS(ns,'g');
      record.setAttribute('transform', `translate(${1000-height/2} ${top+height/2}) scale(${height / 200})`);
      record.innerHTML = '<circle r="100" fill="#1b191d"/>' +
        '<path d="M0 0L35 -92A99 99 0 0 1 94 -30ZM0 0L-35 92A99 99 0 0 1 -94 30Z" fill="var(--issue-line)"/>' +
        [38,48,58,68,78,88,98].map(r => `<circle r="${r}" fill="none" stroke="white" opacity=".37" stroke-width="1.3"/>`).join('') +
        '<circle r="30" fill="var(--issue-bg)"/><circle r="6" fill="var(--issue-ink)"/>';
      svg.append(record);
    }
    top += height + gap;
  });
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

function composeTape({grid, format, total, type, text, editable}) {
  const stage = text('div','tape-stage','');
  grid.replaceWith(stage);
  // Repeat the sleeves like a printed pattern when there are only a few.
  const originals = [...grid.children];
  for (let i = originals.length; originals.length && i < format.slots; i++) {
    const copy = originals[i % originals.length].cloneNode(true);
    copy.setAttribute('aria-hidden','true');
    grid.append(copy);
  }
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
    {id:'01', cover:'wave', label:'声波拼贴', palette:'pop', motion:true},
    {id:'02', cover:'tape', className:'issue-tape', label:'错位字带', palette:'signal', motion:true}
  ]}],
  palettes:issuePalettes,
  frontLayout(state,variant) {
    const wide = state.ratio === 'wide', tape = variant.cover === 'tape';
    const columns = tape ? (wide ? 4 : 3) : (wide ? 7 : state.ratio === 'square' ? 5 : 4);
    const rows = tape ? (wide ? 2 : 4) : (wide ? 3 : 5);
    return {columns,rows,slots:tape ? columns * rows : (wide ? 9 : columns * 2 + 3)};
  },
  template(state,total) {
    const noun = (state.chartType === 'albums' ? 'ALBUM' : 'SONG') + (total === 1 ? '' : 'S');
    if (issueThemeFor(state).cover === 'tape') return 'BEST ' + noun;
    const intro = total === 1 ? 'THE' : 'THE {数量}';
    return state.ratio === 'portrait' ? [intro,'BEST',noun,'OF {时间}'].join('\n')
      : [intro + ' BEST',noun + ' OF','{时间}'].join('\n');
  },
  headline(state,title,period) {
    if (issueThemeFor(state).cover === 'tape') return tapeHeadline(title, period);
    const lines = title.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    return issueHeadline(lines, Math.min(lines.length-1, state.ratio === 'portrait' ? 1 : 2));
  },
  composeFront({grid, format, total, type, text, editable, variant}) {
    if (variant.cover === 'tape') return composeTape({grid, format, total, type, text, editable});
    const panel = text('div','issue-panel','');
    const stage = text('div','issue-stage','');
    grid.replaceWith(stage);
    stage.append(grid);
    const art = text('div','issue-art','');
    art.setAttribute('aria-hidden', 'true');
    for (const name of ['wave','dial','axis']) art.append(text('i','issue-' + name,''));
    stage.prepend(art);
    grid.prepend(panel);
    // For short lists, alternate printed disc motifs with actual sleeves.
    for (let i = format.count; i < format.slots; i++) {
      const filler = text('div','issue-filler','');
      filler.append(text('span','issue-disc',''));
      grid.append(filler);
    }
    return panel;
  }
});
})();
