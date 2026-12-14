(() => {
  // Left, top and target size as percentages of the space between the rules.
  // Height caps keep the art square when the page gets wider.
  const wall = [
    [71,1,29,32], [0,34,19,20], [27,36,26,28], [64,37,13,14],
    [56,66,14,16], [80,52,20,22], [23,72,23,24], [2,63,13,15]
  ];
  const landscape = [
    [50,0,20,44], [78,2,16,35], [0,50,19,43], [23,55,12,27],
    [38,47,10,22], [52,58,16,34], [71,46,10,24], [86,50,13,29]
  ];
  // Explicit cells leave negative space for the headline and colophon.
  const steps = {
    portrait:[[1,1],[1,2],[2,2],[3,2],[3,3],[4,3],[4,4],[5,4],[5,5],[5,6]],
    square:[[1,1],[1,2],[2,2],[2,3],[3,3],[4,3],[4,4],[5,4],[6,4],[6,5]],
    wide:[[1,1],[2,1],[2,2],[3,2],[4,2],[4,3],[5,3],[6,3],[7,3],[8,3]]
  };
  const colors = [
    ['paper','象牙纸','#f7f6f0','#171c18','#b13c25'],
    ['vermillion','朱红','#f3ede3','#bf2716','#bf2716'],
    ['azure','蓝墨','#e4edfc','#132d87','#153fc4'],
    ['moss','松林','#e6e9d6','#213d30','#366b45'],
    ['night','靛夜','#201d40','#eeebff','#d5f783'],
    ['tangerine','柿橙','#ff572e','#211b18','#211b18'],
    ['classic','经典黑','#000000','#ffffff','#3296ef']
  ];
  ThemeRegistry.register({
    id:'studio', name:'Studio', caption:'原创设计特刊', kicker:'STUDIO  /  MUSIC',
    families:[{id:'gallery',label:'Gallery',variants:[
      {id:'01',label:'摄影展墙',cover:'wall',palette:'paper',motion:true,sequence:{size:7,includeFront:false}},
      {id:'02',label:'棋盘日历',cover:'calendar',palette:'vermillion',motion:true,sequence:{size:8,includeFront:true}},
      {id:'03',label:'阶梯索引',cover:'steps',palette:'azure',motion:true,sequence:{size:8,includeFront:false}}
    ]},StudioOrbit.family,StudioTypography.family],
    palettes:colors.map(([id,name,bg,ink,line]) => ({
      id,name,bg,ink,line,panel:bg,face:ink,accent:id==='night' ? '#4e4099' : line
    })),
    frontCaptions:true,
    composeSheet(context) {
      if (context.variant.typography) return StudioTypography.compose(context);
      if (context.variant.orbit) return StudioOrbit.compose(context);
      GallerySheets.composeSheet(context);
    },
    frontLayout({ratio}, {cover,orbit,typography,sequence}, total) {
      if (orbit || typography) return {slots:sequence.size,columns:1,rows:1};
      if (cover === 'wall') return {slots:8,columns:1,rows:1};
      if (cover === 'calendar') {
        const columns = Math.min(total, {portrait:2,square:3,wide:4}[ratio]);
        return {columns,rows:Math.ceil(Math.min(12,total)/columns),slots:12};
      }
      if (total <= 3) return {columns:3,rows:3,slots:3};
      const cells = steps[ratio];
      return {slots:cells.length,columns:cells.at(-1)[0],rows:cells.at(-1)[1]};
    },
    template(state,total) {
      const noun = (state.chartType === 'albums' ? 'Album' : 'Song') + (total===1 ? '' : 's');
      switch (issueThemeFor(state).cover) {
        case 'digits': return noun + (state.ratio==='square' ? '\nof ' : ' of ') + '{时间}';
        case 'brackets': return noun + '\nof the Year';
        case 'verse': return noun.toUpperCase() + ' OF THE YEAR';
        case 'clock': return noun + '\nof the\nYear';
        case 'ellipse': return noun + ' of\nthe Year';
        case 'stars': return noun.toUpperCase() + '\nOF THE YEAR';
        case 'calendar': return '{时间}  /  ' + noun;
        case 'steps': return noun.toUpperCase() + '\nINDEX';
        default: return noun + '\nof the Year';
      }
    },
    headline(state,title) {
      const {cover,orbit} = issueThemeFor(state);
      const serif = ['wall','clock','ellipse','brackets'].includes(cover);
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns,'svg');
      svg.setAttribute('aria-label',title);
      svg.setAttribute('preserveAspectRatio',cover === 'clock' ? 'xMidYMid meet' : 'xMinYMid meet');
      const ctx = document.createElement('canvas').getContext('2d');
      let bottom = 0, width = 1;
      const widths = [];
      for (const [i,line] of title.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).entries()) {
        const italic = cover === 'clock' ? i === 1 : i > 0;
        const font = serif ? (italic ? 'italic ' : '') + '200px "Times New Roman",serif'
          : 'bold 200px "Helvetica Neue",Arial,sans-serif';
        ctx.font = font;
        ctx.letterSpacing = cover==='digits' ? '-12px' : '-9px';
        const m = ctx.measureText(line);
        const el = document.createElementNS(ns,'text');
        el.style.font = font;
        el.style.letterSpacing = ctx.letterSpacing;
        el.setAttribute('x',m.actualBoundingBoxLeft+4);
        el.setAttribute('y',bottom+m.actualBoundingBoxAscent+4);
        el.textContent = line;
        widths.push(m.actualBoundingBoxLeft+m.actualBoundingBoxRight);
        width = Math.max(width,widths[i]);
        bottom += m.actualBoundingBoxAscent+m.actualBoundingBoxDescent+(orbit ? 17 : 12);
        svg.append(el);
      }
      if (cover === 'clock') widths.forEach((w,i) => svg.children[i].setAttribute('dx',(width-w)/2));
      svg.setAttribute('viewBox','0 0 '+(width+8)+' '+Math.max(1,bottom));
      return svg;
    },
    composeFront(context) {
      const {poster,grid,format,text,state,variant} = context;
      if (variant.typography) return StudioTypography.compose(context);
      if (variant.orbit) return StudioOrbit.compose(context);
      if (format.continuous) poster.classList.add('gallery-continuous');
      const stage = text('div','studio-stage','');
      const title = text('div','studio-headline','');
      grid.replaceWith(stage);
      stage.append(title,grid);
      const {ratio} = state;
      const cards = [...grid.children];
      if (variant.cover === 'wall') {
        let positions = ratio === 'wide' ? landscape : wall;
        if (cards.length <= 3) {
          positions = ratio === 'wide' ? [[52,1,31,74],[1,48,22,44],[83,49,16,36]]
            : [[1,34,46,53],[60,33,34,37],[71,1,24,26]];
        }
        cards.forEach((card,i) => {
          const [x,y,w,h] = positions[i];
          Object.assign(card.style,{left:x+'%',top:y+'%',width:'min('+w+'cqw,'+h+'cqh)'});
        });
      } else if (variant.cover === 'calendar') {
        // Two five-entry bands fit a portrait page. The last pair in the
        // top row reads down, leaving a fifth square for the record mark.
        const five=ratio==='portrait' && cards.length>=11;
        if (five) grid.classList.add('calendar-five');
        cards.forEach((card,i) => {
          if (format.continuous) GallerySheets.calendarCredit(card);
          if (five && i%5===2) card.classList.add('down');
          if (five ? i%5>=3 : Math.floor(i / format.columns)%2) card.classList.add('reverse');
        });
      } else {
        cards.forEach((card,i) => {
          const [col,row] = cards.length <= 3 ? [i+1,i+1] : steps[ratio][i];
          card.style.gridArea = row+' / '+col;
        });
      }
      if (variant.cover !== 'calendar') {
        const year = poster.querySelector('.issue-number');
        const fit = () => {
          const units = Array.from(year.textContent).reduce((n,c)=>n + (/^[0-9 ]$/.test(c) ? .56 : 1),0);
          year.style.setProperty('--year-width',Math.max(1,units));
        };
        fit();
        year.addEventListener('input',fit);
        year.addEventListener('blur',fit);
        stage.append(year);
      }
      return title;
    }
  });
})();
