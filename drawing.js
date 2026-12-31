// Local bitmap editing. A separate alpha mask keeps cut-outs reversible.
// Neither the source nor the mask leaves the browser.
const Drawing = (() => {
  const $=id=>document.getElementById(id);
  const options=$('paint-options'), preview=document.createElement('canvas');
  preview.id='paint-preview';
  preview.setAttribute('aria-label','在海报上绘图');
  const controls=[...options.querySelectorAll('[data-tools]')];
  const toolButtons=[...document.querySelectorAll('.creative-add [data-tool]')];
  let session;
  function canvas(w,h) {
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    return c;
  }
  async function load(src) {
    const image=new Image();
    image.src=src;await image.decode();
    return image;
  }
  function copy(c) {
    const next=canvas(c.width,c.height);
    next.getContext('2d').drawImage(c,0,0);
    return next;
  }
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function applyEffects(src,mask,item,maxEdge) {
    const sw=src.naturalWidth||src.width,sh=src.naturalHeight||src.height;
    const scale=Math.min(1,maxEdge/Math.max(sw,sh));
    const w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
    const ink=canvas(w,h),ctx=ink.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(src,0,0,w,h);
    if (mask) {
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0,w,h);
      ctx.globalCompositeOperation='source-over';
    }
    const {brightness=0,contrast=0,saturation=0,warmth=0}=item;
    if (brightness||contrast||saturation||warmth) {
      const pixels=ctx.getImageData(0,0,w,h),p=pixels.data;
      const c=(100+contrast)/(100-contrast*.8),sat=1+saturation/100;
      for (let i=0;i<p.length;i+=4) {
        const grey=p[i]*.2126+p[i+1]*.7152+p[i+2]*.0722;
        const base=(grey-128)*c+128+brightness*1.8;
        p[i]=base+(p[i]-grey)*sat*c+warmth*.65;
        p[i+1]=base+(p[i+1]-grey)*sat*c;
        p[i+2]=base+(p[i+2]-grey)*sat*c-warmth*.65;
      }
      ctx.putImageData(pixels,0,0);
    }
    const side=Math.min(w,h);
    const stroke=(item.stroke||0)*side/100, blur=(item.shadow||0)*side/1500;
    const pad=Math.ceil(stroke+blur*2.5);
    if (!pad) return ink;
    const result=canvas(w+pad*2,h+pad*2),b=result.getContext('2d');
    if (stroke) {
      const steps=clamp(Math.ceil(stroke*2),16,64);
      for (let i=0;i<steps;i++) {
        const theta=Math.PI*2*i/steps;
        b.drawImage(ink,pad+stroke*Math.cos(theta),pad+stroke*Math.sin(theta));
      }
      b.globalCompositeOperation='source-in';b.fillStyle=item.strokeColor||'#ffffff';
      b.fillRect(0,0,result.width,result.height);b.globalCompositeOperation='source-over';
    }
    b.drawImage(ink,pad,pad);
    if (blur) {
      const silhouette=copy(result);
      b.clearRect(0,0,result.width,result.height);
      b.shadowColor='rgba(0,0,0,.48)';b.shadowOffsetY=blur*.55;b.shadowBlur=blur;
      b.drawImage(silhouette,0,0);
      silhouette.width=0;
    }
    result.pad=pad;
    ink.width=0;
    return result;
  }
  const needsEffects=item=>item.mask||item.stroke||item.shadow||item.brightness||item.contrast||item.saturation||item.warmth;
  async function render(item,src,maxEdge=Infinity,mask) {
    return needsEffects(item)?applyEffects(src,mask||(item.mask?await load(item.mask):null),item,maxEdge):src;
  }
  let picture,mask,original,tool='brush',down,path=[],pending,handler,busy=false;
  const past=[],future=[];
  const color=()=>$('paint-color').value;
  const size=()=>Math.max(1,$('paint-size').valueAsNumber*Math.max(picture.width,picture.height)/800);
  const actions={
    brush:'拖动画线，笔宽随画布尺寸等比缩放。',
    erase:'拖动隐藏局部。打开图层蒙版可恢复。',
    fill:'点击填充颜色相近的连通区域。空白画布可直接填满。',
    shape:'拖动绘制实心形状。按 Shift 保持正方形或正圆。',
    crop:'拖动选取裁切范围。按 Shift 等比裁切，形状外保留透明。',
    wand:'点击选取相邻的近似颜色，通过容差控制范围。可隐藏背景或保留主体。',
    pen:'点击加点，按住拖动设置曲线方向。至少三个点后闭合路径。',
    pick:'点击画面吸取颜色，然后切换到画笔或填充。'
  };
  // All measurements are in the poster's own units, before viewport zoom.
  // A crop changes the local origin, including on a rotated or mirrored layer.
  function fitPreview() {
    const {item,surface,box}=session, {x,y,width,height}=box;
    Object.assign(preview.style,{
      left:x+'px',top:y+'px',width:width+'px',height:height+'px',
      opacity:(item?.opacity??100)/100,mixBlendMode:item?.blend||'normal',
      transform:'translate(-50%,-50%) rotate('+(item?.rotation||0)+'deg) scale('+
        (item?.flipX?-1:1)+','+(item?.flipY?-1:1)+')'
    });
    preview.classList.toggle('scoped',!!item||width<surface.clientWidth||height<surface.clientHeight);
  }
  function offset(x,y,inverse=false) {
    const {item}=session, a=(item?.rotation||0)*Math.PI/180;
    const c=Math.cos(a),s=Math.sin(a),fx=item?.flipX?-1:1,fy=item?.flipY?-1:1;
    return inverse?{x:fx*(x*c+y*s),y:fy*(y*c-x*s)}:{x:x*fx*c-y*fy*s,y:x*fx*s+y*fy*c};
  }
  function subBox(left,top,w,h) {
    const b=session.box,sx=b.width/picture.width,sy=b.height/picture.height;
    const d=offset((left+w/2)*sx-b.width/2,(top+h/2)*sy-b.height/2);
    return {x:b.x+d.x,y:b.y+d.y,width:w*sx,height:h*sy};
  }
  function refresh() {
    $('paint-undo').disabled=!past.length;
    $('paint-redo').disabled=!future.length;
    $('history-undo').disabled=!past.length;
    $('history-redo').disabled=!future.length;
    $('pen-end').disabled=path.length<3;
    $('pen-back').disabled=!path.length;
    const {width:w,height:h}=picture;
    if (preview.width!==w||preview.height!==h) {preview.width=w;preview.height=h;}
    const ctx=preview.getContext('2d');
    ctx.clearRect(0,0,w,h);ctx.drawImage(picture,0,0);
    if (mask) {
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);
      ctx.globalCompositeOperation='source-over';
    }
    if (path.length) {
      const u=w/(preview.clientWidth||500);
      ctx.lineWidth=2*u;ctx.strokeStyle='#087eff';ctx.fillStyle='#fff';
      ctx.stroke(curve(false));
      for (const p of path) {
        ctx.beginPath();ctx.moveTo(p.x-p.dx,p.y-p.dy);ctx.lineTo(p.x+p.dx,p.y+p.dy);ctx.stroke();
        ctx.beginPath();ctx.arc(p.x,p.y,4*u,0,Math.PI*2);ctx.fill();ctx.stroke();
      }
    }
  }
  function selectTool(next) {
    if(!session||!actions[next]||down) return;
    tool=next;path=[];down=null;
    $('art-title').textContent=toolButtons.find(b=>b.dataset.tool===next).textContent.trim();
    $('creation-properties').scrollTop=0;
    for (const b of toolButtons) b.setAttribute('aria-pressed',b.dataset.tool===next);
    for (const node of controls) node.hidden=!node.dataset.tools.split(' ').includes(next);
    $('paint-tip').textContent=actions[next];
    refresh();
  }
  function releaseHistory(list) {
    for (const state of list) {state.picture.width=0;if(state.mask)state.mask.width=0;}
    list.length=0;
  }
  function remember(editPixels=false) {
    releaseHistory(future);
    past.push({picture:copy(picture),mask:mask&&copy(mask),original,box:session.box});
    if (editPixels) original=null;
    // Bound scratch memory by total pixels as well as action count.
    while (past.length>1 && (past.length>20 || past.reduce((n,s)=>n+s.picture.width*s.picture.height*(s.mask?2:1),0)>16000000))
      releaseHistory([past.shift()]);
  }
  function step(from,to) {
    if (!from.length||down)return;
    to.push({picture,mask,original,box:session.box});
    session.box=from.at(-1).box;fitPreview();
    ({picture,mask,original}=from.pop());path=[];refresh();
  }
  function maskContext() {
    if (!mask) {
      mask=canvas(picture.width,picture.height);
      mask.getContext('2d').fillRect(0,0,mask.width,mask.height);
    }
    return mask.getContext('2d');
  }
  function maskWith(region,action=$('paint-action').value) {
    const ctx=maskContext();
    ctx.save();
    ctx.globalCompositeOperation={remove:'destination-out',keep:'destination-in',restore:'source-over'}[action];
    ctx.drawImage(region,0,0);ctx.restore();
    region.width=0;refresh();
  }
  function curve(close) {
    const shape=new Path2D();
    shape.moveTo(path[0].x,path[0].y);
    for(let i=1;i<path.length+Number(close);i++){
      const a=path[i-1],b=path[i%path.length];
      shape.bezierCurveTo(a.x+a.dx,a.y+a.dy,b.x-b.dx,b.y-b.dy,b.x,b.y);
    }
    if(close) shape.closePath();
    return shape;
  }
  function shapeAt(a,b) {
    const left=Math.floor(Math.min(a.x,b.x)),top=Math.floor(Math.min(a.y,b.y));
    const w=Math.ceil(Math.max(a.x,b.x))-left,h=Math.ceil(Math.max(a.y,b.y))-top;
    const p=new Path2D(),x=left+w/2,y=top+h/2;
    switch ($('paint-shape').value) {
      case 'ellipse':p.ellipse(x,y,w/2,h/2,0,0,Math.PI*2);break;
      case 'round':p.roundRect(left,top,w,h,Math.min(w,h)*.16);break;
      case 'triangle':p.moveTo(x,top);p.lineTo(left+w,top+h);p.lineTo(left,top+h);p.closePath();break;
      case 'star':
        for(let i=0;i<10;i++){
          const t=i*Math.PI/5-Math.PI/2,r=i%2?.22:.5;
          p.lineTo(x+w*r*Math.cos(t),y+h*r*Math.sin(t));
        }
        p.closePath();break;
      default:p.rect(left,top,w,h);
    }
    return {p,left,top,w,h};
  }
  function crop(bounds) {
    const {p,left,top,w,h}=bounds;
    if(w<2||h<2)return;
    remember(true);
    const cut=source=>{
      const target=canvas(w,h),ctx=target.getContext('2d');
      ctx.translate(-left,-top);ctx.clip(p);ctx.drawImage(source,0,0);
      return target;
    };
    session.box=subBox(left,top,w,h);fitPreview();
    picture=cut(picture);
    if(mask)mask=cut(mask);
    refresh();
  }
  function flood(point) {
    const {width:w,height:h}=picture;
    const ctx=picture.getContext('2d'),image=ctx.getImageData(0,0,w,h),p=image.data;
    const start=Math.min(w-1,Math.floor(point.x))+Math.min(h-1,Math.floor(point.y))*w;
    const seed=p.slice(start*4,start*4+4),tol=$('paint-tolerance').valueAsNumber;
    const region=canvas(w,h),r=region.getContext('2d'),out=r.createImageData(w,h);
    const queue=new Uint32Array(w*h),seen=new Uint8Array(w*h);
    let head=0,tail=0;
    function visit(i) {
      if(seen[i])return;
      seen[i]=1;
      const j=i*4;
      for(let c=0;c<4;c++) if(Math.abs(p[j+c]-seed[c])>tol)return;
      queue[tail++]=i;
    }
    visit(start);
    const rgb=parseInt(color().slice(1),16);
    while(head<tail) {
      const i=queue[head++],j=i*4;
      if(tool==='fill') {
        p[j]=rgb>>16;p[j+1]=rgb>>8&255;p[j+2]=rgb&255;p[j+3]=255;
      } else out.data[j+3]=255;
      if(i%w)visit(i-1);
      if(i%w<w-1)visit(i+1);
      if(i>=w)visit(i-w);
      if(i+w<w*h)visit(i+w);
    }
    remember(tool==='fill');
    if(tool==='fill')ctx.putImageData(image,0,0);
    else {r.putImageData(out,0,0);maskWith(region);}
    refresh();
  }
  function point(e) {
    const {box,surface}=session,rect=surface.getBoundingClientRect();
    const d=offset((e.clientX-rect.left)*surface.clientWidth/rect.width-box.x,
      (e.clientY-rect.top)*surface.clientHeight/rect.height-box.y,true);
    const w=picture.width,h=picture.height;
    let x=clamp((d.x/box.width+.5)*w,0,w),y=clamp((d.y/box.height+.5)*h,0,h);
    if(down&&e.shiftKey&&['crop','shape'].includes(tool)){
      const len=Math.min(Math.abs(x-down.x),Math.abs(y-down.y));
      x=down.x+Math.sign(x-down.x)*len;y=down.y+Math.sign(y-down.y)*len;
    }
    return {x,y,dx:0,dy:0};
  }
  function line(a,b) {
    const ctx=tool==='erase'?maskContext():picture.getContext('2d');
    ctx.save();
    if(tool==='erase')ctx.globalCompositeOperation='destination-out';
    ctx.strokeStyle=color();ctx.lineWidth=size();ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x+.001,b.y);ctx.stroke();ctx.restore();
  }
  preview.onpointerdown=e=>{
    if (e.button!==0||preview.closest('.pan-ready')) return;
    e.stopPropagation();e.preventDefault();
    if(down)return;
    const a=point(e);
    if(tool==='pick') {
      const p=preview.getContext('2d').getImageData(Math.floor(a.x),Math.floor(a.y),1,1).data;
      $('paint-color').value='#'+[...p.slice(0,3)].map(n=>n.toString(16).padStart(2,'0')).join('');
      return;
    }
    if (tool==='wand'||tool==='fill') return flood(a);
    preview.setPointerCapture(e.pointerId);down={...a,id:e.pointerId};pending=a;
    if (tool==='pen')path.push(a);
    if (tool==='brush'||tool==='erase') {remember(tool==='brush');line(a,a);}
    refresh();
  };
  preview.onpointermove=e=>{
    if(e.pointerId!==down?.id)return;
    const b=point(e);
    if(tool==='pen')Object.assign(path.at(-1),{dx:b.x-down.x,dy:b.y-down.y});
    if(tool==='brush'||tool==='erase')line(pending,b);
    pending=b;refresh();
    if(tool==='shape'||tool==='crop'){
      const ctx=preview.getContext('2d');
      const {p}=shapeAt(down,b);
      if(tool==='shape'){ctx.fillStyle=color();ctx.fill(p);}
      else {ctx.strokeStyle='#087eff';ctx.lineWidth=2*picture.width/preview.clientWidth;ctx.stroke(p);}
    }
  };
  preview.onpointerup=e=>{
    if(e.pointerId!==down?.id)return;
    const end=point(e),bounds=shapeAt(down,end);
    if (tool==='brush'||tool==='erase')line(pending,end);
    down=null;
    if(tool==='crop')crop(bounds);
    if(tool==='shape' && bounds.w && bounds.h){
      remember(true);const ctx=picture.getContext('2d');ctx.fillStyle=color();ctx.fill(bounds.p);
    }
    refresh();
  };
  preview.onpointercancel=()=>{down=null;refresh();};
  preview.ondblclick=e=>e.stopPropagation();
  $('pen-back').onclick=()=>{path.pop();refresh();};
  $('pen-end').onclick=()=>{
    if(path.length<3)return;
    remember();const region=canvas(picture.width,picture.height);
    region.getContext('2d').fill(curve(true));path=[];maskWith(region);
  };
  $('crop-all').onclick=()=>crop(shapeAt({x:0,y:0},{x:picture.width,y:picture.height}));
  $('clear-mask').onclick=()=>{remember();mask=null;refresh();};
  $('invert-mask').onclick=()=>{
    remember();
    const ctx=maskContext();ctx.save();ctx.globalCompositeOperation='xor';
    ctx.fillRect(0,0,picture.width,picture.height);ctx.restore();refresh();
  };
  $('paint-undo').onclick=()=>step(past,future);
  $('paint-redo').onclick=()=>step(future,past);
  // Keep a new drawing movable by trimming the unused transparent margins.
  function trim() {
    const {width:w,height:h}=picture;
    const rgba=picture.getContext('2d').getImageData(0,0,w,h).data;
    let left=w,top=h,right=-1,bottom=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
      if (!rgba[(y*w+x)*4+3]) continue;
      left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=y;
    }
    if (right<left) return false;
    const minWidth=Math.ceil(w*.02);
    left=clamp(left,0,w-minWidth);right=Math.max(right,left+minWidth-1);
    const width=right-left+1,height=bottom-top+1;
    if(width===w&&height===h)return true;
    const slice=c=>{
      const result=canvas(width,height);
      result.getContext('2d').drawImage(c,-left,-top);
      return result;
    };
    session.box=subBox(left,top,width,height);
    picture=slice(picture);if(mask)mask=slice(mask);
    return true;
  }
  function close() {
    if (!session)return;
    if(session.node)session.node.hidden=false;
    preview.remove();preview.width=0;
    releaseHistory(past);releaseHistory(future);
    picture=mask=handler=original=down=session=null;path=[];
    $('mask-source').onchange=null;
    for(const b of toolButtons)b.setAttribute('aria-pressed',b.id==='move-tool');
    options.hidden=true;
    $('inspector').hidden=false;
    document.body.classList.remove('painting');
    Creation.syncHistory();
    for(const el of blocked)el.inert=false;
  }
  function apply() {
    if (busy||!session)return;
    if(path.length>=3)$('pen-end').click();
    if(!past.length||(!session.item&&!trim()))return close();
    const data=original||picture.toDataURL('image/png');
    if (!data.startsWith('data:image/')) return showStatus('图像太大，请尝试较小的图片',true);
    const {box,surface,item,initial}=session;
    const result={data,mask:mask?.toDataURL('image/png')||null};
    if (!item||box!==initial) Object.assign(result,{
      x:clamp(100*box.x/surface.clientWidth,0,100),y:clamp(100*box.y/surface.clientHeight,0,100),
      width:clamp(100*box.width/surface.clientWidth,2,100)
    });
    const commit=handler;
    close();commit(result);
  }
  $('paint-cancel').onclick=close;
  $('paint-apply').onclick=apply;
  for (const key of ['size','tolerance']) {
    const slider=$('paint-'+key),output=$('paint-'+key+'-output');
    slider.oninput=()=>{
      output.textContent=slider.value;
      output.classList.toggle('changed',slider.value!==slider.defaultValue);
    };
    slider.ondblclick=output.onclick=()=>{slider.value=slider.defaultValue;slider.oninput();};
  }
  const blocked=['layer-panel','mobile-panes','page-next','page-prev','fullscreen','mode-edit','create-export','open-add'].map($);
  blocked.push(document.querySelector('.app-bar [data-enter-playback]'));
  window.addEventListener('keydown',e=>{
    if(!session)return;
    if((e.metaKey||e.ctrlKey)&&['y','z'].includes(e.key.toLowerCase())) {
      e.preventDefault();e.stopImmediatePropagation();
      $(e.shiftKey||e.key.toLowerCase()==='y'?'paint-redo':'paint-undo').click();
    } else if(e.key==='Escape') {e.stopImmediatePropagation();close();}
    else if(e.key==='Enter' && !e.target.closest('button,select,input')) apply();
  },true);
  async function open(context,onApply,sources=[]) {
    if(busy||session)return;
    busy=true;
    const {item,surface,node,box,start}=context;
    try {
      original=item?.data;
      const img=original?await load(original):null;
      const alpha=item?.mask?await load(item.mask):null;
      if(!surface.isConnected||!document.body.classList.contains('creating'))return;
      picture=canvas(img?.naturalWidth||surface.clientWidth,img?.naturalHeight||surface.clientHeight);
      if(img)picture.getContext('2d').drawImage(img,0,0);
      mask=alpha?copy(alpha):null;
      session={...context,initial:box};
      handler=onApply;
      const menu=$('mask-source');
      menu.replaceChildren(new Option('从其他图层剪贴…',''),...sources.map((s,i)=>new Option(s.name,i)));
      menu.hidden=!sources.length;
      menu.onchange=async()=>{
        const source=sources[menu.value];menu.value='';
        if(!source)return;
        const owner=picture;
        let img;
        try { img=await source.render(); }
        catch { return showStatus('无法读取所选图层',true); }
        if(!img||owner!==picture)return;
        remember();
        const region=canvas(picture.width,picture.height);
        const scale=Math.min(region.width/img.width,region.height/img.height);
        const w=img.width*scale,h=img.height*scale;
        region.getContext('2d').drawImage(img,(region.width-w)/2,(region.height-h)/2,w,h);
        maskWith(region,'keep');
      };
      $('mask-panel').open=false;
      for(const el of blocked)el.inert=true;
      document.body.classList.add('painting');
      $('paint-target').textContent=item?'正在编辑 · '+item.name:'新绘图层 · 当前页';
      $('inspector').hidden=true;
      options.hidden=false;
      surface.insertBefore(preview,node||null);
      if(node)node.hidden=true;
      fitPreview();selectTool(start);
      // A mobile inspector changes the stage height immediately. Do not
      // leave a frame in which the first stroke uses the previous zoom.
      window.posterView.refresh();
    } catch {close();showStatus('无法打开图片，请检查图片格式',true);}
    finally {busy=false;}
  }
  return {open,close,apply,selectTool,render,load,needsEffects,get active(){return !!session;}};
})();
