// Only built-in chrome is parsed as markup. Track data is always plain text.
const PlaybackSkin = (() => {
  const templates={
    top: `<div class="pb-top"><span class="pb-tri"></span><span class="pb-title"></span><span class="pb-battery"></span></div>`,
    computer: `<div class="pb-mac">
      <div class="pb-titlebar"><span class="pb-lights"><i></i><i></i><i></i></span><span class="pb-title"></span><i class="pb-pill"></i></div>
      <div class="pb-toolbar">
        <div class="pb-keys">
          <button type="button" data-skip="-1" aria-label="上一张"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 2h2v12H1zM14 2v12L4 8z"/></svg></button>
          <button type="button" class="pb-main" data-auto aria-label="自动翻阅"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 1v14l12-7z"/></svg><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg></button>
          <button type="button" data-skip="1" aria-label="下一张"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 2h2v12h-2zM2 2v12l10-6z"/></svg></button>
        </div>
        <div class="pb-lcd"><div class="pb-song"></div><div class="pb-artist"></div><div class="pb-meter"><span class="pb-number"></span><div><i></i></div><span></span></div></div>
        <div class="pb-mode">
          <button type="button" aria-label="显示封面墙" data-view="grid"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z"/></svg></button>
          <button type="button" aria-label="显示 Cover Flow" data-view="flow"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M0 3h2v10H0zM4 1h8v14H4zM14 3h2v10h-2z"/></svg></button>
        </div>
      </div>
      <div class="pb-body"></div>
      <div class="pb-foot"><div class="pb-jewel"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l8-2v10a2.8 2.8 0 1 1-2-2.6V5L7 6v7a2.8 2.8 0 1 1-2-2.6V3z"/></svg></div><span class="pb-total"></span><span class="pb-grip"></span></div>
    </div>`,
    device: `<div class="pb-nano">
      <div class="pb-glass"><div class="pb-lcd-body"></div></div>
      <div class="pb-wheel">
        <button type="button" class="pb-menu" aria-label="曲目菜单">MENU</button>
        <button type="button" class="pb-left" data-skip="-1" aria-label="上一张"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12L0 8zM16 2v12L8 8z"/></svg></button>
        <button type="button" class="pb-right" data-skip="1" aria-label="下一张"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M0 2v12l8-6zM8 2v12l8-6z"/></svg></button>
        <button type="button" class="pb-base" data-auto aria-label="自动翻阅"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 1v14l12-7z"/></svg><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg></button>
        <button type="button" class="pb-hub" aria-label="打开 Cover Flow"></button>
      </div>
    </div>`
  };
  function texture(lines) {
    const c=document.createElement('canvas');
    c.width=96;c.height=96;
    const ctx=c.getContext('2d'),im=ctx.createImageData(96,96);
    let seed=210;
    const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
    for(let y=0;y<96;y++){
      const stripe=random()-.5;
      for(let x=0;x<96;x++){
        const offset=(y*96+x)*4;
        const v=lines ? (stripe*.85+random()*.3-.15) : random()-.5;
        im.data.fill(v<0?0:255,offset,offset+3);
        im.data[offset+3]=Math.round(Math.abs(v)*(lines?20:22));
      }
    }
    ctx.putImageData(im,0,0);
    return 'url('+c.toDataURL('image/webp',.6)+')';
  }
  let brush,grain;
  function metal(shot,color) {
    const colors=ThemeRegistry.catalog.playback.palettes;
    shot.style.setProperty('--metal',(colors.find(p=>p.id===color) || colors[0]).bg);
    shot.style.setProperty('--plastic',color==='black'?'#232426':'#f9f9f9');
    shot.style.setProperty('--key',color==='black'?'#d5d5d5':'#85878c');
  }
  function clock(ms) {
    if (!(ms>0)) return '—';
    const sec=Math.round(ms/1000);
    return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  }
  function duration(item) {
    return item.tracks ? 0 : Number(item.duration) || 0;
  }
  function summary(items,albums) {
    const n=items.length, title=n+' '+(albums?'Album':'Song')+(n===1?'':'s');
    const ms=items.reduce((sum,item)=>sum+duration(item),0);
    const min=Math.round(ms/60000);
    const detail=!items.every(duration) ? '' : min>=60 ? Math.floor(min/60)+' hr '+min%60+' min' :
      min ? min+' min' : clock(ms);
    return {title,detail};
  }
  function lcd(root,entry,index,total) {
    const lcd=root.querySelector('.pb-lcd');
    if (!lcd) return;
    lcd.querySelector('.pb-song').textContent=entry.name;
    lcd.querySelector('.pb-artist').textContent=entry.artist;
    lcd.querySelector('.pb-number').textContent=String(index+1).padStart(2,'0');
    lcd.querySelector('.pb-meter i').style.width=(100*(index+1)/total)+'%';
    lcd.querySelector('.pb-meter span:last-child').textContent=total;
  }
  function menu(root,entries,index) {
    const start=Math.max(0,Math.min(index-2,entries.length-6));
    const list=root.querySelector('.pb-songmenu');
    for(let i=start;i<Math.min(start+6,entries.length);i++) {
      const b=list.children[i-start] || document.createElement('button');
      b.type='button';
      b.dataset.index=i;
      b.textContent=entries[i].name;
      b.classList.toggle('chosen',i===index);
      if(!b.parentNode) list.append(b);
    }
  }
  function entry(card) {
    const text=key=>card.querySelector('.poster-'+key)?.textContent || '';
    const img=card.querySelector('img');
    return {name:text('song'),artist:text('artist'),rank:text('rank'),time:card.dataset.time,img};
  }
  function select(root,entries,index) {
    root.querySelector('.poster-item.chosen')?.classList.remove('chosen');
    root.querySelector('.poster-grid').children[index].classList.add('chosen');
    if(root.dataset.player==='pocket') menu(root,entries,index);
    else lcd(root,entries[index],index,entries.length);
  }
  function computer(shot) {
    shot.style.setProperty('--brush',brush??=texture(true));
    shot.innerHTML=templates.computer;
    shot.querySelector('[data-view=grid]').classList.add('chosen');
    return shot.querySelector('.pb-body');
  }
  function device(shot,state) {
    shot.style.setProperty('--grain',grain??=texture(false));
    shot.innerHTML=templates.device;
    metal(shot,issuePalette(state).id);
    const screen=shot.querySelector('.pb-lcd-body');
    screen.innerHTML=templates.top;
    return screen;
  }
  function compose({poster,head,grid,state,format,pageItems,page,pages,albumMode,text,playback}) {
    const front=format.issue==='front';
    const skin=front ? null : state.flowPages || 'list';
    const player=skin && skin!=='list' ? skin : issueThemeFor(state).player;
    const title=head.querySelector('.poster-title');
    const cards=Array.from(grid.children);
    poster.classList.add('pb-shell','issue-'+format.issue);
    poster.dataset.player=player;
    cards.forEach((card,i)=>{
      card.dataset.time=clock(duration(pageItems[i]));
      card.dataset.index=i;
    });
    const shot=text('div','pb-shot '+(skin==='list' ? 'pb-catalog' : player),'');
    poster.replaceChildren(shot);
    if(!front) {
      const folio=page+' / '+(pages-1);
      for (const card of cards) card.append(text('span','pb-time',card.dataset.time));
      if(skin==='desktop') {
        const body=computer(shot);
        body.classList.add('pb-catalog');
        const header=text('div','pb-columns','');
        for (const label of [albumMode?'Album':'Name','Artist','Time']) header.append(text('span','',label));
        body.append(header,grid);
        const info=summary(pageItems,albumMode);
        lcd(shot,{name:format.label,artist:[info.title,info.detail].filter(Boolean).join(' · ')},page-1,pages-1);
        shot.querySelector('.pb-total').textContent='Page '+folio;
      } else if(skin==='pocket') {
        // Wide sheets are read down the left screen, then down the right.
        const split=cards.length>format.rows;
        const right=split && shot.cloneNode(false);
        if(split) {
          poster.classList.add('pb-pair');
          shot.after(right);
        }
        const mount=(unit,list,offset)=>{
          const screen=device(unit,state);
          screen.classList.add('pb-catalog');
          const first=format.start+offset+1;
          const last=first+list.childElementCount-1;
          const bar=text('div','pb-folio','');
          bar.append(text('span','',first+' – '+last),text('span','',folio));
          screen.append(list,bar);
        };
        if(split) {
          const next=grid.cloneNode(false);
          next.append(...cards.slice(format.rows));
          mount(right,next,format.rows);
          right.querySelector('.pb-title').textContent=title.textContent;
          title.addEventListener('input',()=>right.querySelector('.pb-title').textContent=title.textContent);
        }
        mount(shot,grid,0);
      } else {
        shot.innerHTML=templates.top;
        const caption=text('div','pb-folio','');
        caption.append(text('span','',format.label),text('span','',folio));
        shot.append(grid,caption);
      }
    } else {
      poster.dataset.cover='flow';
      const info=summary(pageItems,albumMode);
      const panel=text('div','flow-field','');
      if(player==='desktop'){
        computer(shot).append(panel);
        shot.querySelector('.pb-total').textContent=[info.title,info.detail].filter(Boolean).join(' · ');
      }else if(player==='pocket'){
        device(shot,state).append(panel);
        panel.classList.add('pb-split');
        panel.append(text('div','pb-songmenu',''));
      }else{
        shot.innerHTML=templates.top;
        shot.append(panel);
      }
      const wall=text('div','pb-wall','');
      wall.append(grid);
      panel.append(wall);
      if(player==='classic'){
        const summary=text('div','pb-summary','');
        summary.append(text('strong','',info.title),text('span','',info.detail));
        panel.append(summary);
      }
      select(poster,cards.map(entry),playback.start-1);
    }
    for(const b of poster.querySelectorAll('button')) b.tabIndex=-1;
    shot.querySelector('.pb-title').replaceWith(title);
  }
  return {compose,select,entry,metal};
})();
