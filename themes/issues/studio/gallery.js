// Coordinates are relative to the space between the running head and footer.
// Each hanging has its own caption width and vertical clearance, independent
// of the square artwork. Connect adjacent pages by alternating the focal point.
const GallerySheets = (() => {
  // [left, top, art width, available height incl. caption, label width]
  const hangs = [
    [[46,3,24,33,28],[80,14,18,28,20],[3,24,31,40,34],[42,40,20,32,25],
     [74,48,22,30,26],[7,69,18,30,25],[48,75,22,24,32]],
    [[1,2,30,39,34],[39,13,15,26,21],[74,25,24,34,26],[16,45,16,28,22],
     [43,42,26,37,28],[3,75,20,25,34],[74,68,24,32,26]]
  ];
  const wideHangs = [
    [[34,9,12,42,15],[55,2,19,53,20],[82,13,13,44,18],[1,44,20,56,22],
     [26,57,14,43,17],[46,61,12,38,19],[70,58,15,42,26]],
    [[1,4,19,55,22],[26,14,12,40,17],[49,2,17,50,18],[10,63,12,37,19],
     [35,56,15,44,17],[55,62,11,38,15],[78,40,22,60,22]]
  ];
  const small = [
    [[28,24,48,69,58]],
    [[59,4,40,55,41],[6,43,41,56,48]],
    [[55,3,41,49,45],[3,32,29,43,36],[45,57,30,42,45]],
    [[53,3,40,45,47],[2,24,26,35,34],[53,54,25,41,30],[15,64,30,36,36]]
  ];
  const wideSmall = [
    [[48,6,34,90,45]],
    [[35,25,23,70,25],[68,4,31,83,32]],
    [[37,7,17,55,22],[69,16,30,83,31],[4,41,20,59,28]],
    [[35,5,17,55,23],[72,5,25,65,28],[1,38,23,62,31],[45,62,12,38,26]]
  ];

  function wall({grid,range,cards,wide,reverse,last}) {
    const n = cards.length;
    const odd = n > 4 && reverse ? 1 : 0;
    const compact = n < 4 || (n === 4 && last);
    const layout = compact ? (wide ? wideSmall : small)[n-1] : (wide ? wideHangs : hangs)[odd];
    // With four to six images, keep both ends of the diagonal populated.
    const positions = !compact && {4:[0,1,2,6],5:[0,1,2,3,6],6:[0,1,2,3,5,6]}[n];
    if (odd) range.classList.add('at-right');
    cards.forEach((card,i) => {
      const [x,y,w,h,label] = layout[positions ? positions[i] : i];
      Object.assign(card.style,{left:x+'%', top:y+'%', width:label+'%',height:h+'%'});
      card.style.setProperty('--art-width', w+'cqw');
    });
    grid.append(range);
  }

  // Reserve extra lines for long titles, including wide CJK glyphs.
  function calendarCredit(card) {
    const caption = card.querySelector('.poster-caption');
    const fit = () => {
      const widths = ['.poster-song','.poster-artist'].map(selector =>
        Array.from(caption.querySelector(selector).textContent)
          .reduce((n,c)=> n + (c.codePointAt(0)>0x2e7f ? 2 : 1), 0));
      const length = widths[0] + widths[1];
      caption.classList.toggle('long-credit',length > 32);
      caption.style.setProperty('--fit',Math.min(1,Math.sqrt(54 / Math.max(1,length))));
    };
    fit();
    caption.addEventListener('input',fit);
  }

  // Two offset fragments of a checkerboard. Keep the intervening paper
  // empty, even on a full sheet.
  function calendar({grid,range,cards,reverse}) {
    grid.append(range);
    for (let i = 0; i < cards.length; i += 4) {
      const block = document.createElement('div');
      block.className = 'calendar-run';
      const far = (i === 0) === reverse;
      block.classList.toggle('far',far);
      grid.append(block);
      cards.slice(i,i+4).forEach((card,j) => {
        calendarCredit(card);
        card.classList.toggle('reverse', (j >= 2) !== far);
        block.append(card);
      });
    }
    if (cards.length <= 4) grid.classList.add('short-run');
  }

  function steps({grid,range,cards,reverse,wide,text}) {
    const short = cards.length <= 4;
    const path = short ? [[0,0],[1,1],[2,1],[3,2]]
      : wide ? [[0,0],[1,0],[2,0],[3,0],[3,1],[4,1],[5,1],[6,1]]
      : [[0,0],[0,1],[1,1],[2,1],[2,2],[3,2],[4,2],[4,3]];
    const list = text('div','steps-list','');
    const trail = text('div','steps-trail','');
    if (short) trail.classList.add('short-trail');
    if (reverse) trail.classList.add('ascending');
    trail.append(range);
    cards.forEach((card,i) => {
      const [x,y] = path[i];
      const row = reverse ? (short ? 3 : wide ? 2 : 4) - y : y+1;
      card.style.gridArea = row+' / '+(x+1);
      const caption = card.querySelector('.poster-caption');
      const rank = caption.querySelector('.poster-rank');
      if (rank) {
        const number = text('span','step-rank',rank.textContent);
        number.setAttribute('aria-hidden','true');
        rank.addEventListener('input',()=>{ number.textContent = rank.textContent; });
        card.append(number);
      }
      list.append(caption);
      trail.append(card);
    });
    list.style.setProperty('--lines',Math.ceil(cards.length/2));
    grid.append(trail,list);
  }

  function composeSheet({grid,range,page,pages,variant,state,text,editable}) {
    const stage = text('div','gallery-sheet','');
    grid.replaceWith(stage);
    stage.append(grid);
    const wide = state.ratio === 'wide';
    const reverse = page % 2 === 0;
    const cards = [...grid.children];
    const fitRange = () => {
      const length = Array.from(range.textContent).reduce((sum,c)=>sum+(/[0-9 ]/.test(c) ? .55 : 1),0);
      range.style.setProperty('--range-scale',Math.min(1,3.2/length));
    };
    fitRange();
    range.addEventListener('input',fitRange);
    const compose = {wall,calendar,steps}[variant.cover];
    compose({grid,range,cards,wide,reverse,text,last:page===pages-1});
    if (!wide && page === pages-1 && variant.cover === 'wall' && cards.length >= 4) {
      const end = editable('span','gallery-end','Fin.','issue:studio:gallery:end','收尾文字');
      end.classList.toggle('at-right',!reverse || cards.length === 4);
      grid.append(end);
    }
  }
  return {composeSheet,calendarCredit};
})();
