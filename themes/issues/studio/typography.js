// Typography uses the same editable fields and artwork for preview and export.
const StudioTypography = (() => {
  const family = {id:'typography',label:'Typography',variants:[
    ['01','数字拼图','digits','tangerine',100],
    ['02','括号组曲','brackets','paper',8],
    ['03','错行诗','verse','moss',6]
  ].map(([id,label,cover,palette,size])=>({
    id,label,cover,palette,typography:true,frontRatings:true,motion:true,sequence:{size,includeFront:true}
  }))};

  // Nine rows of six bits per numeral. A stroke is two cells wide.
  const glyphs = [
    [30,51,51,51,51,51,51,51,30],
    [12,28,60,28,12,12,12,30,63],
    [30,51,3,7,14,28,56,48,63],
    [30,51,3,3,14,3,3,51,30],
    [6,14,30,54,54,54,63,6,6],
    [63,48,48,62,3,3,3,51,30],
    [30,51,48,48,62,51,51,51,30],
    [63,3,7,6,14,12,28,24,24],
    [30,51,51,51,30,51,51,51,30],
    [30,51,51,51,31,3,3,51,30]
  ];
  // Sample evenly in reading order, without repeating a sleeve.
  function spread(cells,count) {
    return new Set(Array.from({length:count},(_,i)=>cells[Math.floor((i+.5)*cells.length/count)]));
  }
  function mosaic(grid,cards,total,text) {
    const digits=String(total);
    const cells=[];
    for (let y=0;y<9;y++) {
      [...digits].forEach((digit,i)=>{
        for (let x=0;x<6;x++) {
          if (glyphs[digit][y] & (32>>x)) cells.push([7*i+x,y]);
        }
      });
    }
    // Find disjoint 2x2 squares along the stems. Each merge frees three
    // photos for other strokes. For dense counts a split does the inverse.
    const n=cards.length;
    const free=new Set(cells.map(String));
    const blocks=[];
    if (n<cells.length) for (const cell of cells) {
      const [x,y]=cell;
      const block=[cell,[x+1,y],[x,y+1],[x+1,y+1]];
      if (block.every(p=>free.has(p.toString()))) {
        blocks.push(cell);
        for (const p of block) free.delete(p.toString());
      }
    }
    const merged=spread(blocks,Math.min(n,blocks.length,Math.ceil(Math.max(0,cells.length-n)/3)));
    const split=spread(cells,Math.max(0,Math.ceil((n-cells.length)/3)));
    const tiles=[];
    const covered=new Set();
    for (const cell of cells) {
      const [x,y]=cell;
      if (covered.has(cell.toString())) continue;
      if (merged.has(cell)) {
        tiles.push([2*x,2*y,4]);
        for (const p of [[x+1,y],[x,y+1],[x+1,y+1]]) covered.add(p.toString());
      } else if (split.has(cell)) {
        for (const [dx,dy] of [[0,0],[1,0],[0,1],[1,1]]) tiles.push([2*x+dx,2*y+dy,1]);
      } else tiles.push([2*x,2*y,2]);
    }
    tiles.sort((a,b)=>a[1]-b[1] || a[0]-b[0]);
    const small=spread(tiles.filter(t=>t[2]<4),n-merged.size);
    let i=0;
    for (const tile of tiles) {
      const [x,y,size]=tile;
      const photo=size===4 || small.has(tile);
      const node=photo ? cards[i++] : text('i','type-ink','');
      if (!photo) grid.append(node);
      node.style.gridArea=(y+1)+' / '+(x+1)+' / span '+size+' / span '+size;
    }
    grid.style.setProperty('--units',digits.length*14-2);
  }

  function groups(grid,cards,title,text) {
    const runs = [[1],[1,1],[1,1,1],[1,2,1],[2,1,2],[2,2,2],[3,2,2],[3,2,3]][cards.length-1];
    let start=0;
    runs.forEach((length,row)=>{
      const line = text('div','type-run','');
      const group = text('div','type-group','');
      group.append(...cards.slice(start,start+length));
      start+=length;
      line.append(group);
      if (row===0) line.prepend(title);
      grid.append(line);
    });
    grid.style.setProperty('--runs',runs.length);
  }

  // Measure at a fixed em so inline edits, detached PNGs and zoom agree.
  const ctx=document.createElement('canvas').getContext('2d');
  function fit(node,face) {
    const measure = () => {
      ctx.font = face;
      const em = ctx.measureText(node.textContent).width/100;
      node.style.setProperty('--em',Math.max(1,em+.25));
    };
    measure();
    node.addEventListener('input',measure);
    node.addEventListener('blur',measure);
  }

  function compose({poster,grid,range,variant,text,total,state}) {
    const cards = [...grid.children];
    const n = cards.length;
    const stage = text('div','type-stage','');
    const title = text('div','type-title','');
    poster.classList.add('studio-type');
    grid.replaceWith(stage);
    stage.style.setProperty('--count',n);
    if (range) {
      title.append(range);
      fit(range,'bold 100px Arial');
    }
    const {cover} = variant;
    if (n<=2) stage.classList.add('type-short');
    if (n===1) stage.classList.add('type-solo');
    if (cover==='verse') {
      stage.append(title,grid);
      cards.forEach((card,i)=>{
        fit(card.querySelector('.poster-song'),i%2 ? 'italic 100px "Times New Roman"' : 'bold 100px "Helvetica Neue",Arial');
        fit(card.querySelector('.poster-artist'),'100px Arial');
      });
      return title;
    }
    const block = text('div','type-block','');
    const index = text('div','type-index','');
    stage.append(block,index);
    const numeric = cover==='digits';
    const wide = state.ratio==='wide';
    const dense=n>72;
    const maxCols = numeric ? ({wide:3,square:2,portrait:4}[state.ratio]+Number(dense)) : wide ? 1 : 2;
    if (dense) stage.classList.add('type-dense');
    const cols = Math.min(maxCols,Math.ceil(n/(numeric ? 8 : 4)));
    index.style.setProperty('--cols',cols);
    index.style.setProperty('--lines',Math.ceil(n/cols));
    cards.forEach(card=>{
      const caption = card.querySelector('.poster-caption');
      index.append(caption);
      if (numeric) {
        fit(caption.querySelector('.poster-song'),'bold 100px "Helvetica Neue",Arial');
        fit(caption.querySelector('.poster-artist'),'100px Arial');
      } else {
        const rank = caption.querySelector('.poster-rank');
        if (!rank) return;
        const label=text('span','type-ref',rank.textContent);
        label.setAttribute('aria-hidden','true');
        const update=()=>{label.textContent=rank.textContent;};
        rank.addEventListener('input',update);
        rank.addEventListener('blur',update);
        card.append(label);
      }
    });
    if (numeric) {
      const field = text('div','type-field','');
      block.append(title,field);
      field.append(grid);
      mosaic(grid,cards,total,text);
    } else {
      block.append(grid);
      groups(grid,cards,title,text);
    }
    return title;
  }
  return {family,compose};
})();
