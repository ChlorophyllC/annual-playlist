// The route contains no playlist data. An opened file lives only in this view.
const PlaybackRoom = (() => {
  const $=id=>document.getElementById('room-'+id);
  const room=document.getElementById('playback-room');
  const frame=$('frame');
  const triggers=document.querySelectorAll('[data-enter-playback]');
  let editor,session,external,readyToRender=false;
  const layout=room.querySelector('.room-layout');
  function immerse(on){
    if(on)document.getElementById('status-close').click();
    room.classList.toggle('immersive',on);
    room.scrollTop=0;
    if(on)$('exit').focus({preventScroll:true});
    else $('focus').focus({preventScroll:true});
  }

  function start(settings,autoStart) {
    const {range}=settings;
    let {id,metal}=settings;
    let index=range.start-1,flow=false,playing=false,timer,raf,poster,scene,screen,drag;
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    let listFrame,dragFrame,loadFrame,resizeFrame,wheelTime;
    const abort=new AbortController();
    const listen=(node,event,fn,capture=false)=>node.addEventListener(event,fn,{signal:abort.signal,capture});
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tracks=$('tracks');
    // A tiny colour sample scales with the viewport, without applying a
    // full-screen blur to each animation frame. It is never read or exported.
    const light=$('light').getContext('2d');
    function tint(){
      if(!room.classList.contains('immersive'))return;
      const img=scene.entries[index].img;
      if(img?.naturalWidth)light.drawImage(img,0,0,3,4);
      else light.clearRect(0,0,3,4);
    }
    const clamp=i=>Math.max(0,Math.min(scene.entries.length-1,i));
    function populate(){
      $('title').textContent=poster.querySelector('.poster-title').textContent;
      $('total').textContent=scene.entries.length+(settings.albums?' 张专辑':' 首歌曲');
      tracks.replaceChildren(...scene.entries.map(({img,name,artist,time},i)=>{
        const row=document.createElement('button');
        row.type='button';
        row.dataset.track=i;
        const number=document.createElement('span'),label=document.createElement('span');
        const title=document.createElement('strong'),detail=document.createElement('small');
        const cover=document.createElement('span');
        if(img){
          const thumb=img.cloneNode();
          thumb.alt='';thumb.loading='lazy';cover.append(thumb);
        }else cover.textContent='♪';
        number.textContent=String(i+1).padStart(2,'0');
        title.textContent=name;detail.textContent=artist;
        label.append(title,detail);
        row.append(number,cover,label,time==='—'?'':time);
        return row;
      }));
      $('search').value='';
      $('empty').hidden=true;
    }
    function paint(index,open) {
      // The open player paints an opaque field, so only clear on transitions.
      if(open<1)ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
      scene.manual={index,open};
      PlaybackFlow.draw(ctx,scene,0);
      // Keep the library layer static. Moving the CSS outline between tiles
      // makes WebKit rasterize every cover again, even behind the player.
      if(open===0 && !scene.pocket){
        const {x,y,w,h}=scene.boxes[index];
        const pitch=w/(scene.player==='desktop' ? .908 : .948);
        for(const [color,scale] of [['#1474f5',.075],['#97d3ff',.042]]){
          const width=pitch*scale;
          ctx.strokeStyle=color;
          ctx.lineWidth=width;
          ctx.strokeRect(x-width/2,y-width/2,w+width,h+width);
        }
      }
      // Publish a complete frame like the editor preview. Copy also replaces
      // transparent pixels without exposing a cleared screen on WebKit.
      screen.drawImage(ctx.canvas,0,0);
    }
    function syncList(){
      cancelAnimationFrame(listFrame);
      listFrame=requestAnimationFrame(()=>{
        if(room.classList.contains('immersive'))return;
        const row=tracks.children[index];
        if(row.hidden)return;
        const top=row.offsetTop,bottom=top+row.offsetHeight;
        if(top<tracks.scrollTop || bottom>tracks.scrollTop+tracks.clientHeight)
          tracks.scrollTop=top-(tracks.clientHeight-row.offsetHeight)/2;
      });
    }
    let selected=-1;
    function highlight(){
      if(selected!==index){
        PlaybackSkin.select(poster,scene.entries,index);
        tracks.children[selected]?.removeAttribute('aria-current');
        tracks.children[index].setAttribute('aria-current','true');
        selected=index;
        tint();
        syncList();
        $('position').value=(index+1)+' / '+scene.entries.length;
        for(const b of room.querySelectorAll('[data-skip]')) b.disabled=clamp(index+Number(b.dataset.skip))===index;
      }
      $('home').textContent=flow?'资料库':'翻阅封面';
      for(const b of poster.querySelectorAll('[data-view]'))
        b.classList.toggle('chosen',(b.dataset.view==='flow')===flow);
    }
    function autoplay(on){
      clearTimeout(timer);
      if(!playing && !on)return;
      playing=on;
      for(const b of room.querySelectorAll('[data-auto]')){
        b.classList.toggle('running',on);
        b.setAttribute('aria-pressed',on);
      }
      $('auto').textContent=on?'暂停':'自动翻阅';
      if(!on) return;
      timer=setTimeout(()=>{
        if(index===range.end-1) autoplay(false);
        else go(index+(range.reverse?-1:1),true,true);
      },1250);
    }
    function stopMotion(){
      cancelAnimationFrame(raf);
      wheelTime=null;
    }
    function go(next,open=true,auto=false){
      stopMotion();
      const from=scene.manual;
      index=clamp(next);
      flow=open;
      autoplay(auto);
      highlight();
      // A distant jump should not race through the intervening albums.
      const change=Math.abs(index-from.index);
      const origin=from.open && change<4 ? from.index : index;
      const duration=from.open!==+flow ? 540 : origin===index ? 0 :
        auto ? 440 : Math.max(120,Math.min(320,change*330));
      if(!duration || reduced || !flow && !from.open) return paint(index,+flow);
      const start=performance.now();
      function step(now){
        const t=Math.min(1,Math.max(0,(now-start)/duration)),f=t*t*(3-2*t);
        paint(origin+(index-origin)*f,from.open+(+flow-from.open)*f);
        if(t<1) raf=requestAnimationFrame(step);
      }
      raf=requestAnimationFrame(step);
    }
    // A spinning wheel keeps moving the target. Follow it from the displayed
    // position instead of restarting a button animation at every notch.
    function followWheel(now){
      const dt=Math.max(0,Math.min(32,now-wheelTime));
      wheelTime=now;
      const current=scene.manual.index;
      const delta=index-current;
      const open=Math.min(1,scene.manual.open+dt/300);
      const limit=Math.min(.65,dt*.03);
      const step=delta*(1-Math.exp(-dt/45));
      if(Math.abs(delta)<.01 && open===1){
        paint(index,1);
        wheelTime=null;
        return;
      }
      paint(current+Math.max(-limit,Math.min(limit,step)),open);
      raf=requestAnimationFrame(followWheel);
    }
    function turn(next){
      if(!flow || reduced)return go(next,flow);
      index=clamp(next);
      autoplay(false);
      highlight();
      if(wheelTime!=null)return;
      cancelAnimationFrame(raf);
      wheelTime=performance.now();
      raf=requestAnimationFrame(followWheel);
    }
    function toggle(){
      if(playing) return autoplay(false);
      const {start,end,reverse}=range;
      const within=reverse ? index<=start-1 && index>end-1 : index>=start-1 && index<end-1;
      go(flow && within ? index : start-1,true,true);
    }
    function color(value){
      metal=value;
      for(const b of $('colors').children) b.setAttribute('aria-pressed',b.dataset.metal===metal);
      if(scene.pocket) PlaybackSkin.metal(poster.querySelector('.pb-shot'),metal);
    }
    function resize(){
      const rect=poster.getBoundingClientRect();
      if(!rect.width)return;
      const size=Math.round(Math.min(1080,rect.width*Math.min(2,devicePixelRatio||1))/3)*3;
      const canvas=ctx.canvas;
      if(scene && size===canvas.width)return;
      const view=scene?.manual || {index,open:+flow};
      screen.canvas.width=canvas.width=size;
      screen.canvas.height=canvas.height=size*4/3;
      screen.globalCompositeOperation='copy';
      scene=PlaybackFlow.measure(poster,rect,size);
      scene.playback=range;
      paint(view.index,view.open);
    }
    const observer=new ResizeObserver(()=>{
      cancelAnimationFrame(resizeFrame);
      resizeFrame=requestAnimationFrame(resize);
    });
    function disposeCanvas(){
      if(!scene)return;
      for(const texture of scene.cache.values())texture.width=texture.height=0;
      scene.cache.clear();
      ctx.canvas.width=ctx.canvas.height=0;
      screen.canvas.width=screen.canvas.height=0;
    }
    function mount(variant){
      id=variant;
      stopMotion();cancelAnimationFrame(dragFrame);cancelAnimationFrame(loadFrame);
      observer.disconnect();
      disposeCanvas();
      drag=null;
      poster=settings.build(id,metal);
      if(poster.dataset.player!=='pocket')poster.classList.add('live-wall');
      for(const b of $('players').children) b.setAttribute('aria-pressed',b.dataset.playerId===id);
      frame.replaceChildren(poster);
      const canvas=document.createElement('canvas');
      canvas.className='room-screen';
      screen=canvas.getContext('2d');
      poster.append(canvas);
      scene=null;
      resize();
      observer.observe(poster);
      if(!tracks.childElementCount) populate();
      $('colors').hidden=!scene.pocket;
      $('help').textContent=(scene.pocket?'沿转盘滑动选曲，按中心键切换视图':'点选封面，左右滑动或用方向键翻阅')+
        ' · 自动 '+range.start+' → '+range.end;
      color(metal);
      autoplay(false);
      selected=-1;
      highlight();
    }
    listen(frame,'load',e=>{
      if(!poster.contains(e.target)) return;
      const i=e.target.closest('.poster-item')?.dataset.index;
      if(i!=null && +i===index)tint();
      if(i!=null && scene.cache.delete(+i)){
        cancelAnimationFrame(loadFrame);
        loadFrame=requestAnimationFrame(()=>paint(scene.manual.index,scene.manual.open));
      }
    },true);
    listen($('search'),'input',()=>{
      const q=$('search').value.trim().toLowerCase();
      let count=0;
      scene.entries.forEach(({name,artist},i)=>{
        const matched=(name+' '+artist).toLowerCase().includes(q);
        tracks.children[i].hidden=!matched;
        if(matched)count++;
      });
      $('empty').hidden=!!count;
    });
    listen(room,'click',e=>{
      const b=e.target.closest('button');
      if(!b) return;
      if(b===$('apply') && !external) { close();editor.apply(id,metal); }
      else if(b===$('share')) ChartProject.share(settings.snapshot(id,metal),b);
      else if(b===$('focus')) {immerse(true);tint();}
      else if(b===$('exit')) {immerse(false);syncList();}
      else if(b.dataset.playerId) mount(b.dataset.playerId);
      else if(b.dataset.metal) color(b.dataset.metal);
      else if(b.dataset.track!=null){
        go(+b.dataset.track);
        if(matchMedia('(max-width:720px)').matches){
          $('search').blur();
          room.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
        }
      }
      else if(b.dataset.skip) go(index+Number(b.dataset.skip),flow || !b.closest('.pb-wheel'));
      else if(b.hasAttribute('data-auto')) toggle();
      else if(b===$('home') || b.matches('.pb-hub')) go(index,!flow);
      else if(b.matches('.pb-menu,[data-view=grid]')) go(index,false);
      else if(b.dataset.view==='flow') go(index);
    });
    listen(room,'keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){
        if(room.classList.contains('immersive')){immerse(false);syncList();}
        else if(e.target!==$('search'))close();
        return;
      }
      if(e.target===$('search') || e.metaKey || e.ctrlKey || e.altKey) return;
      if(e.key==='ArrowLeft' || e.key==='ArrowRight') go(index+(e.key==='ArrowLeft'?-1:1));
      else if(e.key==='Home' || e.key==='End') go(e.key==='Home'?0:scene.entries.length-1);
      else return;
      e.preventDefault();
    });
    function angle(e,box){
      const x=e.clientX-box.x-box.width/2,y=e.clientY-box.y-box.height/2;
      // Crossing the centre key must not register as a half-turn.
      return Math.hypot(x,y)<box.width*.18 ? null : Math.atan2(y,x);
    }
    // Screen drag follows the finger continuously. Only the physical wheel
    // advances in discrete notches, including across the -π / π boundary.
    listen(frame,'pointerdown',e=>{
      const wheel=e.target.closest('.pb-wheel');
      if(!e.isPrimary || e.button!==0 || e.target.closest('.pb-hub') || (!wheel && !e.target.closest('.flow-field')))return;
      const ring=wheel?.getBoundingClientRect();
      const r=poster.getBoundingClientRect();
      const selected=e.target.closest('[data-index]')?.dataset.index;
      const x=(e.clientX-r.x)*ctx.canvas.width/r.width,y=(e.clientY-r.y)*ctx.canvas.height/r.height;
      const hit=flow ? PlaybackFlow.hit(scene,x,y) : selected!=null ? +selected : -1;
      drag={ring,hit,seek:PlaybackFlow.seek(scene,x,y)>=0,id:e.pointerId,angle:ring && angle(e,ring),
        sum:0,x:e.clientX,origin:index,step:0,rect:r,position:index,speed:0,at:e.timeStamp};
      if(!wheel) frame.setPointerCapture(e.pointerId);
    });
    function follow(){
      if(!drag)return;
      if(index!==Math.round(drag.position)){
        index=Math.round(drag.position);
        highlight();
      }
      paint(drag.position,1);
    }
    listen(frame,'pointermove',e=>{
      if(e.pointerId!==drag?.id)return;
      if(drag.ring){
        const a=angle(e,drag.ring),previous=drag.angle;
        drag.angle=a;
        if(a===null || previous===null)return;
        const d=a-previous;
        drag.sum+=Math.atan2(Math.sin(d),Math.cos(d));
        const step=Math.trunc(drag.sum/.46);
        if(step===drag.step)return;
        if(!drag.moved)frame.setPointerCapture(e.pointerId);
        drag.moved=true;
        turn(index+step-drag.step);
        drag.step=step;
        return;
      }
      const dx=drag.x-e.clientX;
      if(!drag.moved && Math.abs(dx)<4)return;
      if(!drag.moved){
        autoplay(false);
        stopMotion();
        drag.moved=true;
        flow=true;
        highlight();
      }
      let pos=drag.origin+dx/(drag.rect.width*.28);
      if(drag.seek){
        const x=(e.clientX-drag.rect.left)*ctx.canvas.width/drag.rect.width;
        pos=(x-scene.seek.left)/scene.seek.width*(scene.entries.length-1);
      }
      pos=clamp(pos);
      drag.speed=(pos-drag.position)/Math.max(8,e.timeStamp-drag.at);
      drag.at=e.timeStamp;drag.position=pos;
      cancelAnimationFrame(dragFrame);
      dragFrame=requestAnimationFrame(follow);
    });
    function release(e){
      if(e.pointerId!==drag?.id)return;
      if(!drag.ring && drag.moved){
        cancelAnimationFrame(dragFrame);
        follow();
        const speed=drag.seek || e.type!=='pointerup' || e.timeStamp-drag.at>75 ? 0 : drag.speed;
        go(Math.round(drag.position+Math.max(-1,Math.min(1,speed*60))));
      }else if(!drag.ring && e.type==='pointerup' && drag.hit>=0)go(drag.hit);
      drag=null;
    }
    listen(frame,'pointerup',release);
    listen(frame,'pointercancel',release);
    listen(frame,'lostpointercapture',e=>{
      // Touch implicitly captures the initial wheel/button. Its loss bubbles
      // here when the frame takes over after the first notch.
      if(e.target===frame)release(e);
    });
    mount(id);
    if(autoStart && !reduced)timer=setTimeout(toggle,800);
    return ()=>{
      autoplay(false);observer.disconnect();abort.abort();
      for(const handle of [raf,listFrame,dragFrame,loadFrame,resizeFrame])cancelAnimationFrame(handle);
      disposeCanvas();
      light.clearRect(0,0,3,4);
      frame.replaceChildren();tracks.replaceChildren();
      $('search').value='';
    };
  }

  function display(collection,autoStart=false){
    document.getElementById('status-close').click();
    session?.();session=null;
    $('source').hidden=!external;
    $('apply').hidden=!!external;
    $('blank').hidden=!!collection;
    layout.hidden=$('players').hidden=$('focus').hidden=!collection;
    room.classList.toggle('immersive',autoStart);
    room.scrollTop=0;
    if(collection)session=start(collection,autoStart);
    (autoStart ? $('exit') : room).focus({preventScroll:true});
  }
  function route(){
    const active=location.hash==='#playback';
    if(active ? !room.hidden : room.hidden)return;
    room.hidden=!active;
    document.body.classList.toggle('browsing',active);
    if(active){
      document.getElementById('welcome').hidden=true;
      display(external || editor.collection());
    }else{
      document.getElementById('status-close').click();
      session?.();session=null;
      room.classList.remove('immersive');
      window.dispatchEvent(new Event('resize'));
      document.querySelector('.app-bar [data-enter-playback]').focus({preventScroll:true});
    }
  }
  function close(){
    if(history.state?.playback)history.back();
    else {
      history.replaceState(history.state,'',location.pathname+location.search);
      route();
    }
  }
  function connect(api){
    editor=api;
    const theme=ThemeRegistry.catalog.playback;
    for(const v of theme.families[0].variants){
      const b=document.createElement('button');
      b.type='button';b.dataset.playerId=v.id;b.textContent=v.label;
      $('players').append(b);
    }
    for(const p of theme.palettes){
      const b=document.createElement('button');
      b.type='button';b.dataset.metal=p.id;b.title=p.name;b.setAttribute('aria-label',p.name);
      b.style.backgroundColor=p.bg;$('colors').append(b);
    }
    for(const b of triggers)b.addEventListener('click',()=>{
      history.pushState({playback:true},'','#playback');
      route();
    });
    $('back').onclick=close;
    $('reset').onclick=()=>{external=null;display(editor.collection());};
    $('open').onclick=()=>$('file').click();
    $('file').onchange=async()=>{
      const file=$('file').files[0];
      if(!file)return;
      $('file').value='';
      setBusy($('open'),'正在打开…');
      const previous=external;
      try{
        const collection=editor.collection(await ChartProject.read(file));
        if(!collection)throw new Error('工程里没有可浏览的作品');
        if(room.hidden)return;
        external=collection;
        display(collection,true);
      }catch(error){
        if(external!==previous){
          external=previous;
          display(previous || editor.collection());
        }
        showStatus('打开失败，'+error.message,true);
      }finally{clearBusy($('open'));}
    };
    document.getElementById('project-share').onclick=e=>{
      const collection=editor.collection();
      ChartProject.share(collection?.snapshot(collection.id,collection.metal),e.currentTarget);
    };
    window.addEventListener('hashchange',route);
    window.addEventListener('DOMContentLoaded',async()=>{
      await window.draftReady;
      readyToRender=true;
      route();
    });
  }
  function ready(){
    if(readyToRender && !room.hidden && !session && !external)display(editor.collection());
  }
  return {connect,ready};
})();
