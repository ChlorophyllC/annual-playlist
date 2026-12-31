// Template positions stay fixed. Each page stores its own stacking order.
// Coordinates refer to the layer centre, as percentages of the printed page.
const Creation = (() => {
  const $ = id => document.getElementById(id);
  const mountPoint = $('poster-mount');
  const body = document.body;
  const limit = 30;
  const multi=new Set(), selectedPages=new Map();
  const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
  const uuid = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  let project, page = 1, pages = 1, active = false, selection, surface, save;
  const undoStack = [], redoStack = [];
  const layers = () => project.customElements || [];
  const current = () => layers().find(item => item.id === selection);
  const nameOf = item => item.kind === 'text' ? item.text.trim().slice(0,40) || '文字' : item.name;
  const applies = (item,n) => {
    if (item.scope === 'front') return n === 1;
    if (item.scope === 'inner') return n > 1;
    if (item.scope === 'custom') return item.pages.includes(n);
    if (item.scope === 'page') return n === item.page;
    return true;
  };
  // Persist stable keys, never a font string supplied by an imported project.
  const fonts={
    inter:['Inter · 系统无衬线','Inter, ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'],
    helvetica:['Helvetica Neue','"Helvetica Neue", Arial, "PingFang SC", sans-serif'],
    sans:['Arial','Arial, "Helvetica Neue", sans-serif'],
    serif:['Georgia','Georgia, "Songti SC", "Noto Serif CJK SC", serif'],
    times:['Times New Roman','"Times New Roman", "Songti SC", serif'],
    impact:['Impact','Impact, "Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif'],
    courier:['Courier New','"Courier New", monospace'],
    mono:['系统等宽','ui-monospace, "SF Mono", Menlo, Consolas, "Courier New", monospace'],
    system:['系统字体','system-ui, sans-serif'],
    pingfang:['苹方','"PingFang SC", "Microsoft YaHei", sans-serif'],
    songti:['宋体','"Songti SC", "Noto Serif CJK SC", serif'],
    yahei:['微软雅黑','"Microsoft YaHei", "PingFang SC", sans-serif'],
    menlo:['Menlo','Menlo, Consolas, monospace'],
    sfmono:['SF Mono','"SF Mono", SFMono-Regular, Menlo, monospace'],
    consolas:['Consolas','Consolas, Menlo, monospace'],
    noto:['思源宋体','"Noto Serif CJK SC", "Songti SC", serif'],
    condensed:['Avenir Next Condensed','"Avenir Next Condensed", "Arial Narrow", sans-serif'],
    narrow:['Arial Narrow','"Arial Narrow", "Helvetica Neue", sans-serif'],
    black:['Arial Black','"Arial Black", Impact, sans-serif']
  };
  const familyName=css=>css.split(',')[0].replace(/['"]/g,'').trim().toLowerCase();
  const fontIndex=new Map(Object.entries(fonts).map(([id,[,family]])=>[familyName(family),id]));
  let preferredFont='sans',fontPoster;
  function fontMenu() {
    const poster=mountPoint.querySelector('.poster');
    if(!poster||fontPoster===poster)return;
    fontPoster=poster;
    const used=new Map();
    const roles=[['主标题','svg text,.tape-headline,.pb-title'],['标题','.poster-title'],
      ['作品名','.poster-song,.pb-song'],['音乐人','.poster-artist,.pb-artist'],
      ['刊头','.poster-kicker,.issue-mast [data-field]'],['副标题','.poster-subtitle [data-field]'],
      ['序号','.poster-rank,.directory-rank,.step-rank'],['页脚','.poster-footer [data-field]']];
    for(const [role,selector] of roles) {
      for (const node of poster.querySelectorAll(selector)) {
        if (!node.getClientRects().length||!node.textContent.trim())continue;
        const key=fontIndex.get(familyName(getComputedStyle(node).fontFamily));
        if (!key)continue;
        if (!used.has(key))used.set(key,new Set());
        used.get(key).add(role);
      }
    }
    preferredFont=used.keys().next().value||'sans';
    const menu=$('layer-font');
    menu.replaceChildren();
    for(const [label,keys] of [['本页正在使用',[...used.keys()]],['其他字体',Object.keys(fonts).filter(k=>!used.has(k))]]) {
      if (!keys.length)continue;
      const group=document.createElement('optgroup');group.label=label;
      for(const key of keys) {
        const [name,css]=fonts[key];
        const roles=used.get(key);
        const option=new Option(name+(roles?' · '+[...roles].slice(0,2).join('、'):''),key);
        option.style.fontFamily=css;
        option.title=name+(roles?' · '+[...roles].join('、'):'');
        group.append(option);
      }
      menu.append(group);
    }
  }
  const effects={blend:'normal',stroke:0,strokeColor:'#ffffff',shadow:0,brightness:0,contrast:0,saturation:0,warmth:0};
  const control=key=>$(key==='strokeColor'?'stroke-color':'layer-'+key);
  let picking=false;
  function normalize(items) {
    if (!Array.isArray(items)) return [];

    const ids = new Set();
    const result=items.map(item => {
      if (!['text','image'].includes(item?.kind)) throw new Error('不支持的创作图层');
      const num = (key,initial,min,max) => Number.isFinite(item[key]) ? clamp(item[key],min,max) : initial;
      const id = typeof item.id === 'string' && /^[\w-]{1,80}$/.test(item.id) && !ids.has(item.id) ? item.id : uuid();
      ids.add(id);
      const clean = {id,kind:item.kind,x:num('x',50,0,100),y:num('y',50,0,100),
        width:num('width',25,2,100),rotation:num('rotation',0,-180,180),opacity:num('opacity',100,0,100),
        flipX:item.flipX===true,flipY:item.flipY===true,hidden:item.hidden===true,locked:item.locked===true,
        scope:['page','front','inner','custom','all'].includes(item.scope) ? item.scope : 'all',
        page:Math.round(num('page',1,1,10000)),
        pages:Array.isArray(item.pages) ? [...new Set(item.pages.filter(n=>Number.isInteger(n)&&n>0&&n<=10000))] : []};
      if (item.kind === 'image') {
        if (typeof item.data !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(item.data))
          throw new Error('装饰图片必须为本地 PNG、JPG 或 WebP 图片');
        clean.name = String(item.name || '图片').slice(0,100);
        clean.data = item.data;
        if(item.mask) {
          if (typeof item.mask!=='string'||!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(item.mask)) throw new Error('无效的图层蒙版');
          clean.mask=item.mask;
        }
      } else {
        clean.text = String(item.text ?? '').slice(0,120);
        clean.color = /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : '#171619';
        clean.bold = item.bold !== false;
        clean.font = typeof item.font==='string'&&Object.hasOwn(fonts,item.font)?item.font:'sans';
        if (item.italic) clean.italic=true;
      }
      for(const key of ['stroke','shadow','brightness','contrast','saturation','warmth']) {
        if(Number.isFinite(item[key])) clean[key]=num(key,0,['stroke','shadow'].includes(key)?0:-100,key==='stroke'?5:100);
      }
      if (typeof item.group==='string' && /^[\w-]{1,80}$/.test(item.group)) clean.group=item.group;
      if (['normal','multiply','screen','overlay','soft-light'].includes(item.blend)) clean.blend=item.blend;
      if (typeof item.strokeColor==='string' && /^#[0-9a-f]{6}$/i.test(item.strokeColor)) clean.strokeColor=item.strokeColor;
      return clean;
    });
    if (pageOverflow(result)) throw new Error('每页最多支持 30 个创作图层');
    return result;
  }

  // Screen, PNG and PSD use one text layout and the same aspect fit.
  function lettering(item, targetWidth=0) {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    const family = (fonts[item.font]||fonts.sans)[1];
    const font = (item.italic?'italic ':'')+(item.bold ? 'bold ' : '') + '128px ' + family;
    ctx.font = font;
    const lines = item.text.split(/\r?\n/);
    const w = Math.ceil(Math.max(50,...lines.map(line=>ctx.measureText(line).width))) + 32;
    const h = lines.length * 168;
    const scale = Math.min(Math.max(2,targetWidth/w), 4800 / Math.max(w,h), Math.sqrt(12000000/(w*h)));
    canvas.width = Math.ceil(w*scale);
    canvas.height = Math.ceil(h*scale);
    ctx.scale(scale,scale);
    ctx.font = font;
    ctx.fillStyle = item.color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    lines.forEach((line,index)=>ctx.fillText(line,w/2,84+index*168));
    return canvas;
  }
  function geometry(item,source,w,h) {
    const pad=(source.pad||0)*2;
    const ratio = ((source.naturalHeight || source.height)-pad) / ((source.naturalWidth || source.width)-pad) || 1;
    const width = Math.min(w*item.width/100,h/ratio);
    return {x:w*item.x/100,y:h*item.y/100,width,height:width*ratio,angle:item.rotation*Math.PI/180};
  }
  function place(node,item) {
    const art = node.firstElementChild;
    const g = geometry(item,art,surface.clientWidth,surface.clientHeight);
    Object.assign(node.style,{left:item.x+'%',top:item.y+'%',width:g.width+'px',height:g.height+'px',
      transform:'translate(-50%,-50%) rotate('+item.rotation+'deg)'});
    node.style.mixBlendMode=item.blend||'normal';
    if (art.pad) {
      const px=100*art.pad/(art.width-2*art.pad), py=100*art.pad/(art.height-2*art.pad);
      Object.assign(art.style,{position:'absolute',left:-px+'%',top:-py+'%',width:(100+2*px)+'%',height:(100+2*py)+'%'});
    }
    Object.assign(art.style,{opacity:item.opacity/100,transform:'scale('+(item.flipX?-1:1)+','+(item.flipY?-1:1)+')'});
  }
  async function artwork(item,width=0) {
    const src=item.kind==='text'?lettering(item,width):await Drawing.load(item.data);
    return Drawing.render(item,src);
  }
  const nodeFor=item=>surface.querySelector('[data-custom-id="'+item.id+'"]');
  const paintKeys=['text','bold','italic','font','color','data','mask',...Object.keys(effects)];
  // Reuse decoded pixels over the whole slider gesture. Only the selected
  // image is retained. Full-size exports never use the interactive proxy.
  let tuning;
  async function tunedPreview(node,item,quick) {
    if (!tuning||tuning.node!==node||tuning.data!==item.data||tuning.mask!==item.mask) {
      tuning={node,data:item.data,mask:item.mask,ready:Promise.all([Drawing.load(item.data),item.mask?Drawing.load(item.mask):null])};
    }
    const [src,mask]=await tuning.ready;
    const edge=quick?clamp(Math.ceil(Math.max(node.clientWidth,node.clientHeight)*devicePixelRatio/parseFloat(surface.style.getPropertyValue('--unit')||1)),240,560):Infinity;
    if (!Drawing.needsEffects(item))return src;
    return Drawing.render(item,src,edge,mask);
  }
  function redraw(node,item,quick=false) {
    if (!node) return;
    node.appearance={...item};
    cancelAnimationFrame(node.frame);
    node.frame=requestAnimationFrame(async()=>{
      const frame=node.frame;
      try {
        if (!node.isConnected)return;
        const result=await (item.kind==='image'?tunedPreview(node,{...item},quick):artwork({...item}));
        if (!node.isConnected || node.frame!==frame) return;
        if (result.tagName==='IMG') {result.draggable=false;result.alt=item.name;}
        if (result!==node.firstElementChild)node.firstElementChild.replaceWith(result);
        place(node,item);
      } catch {if(node.isConnected) showStatus('无法读取图层或蒙版',true);}
    });
  }
  function units() {
    if (!surface?.isConnected) return;
    const width=surface.getBoundingClientRect().width;
    if (width) surface.style.setProperty('--unit',surface.clientWidth/width);
  }
  const pageLayers = () => layers().filter(item=>applies(item,page));
  const orderFor = key => Array.isArray(project.printOrders?.[key]) ? project.printOrders[key] : [];
  const stack = () => PosterParts.stack(parts,pageLayers(),orderFor(printKey));
  const nativeItem = () => parts.flatMap(g=>g.items).find(i=>i.id===selection);
  function pageOverflow(items) {
    let all=0,inner=0;
    const counts=new Map();
    for (const item of items) {
      if (item.scope==='all') {all++;continue;}
      if (item.scope==='inner') {inner++;continue;}
      const list=item.scope==='custom'?item.pages:[item.scope==='front'?1:item.page];
      for (const n of list) counts.set(n,(counts.get(n)||0)+1);
    }
    if (all>limit) return 1;
    if (all+inner>limit) return 2;
    for (const [n,count] of counts) if (count+all+(n===1?0:inner)>limit) return n;
    return 0;
  }
  function checkLimit(items) {
    const n=pageOverflow(items);
    if (n) showStatus('第 '+n+' 页最多可放 '+limit+' 个创作图层，请调整应用页面。',true);
    return !n;
  }
  function reorder(id,target,above=false) {
    const all=stack().all.map(i=>i.id);
    if (id===target || !all.includes(id) || !all.includes(target)) return;
    const moving=multi.has(id)?all.filter(key=>multi.has(key)):[id];
    if (moving.includes(target)) return;
    const next=all.filter(key=>!moving.includes(key));
    next.splice(next.indexOf(target)+Number(above),0,...moving);
    change(()=>{project.printOrders={...project.printOrders,[printKey]:next};});
  }
  function togglePart(id) {
    change(()=>{
      const hidden=hiddenParts(printKey);
      const next=hidden.includes(id)?hidden.filter(value=>value!==id):[...hidden,id];
      project.hiddenPosterParts={...project.hiddenPosterParts,[printKey]:next};
    });
  }
  function nativeName(entry) {
    const node=entry.node;
    return node.closest('.poster-item')?.title && entry.group==='covers'
      ? node.closest('.poster-item').title
      : node.alt || node.textContent.trim() || entry.label;
  }
  // Preserve grid, typography and transforms in raised portions of the
  // original layout. The shadow tree avoids duplicate editor controls.
  function plate(entries,hidden) {
    const allowed=new Set(entries.filter(i=>!hidden.includes(i.group)&&!hidden.includes(i.id)).map(i=>i.id));
    if (!allowed.size) return;
    const wrapper=document.createElement('div');
    wrapper.className='print-plate';
    wrapper.inert=true;
    const copy=mountPoint.querySelector('.poster').cloneNode(true);
    copy.style.visibility='hidden';
    for (const node of copy.querySelectorAll('[data-print-key]')) {
      const visible=allowed.has(node.dataset.printKey);
      node.removeAttribute('data-print-hidden');
      node.style.visibility=visible?'visible':'hidden';
      if (node.tagName==='IMG' && !visible) node.removeAttribute('src');
      if (node.tagName==='IMG' && visible) node.addEventListener('error',()=>{node.style.visibility='hidden';});
    }
    const style=document.createElement('style');
    style.textContent=ThemeRegistry.posterCSS();
    wrapper.attachShadow({mode:'closed'}).append(style,copy);
    surface.append(wrapper);
  }
  function rowEvents(row,id) {
    row.dataset.stackId=id;
    row.draggable=true;
    row.ondragstart=e=>{
      e.dataTransfer.setData('application/x-annual-layer',id);
      e.dataTransfer.effectAllowed='move';
    };
    row.ondragover=e=>{
      if (!e.dataTransfer.types.includes('application/x-annual-layer')) return;
      e.preventDefault();
      row.dataset.drop=e.clientY<row.getBoundingClientRect().top+row.offsetHeight/2?'above':'below';
    };
    row.ondragleave=()=>delete row.dataset.drop;
    row.ondrop=e=>{
      e.preventDefault();
      reorder(e.dataTransfer.getData('application/x-annual-layer'),id,row.dataset.drop==='above');
      delete row.dataset.drop;
    };
  }
  function eye(label,off,action) {
    const btn=document.createElement('button');
    btn.type='button';
    btn.setAttribute('aria-label',(off?'显示 ':'隐藏 ')+label);
    btn.setAttribute('aria-pressed',String(!off));
    btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[off?'hide':'show']+'</svg>';
    btn.onclick=action;
    return btn;
  }
  const expanded=new Set();
  function nativeRows(parent,items) {
    const first=items[0],hidden=hiddenParts(printKey);
    const section=document.createElement('details');
    section.className='native-section';
    const tag=first.group;
    section.open=expanded.has(tag) || items.some(i=>i.id===selection) || !!$('layer-search').value;
    section.ontoggle=()=>{
      if (!section.isConnected) return;
      if (section.open) expanded.add(tag); else expanded.delete(tag);
    };
    const header=document.createElement('summary');
    header.textContent=first.label+' · '+items.length;
    header.append(eye(first.label,hidden.includes(tag),e=>{e.preventDefault();togglePart(tag);}));
    section.append(header);
    for (const entry of items) {
      const row=document.createElement('div');
      row.className='native-row';
      row.toggleAttribute('data-current',selection===entry.id);
      const btn=document.createElement('button');
      const label=nativeName(entry);
      btn.title=label;
      if (entry.node.tagName==='IMG') {
        const img=new Image();img.src=entry.node.src;img.alt='';img.draggable=false;btn.append(img);
      }
      const name=document.createElement('span');
      name.textContent=label;
      btn.append(name);
      btn.onclick=()=>select(entry.id);
      const toggle=eye(label,hidden.includes(entry.id),()=>togglePart(entry.id));
      toggle.disabled=hidden.includes(tag);
      row.append(btn,toggle);
      rowEvents(row,entry.id);
      section.append(row);
    }
    parent.append(section);
  }
  function orderPanel() {
    const native=nativeItem();
    const item=current() || native;
    const list=stack().all.filter(i=>i.kind!=='native'||i.node.getClientRects().length);
    const index=list.findIndex(i=>i.id===selection);
    $('native-settings').hidden=!native;
    $('no-selection').hidden=!!item;
    $('order-tools').hidden=!item;
    if (!item) return;
    if (native) {
      $('native-title').textContent=nativeName(native);
      const off=hiddenParts(printKey);
      $('native-visible').disabled=off.includes(native.group);
      $('native-visible').textContent=off.includes(native.group)?'所在分组已隐藏':off.includes(native.id)?'显示此层':'隐藏此层';
    }
    $('layer-up').disabled=index<0||!list.slice(index+1).some(i=>!multi.has(i.id));
    $('layer-down').disabled=index<=0||!list.slice(0,index).some(i=>!multi.has(i.id));
    $('under-target').disabled=index<0;
    const options=[$('under-placeholder')];
    for (const target of [...list].reverse()) {
      if (target.id===selection || multi.has(target.id)) continue;
      const label=target.kind==='native'?target.label+' · '+nativeName(target):nameOf(target);
      options.push(new Option(label.slice(0,64),target.id));
    }
    $('under-target').replaceChildren(...options);
    $('under-target').value='';
  }
  function paintSurface() {
    if (!surface) return;
    const old=new Map([...surface.querySelectorAll('[data-custom-id]')].map(n=>[n.dataset.customId,n]));
    surface.replaceChildren();
    const poster=mountPoint.querySelector('.poster');
    parts=PosterParts.collect(poster);
    const plan=stack(),hidden=hiddenParts(printKey);
    PosterParts.apply(parts,[...hidden,...plan.lifted]);
    for (const {item,native} of plan.above) {
      if (native) {plate(native,hidden);continue;}
      if (item.hidden) continue;
      const previous=old.get(item.id);
      if (previous && paintKeys.every(k=>previous.appearance[k]===item[k])) {
        previous.toggleAttribute('data-locked',item.locked);
        surface.append(previous);
        place(previous,item);
        continue;
      }
      const node=document.createElement('div');
      node.className='creative-item';
      node.appearance={...item};
      node.dataset.customId=item.id;
      node.toggleAttribute('data-locked',item.locked);
      const art = item.kind==='text' ? lettering(item) : new Image();
      if (item.kind==='image') {
        art.alt=item.name;
        art.draggable=false;
        art.onload=()=>{ if (node.isConnected) place(node,item); };
        art.src=item.data;
      }
      node.append(art);
      surface.append(node);
      place(node,item);
      if (Drawing.needsEffects(item)) { art.style.visibility='hidden';redraw(node,item); }
    }
    outline();
  }
  function outline() {
    if (!surface) return;
    surface.querySelectorAll('[data-handle],.native-outline').forEach(n=>n.remove());
    const entry=active&&nativeItem();
    if (entry && !hiddenParts(printKey).some(id=>id===entry.id||id===entry.group)) {
      const b=surface.getBoundingClientRect(), r=entry.node.getBoundingClientRect();
      if (b.width&&b.height&&r.width&&r.height) {
        const marker=document.createElement('div');
        marker.className='native-outline';
        Object.assign(marker.style,{left:100*(r.left-b.left)/b.width+'%',top:100*(r.top-b.top)/b.height+'%',
          width:100*r.width/b.width+'%',height:100*r.height/b.height+'%'});
        surface.append(marker);
      }
    }
    for (const node of surface.children) {
      const chosen = active && node.dataset.customId === selection && !current()?.locked;
      node.toggleAttribute('data-selected',chosen);
      node.toggleAttribute('data-member',active&&multi.has(node.dataset.customId));
      if (!chosen) continue;
      for (const [handle,icon] of [['resize','↘'],['rotate','↻']]) {
        const span=document.createElement('span');
        span.dataset.handle=handle;
        span.textContent=icon;
        span.setAttribute('aria-hidden','true');
        node.append(span);
      }
    }
    units();
  }
  function reset() {
    selection=null;multi.clear();selectedPages.clear();picking=false;tuning=null;
    undoStack.length=redoStack.length=0;
    pending=null;
  }
  let printKey, parts=[];
  function hiddenParts(key) {
    const hidden=project.hiddenPosterParts?.[key];
    return Array.isArray(hidden) ? hidden.filter(id=>typeof id==='string') : [];
  }
  // Some special issues regenerate their SVG when the period is edited in place.
  // Rebind the saved visibility and stacking as soon as that replacement happens.
  const titleObserver=new MutationObserver(()=>{paintSurface();panel();});
  function mount(data,n,count,key) {
    if (Drawing.active) Drawing.close();
    tuning=null;
    if (project && project.playlist.id !== data.playlist.id) reset();
    if (printKey!==key) {
      if (selection && current()) selectedPages.set(printKey,selection);
      selection=selectedPages.get(key);
      multi.clear();
    }
    project=data; page=n; pages=count; printKey=key;
    titleObserver.disconnect();
    for (const svg of mountPoint.querySelectorAll('.issue-front svg[role=button]')) {
      titleObserver.observe(svg.parentNode,{childList:true});
    }
    if (!selection?.startsWith('@') && (!current() || !applies(current(),page))) {selection=null;multi.clear();}
    surface=document.createElement('div');
    surface.className='creative-canvas';
    mountPoint.append(surface);
    paintSurface();
    if (current()?.group) selectGroup();
    if (active) { mountPoint.querySelector('.poster').inert=true; panel(); }
  }
  function snapshot(n) {
    return layers().filter(item=>applies(item,n)).map(item=>({...item}));
  }

  // Rasterize each transformed element once, restricted to its visible bounds.
  // The same pixels go into the composite and the individual PSD channels.
  async function composite(ctx,items,psd) {
    const {width:w,height:h}=ctx.canvas;
    for (const item of items) {
      if (item.hidden && !psd) continue;
      let source;
      try { source=await artwork(item,w*item.width/100); }
      catch { throw new Error('图层「'+nameOf(item)+'」无法读取，请在创作中检查图片或蒙版'); }
      const g=geometry(item,source,w,h);
      const {x,y,angle}=g,pad=(source.pad||0)*2;
      const width=g.width*source.width/(source.width-pad),height=g.height*source.height/(source.height-pad);
      const c=Math.abs(Math.cos(angle)), s=Math.abs(Math.sin(angle));
      const dx=(width*c+height*s)/2+1,dy=(height*c+width*s)/2+1;
      const left=Math.max(0,Math.floor(x-dx)), top=Math.max(0,Math.floor(y-dy));
      const tile=document.createElement('canvas');
      tile.width=Math.min(w,Math.ceil(x+dx))-left;
      tile.height=Math.min(h,Math.ceil(y+dy))-top;
      const brush=tile.getContext('2d');
      if (!brush) throw new Error('无法绘制图层，请降低导出分辨率');
      brush.translate(x-left,y-top);
      brush.rotate(angle);
      brush.scale(item.flipX?-1:1,item.flipY?-1:1);
      brush.drawImage(source,-width/2,-height/2,width,height);
      if (source.tagName==='CANVAS') source.width=source.height=0;
      if (psd) psd.add(tile,nameOf(item),left,top,item.opacity,item.hidden,0,item.blend);
      if (!item.hidden) {
        ctx.save();
        ctx.globalAlpha=item.opacity/100;
        if (item.blend && item.blend!=='normal') ctx.globalCompositeOperation=item.blend;
        ctx.drawImage(tile,left,top);
        ctx.restore();
      }
      tile.width=tile.height=0;
    }
  }

  // Images are immutable data URLs, shared across history entries.
  const checkpoint = () => ({items:layers().map(item=>({...item})),selection,hidden:project.hiddenPosterParts,orders:project.printOrders});
  function syncHistory() {
    if (!active) return;
    for (const [id,stack,label] of [['history-undo',undoStack,'撤销创作'],['history-redo',redoStack,'重做创作']]) {
      $(id).disabled=!stack.length;
      $(id).title=label;
    }
  }
  function persist() {
    syncHistory();
    save().catch(error=>showStatus(error.message,true));
  }
  function commit(before) {
    undoStack.push(before);
    if (undoStack.length>40) undoStack.shift();
    redoStack.length=0;
    persist();
  }
  function change(fn) {
    finishInput();
    const before=checkpoint();
    fn();
    if (!checkLimit(layers())) {
      project.customElements=before.items;selection=before.selection;
      panel();return;
    }
    commit(before);
    paintSurface();
    panel();
  }
  function step(from,to) {
    finishInput();
    if (!from.length) return;
    to.push(checkpoint());
    const previous=from.pop();
    project.customElements=previous.items;
    project.hiddenPosterParts=previous.hidden;
    project.printOrders=previous.orders;multi.clear();
    selection=previous.selection;
    if (!nativeItem() && (!current()||!applies(current(),page))) selection=null;
    selectGroup();
    persist();paintSurface();panel();
  }
  let pending=null;
  function finishInput() {
    if (pending) { commit(pending);pending=null; }
  }

  const icons = {
    show:'<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    hide:'<path d="M3 3l18 18M2 12Q6 5 12 5t10 7M3 13q6 9 15 4"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    open:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0"/>'
  };
  function scopeName(item) {
    if (item.scope==='page') return '第 '+item.page+' 页';
    if (item.scope==='custom') return '自选 '+item.pages.length+' 页';
    return {all:'所有页面',front:'仅封面',inner:'所有内页'}[item.scope];
  }
  function printList() {
    const hidden=hiddenParts(printKey);
    $('print-page').textContent='第 '+page+' 页'+(hidden.length?' · 已隐藏 '+hidden.length:'');
    const children=[];
    for (const {id,label,nodes} of parts) {
      if (!hidden.includes(id) && !nodes.some(node=>node.getClientRects().length)) continue;
      const btn=document.createElement('button');
      const off=hidden.includes(id);
      btn.type='button';
      btn.dataset.group=id;
      btn.setAttribute('aria-pressed',!off);
      btn.innerHTML=label+'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[off?'hide':'show']+'</svg>';
      btn.onclick=()=>togglePart(id);
      children.push(btn);
    }
    $('print-groups').replaceChildren(...children);
  }
  function layerList() {
    const container=$('custom-elements');
    container.replaceChildren();
    $('layer-count').textContent=pageLayers().length+' / '+limit+' · 本页';
    const query=$('layer-search').value.trim().toLowerCase();
    const list=stack().all.reverse().filter(i=>i.kind==='native'?
      i.node.getClientRects().length && (i.label+nativeName(i)).toLowerCase().includes(query):nameOf(i).toLowerCase().includes(query));
    for (let n=0;n<list.length;n++) {
      const item=list[n];
      if (item.kind==='native') {
        const run=[item];
        while (list[n+1]?.group===item.group && list[n+1]?.kind==='native') run.push(list[++n]);
        nativeRows(container,run);
        continue;
      }
      const row=document.createElement('div');
      row.className='layer-row';
      row.toggleAttribute('data-multi',multi.has(item.id));
      row.toggleAttribute('data-current',item.id===selection);
      const label=document.createElement('button');
      const preview=item.kind==='image' ? new Image() : document.createElement('span');
      if (item.kind==='image') {
        preview.src=item.data;preview.alt='';preview.draggable=false;
        if (item.mask) preview.style.mask='url("'+item.mask+'") center / 100% 100% no-repeat';
      }
      else {preview.className='type-icon';preview.textContent='T';}
      const name=document.createElement('span'),meta=document.createElement('small');
      name.textContent=nameOf(item);
      meta.textContent=(item.group?'组合 · ':'')+scopeName(item)+(applies(item,page)?'':' · 本页外');
      name.append(meta);
      label.append(preview,name);
      label.onclick=e=>{
        if (!picking&&!e.shiftKey) return select(item.id);
        finishInput();
        if (current()&&!multi.size) multi.add(selection);
        if (multi.has(item.id)) multi.delete(item.id);else multi.add(item.id);
        selection=[...multi].at(-1);
        outline();panel();
      };
      row.append(label);
      for (const [key,off,on,icon,other] of [['hidden','隐藏','显示','show','hide'],['locked','锁定','解锁','open','lock']]) {
        const btn=document.createElement('button');
        btn.title=item[key]?on:off;
        btn.setAttribute('aria-label',btn.title+' '+nameOf(item));
        btn.setAttribute('aria-pressed',item[key]);
        btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[item[key]?other:icon]+'</svg>';
        btn.onclick=()=>change(()=>{item[key]=!item[key];});
        row.append(btn);
      }
      rowEvents(row,item.id);
      container.append(row);
    }
  }
  function drawer(id) {
    body.dataset.drawer=id;
    $('show-properties').setAttribute('aria-pressed',id==='props');
    $('show-layers').setAttribute('aria-pressed',id==='layers');
  }
  function select(id) {
    finishInput();
    selection=id;
    selectGroup();
    outline();
    drawer(id?'props':'');
    $('creation-properties').scrollTop=0;
    panel();
  }
  function panel() {
    if (!active) return;
    fontMenu();
    syncHistory();
    printList();
    layerList();
    const item=current(),chosen=members();
    $('multi-toggle').setAttribute('aria-pressed',picking);
    $('multi-toggle').textContent=picking?'完成多选 · '+chosen.length:'多选';
    $('group-link').hidden=chosen.length<2||(chosen[0].group&&chosen.every(i=>i.group===chosen[0].group));
    $('group-unlink').hidden=!chosen.some(i=>i.group)&&!item?.group;
    $('align-tools').hidden=chosen.length<2;
    $('spread-x').disabled=$('spread-y').disabled=chosen.length<3;
    $('layer-settings').hidden=!item;
    orderPanel();
    if (!item) return;
    $('layer-title').textContent=nameOf(item)+(item.locked?' · 已锁定':'');
    $('layer-title').title=item.text||item.name;

    $('tone-panel').hidden=item.kind!=='image';
    $('layer-picker').hidden=!window.EyeDropper;
    for (const [key,value] of Object.entries(effects)) control(key).value=item[key]??value;
    $('layer-delete').disabled=$('layer-fields').disabled=item.locked;
    $('text-properties').hidden=item.kind!=='text';
    if (item.kind==='text') {
      $('custom-text').value=item.text;
      $('layer-color').value=item.color;
      $('layer-font').value=item.font;
      $('layer-bold').setAttribute('aria-pressed',item.bold);
      $('layer-italic').setAttribute('aria-pressed',!!item.italic);
    }
    const scope=$('custom-scope');
    scope.querySelector('[value=inner]').disabled=pages<2;
    const otherPage=item.scope==='page' && item.page!==page;
    if (scope.options[0].value==='other') scope.remove(0);
    if (otherPage) {
      const option=new Option('仅第 '+item.page+' 页','other');
      option.disabled=true;
      scope.prepend(option);
    }
    scope.value=otherPage?'other':item.scope;
    const options=$('scope-pages');
    options.hidden=item.scope!=='custom';
    const scroll=options.scrollTop;
    options.replaceChildren();
    if (!options.hidden) {
      for (let n=1;n<=pages;n++) {
        const button=document.createElement('button');
        button.type='button';
        button.textContent=String(n);
        button.setAttribute('aria-pressed',item.pages.includes(n));
        button.onclick=()=>change(()=>{
          if (item.pages.length===1&&item.pages[0]===n) return showStatus('请至少保留一个页面',true);
          item.pages=item.pages.includes(n)?item.pages.filter(p=>p!==n):[...item.pages,n];
        });
        options.append(button);
      }
      options.scrollTop=scroll;
    }
    $('layer-note').hidden=applies(item,page)&&!item.hidden&&!item.locked;
    $('layer-note').textContent=item.locked?'在图层列表中解锁后可编辑。':item.hidden?'图层已隐藏。':'当前页不在应用范围内。';
    for(const [id,key] of [['flip-x','flipX'],['flip-y','flipY']]) $(id).setAttribute('aria-pressed',item[key]);
    sliders(item);
  }
  const defaults={width:25,rotation:0,opacity:100,stroke:0,shadow:0,brightness:0,contrast:0,saturation:0,warmth:0};
  function readout(key,value) {
    const output=$(key+'-output');
    const unit=key==='rotation'?'°':key==='warmth'?'':'%';
    const sign=value>0&&control(key).min==='-100'?'+':'';
    output.textContent=sign+Number(value.toFixed(2))+unit;
    output.classList.toggle('changed',value!==defaults[key]);
    control(key).setAttribute('aria-valuetext',output.textContent);
  }
  function sliders(item) {
    for(const [key,base] of Object.entries(defaults)) {
      const value=item[key]??base;
      control(key).value=value;
      readout(key,value);
    }
  }
  function resetControls() {
    for(const [key,base] of Object.entries(defaults)) {
      const input=control(key);
      const reset=()=>{
        if (!current()||current().locked)return;
        input.value=base;
        input.oninput();input.onchange();
      };
      input.title='双击恢复默认值';
      input.ondblclick=reset;
      $(key+'-output').onclick=reset;
    }
  }

  function add(items) {
    if (!items.length) return;
    if (!checkLimit([...layers(),...items])) return;
    change(()=>{
      project.customElements=[...layers(),...items];
      selection=items.at(-1).id;
    });
    select(selection);
  }
  const fresh = kind => ({id:uuid(),kind,width:25,x:50,y:50,rotation:0,opacity:100,
    scope:'page',page,pages:[page],hidden:false,locked:false,flipX:false,flipY:false});
  async function insertImages(files) {
    const owner=project, items=[];
    if (files.length+pageLayers().length>limit) return showStatus('每页最多支持 30 个创作图层',true);
    try {
      const n=page;
      for (const file of files) {
        if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error('请选择 PNG、JPG 或 WebP 图片');
        const data=await ChartAssets.normalize(file,true,2400);
        const shift=items.length%6*3;
        items.push({...fresh('image'),x:50+shift,y:50+shift,page:n,pages:[n],name:file.name || '粘贴的图片',data});
      }
      if (owner===project && active) add(items);
    } catch {showStatus('无法插入图片，请选择 20 MB 以内的 PNG、JPG 或 WebP 图片',true);}
  }

  const members=()=>pageLayers().filter(i=>multi.has(i.id)&&!i.locked);
  const chosenItems=()=>multi.has(selection)&&multi.size>1?pageLayers().filter(i=>multi.has(i.id)):[current()].filter(Boolean);
  function selectGroup() {
    multi.clear();
    const group=current()?.group;
    if (group) for(const item of pageLayers()) if(item.group===group) multi.add(item.id);
  }
  function duplicate(items,local=true) {
    const groups=new Map();
    add(items.map(item=>{
      const clone={...item,id:uuid(),hidden:false,locked:false};
      if (item.group) {
        if (!groups.has(item.group)) groups.set(item.group,uuid());
        clone.group=groups.get(item.group);
      }
      if (local) Object.assign(clone,{page,scope:'page',pages:[page]});
      if (!local||applies(item,page)) {
        clone.x+=item.x>94?-4:4;clone.y+=item.y>94?-4:4;
      }
      return clone;
    }));
  }
  function clipboardTools() {
    let copied=[],token;
    const editing=e=>e.target.closest?.('input:not([type=range]):not([type=color]),textarea,[contenteditable=true]')||String(window.getSelection()).length;
    const enabled=()=>active&&!Drawing.active&&!body.classList.contains('browsing')&&!document.querySelector('dialog[open]');
    window.addEventListener('copy',e=>{
      if (!enabled()||editing(e)||!current()) return;
      copied=chosenItems().map(i=>({...i}));
      token=uuid();
      e.preventDefault();
      e.clipboardData.setData('text/plain',copied.map(nameOf).join('\n'));
      e.clipboardData.setData('application/x-annual-layers',token);
      showStatus('已复制 '+copied.length+' 个图层');
    });
    function pasteText(text) {
      if (!text.trim()) return;
      add([{...fresh('text'),text:text.slice(0,120),color:'#151518',bold:true,font:preferredFont}]);
    }
    window.addEventListener('paste',e=>{
      if (!enabled()) return;
      const files=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));
      if (files.length) {e.preventDefault();insertImages(files);return;}
      if (editing(e)) return;
      e.preventDefault();
      const text=e.clipboardData.getData('text/plain');
      const reference=e.clipboardData.getData('application/x-annual-layers');
      if (token && reference===token) duplicate(copied);
      else pasteText(text);
    });
    $('paste-art').onclick=async()=>{
      try {
        for (const entry of await navigator.clipboard.read()) {
          if(!enabled())return;
          const type=entry.types.find(t=>/^image\/(jpeg|png|webp)$/.test(t));
          if (type) return insertImages([await entry.getType(type)]);
          if (entry.types.includes('text/plain')) {
            const text=await (await entry.getType('text/plain')).text();
            if (copied.length && text===copied.map(nameOf).join('\n')) return duplicate(copied);
            return pasteText(text);
          }
        }
      } catch {
        if (copied.length&&enabled()) return duplicate(copied);
      }
      showStatus('请复制图片或文字后用 Ctrl / ⌘ + V 粘贴',true);
    };
  }
  function setupTools() {
    clipboardTools();
    $('mobile-paste').onclick=$('paste-art').onclick;
    $('multi-toggle').onclick=()=>{
      picking=!picking;
      if(picking&&current())multi.add(selection);
      panel();outline();
    };
    $('group-link').onclick=()=>change(()=>{
      const id=uuid();
      for (const item of members()) item.group=id;
      picking=false;
    });
    $('group-unlink').onclick=()=>change(()=>{
      const groups=new Set(chosenItems().map(i=>i.group).filter(Boolean));
      for (const i of layers()) if(groups.has(i.group)) delete i.group;
      multi.clear();picking=false;
    });
    for(const axis of ['x','y']) {
      $('align-'+axis).onclick=()=>change(()=>{
        const list=members(),center=list.reduce((sum,i)=>sum+i[axis],0)/list.length;
        list.forEach(i=>i[axis]=center);
      });
      $('spread-'+axis).onclick=()=>change(()=>{
        const list=members().sort((a,b)=>a[axis]-b[axis]);
        const first=list[0][axis],step=(list.at(-1)[axis]-first)/(list.length-1);
        list.forEach((i,n)=>i[axis]=first+step*n);
      });
    }
    function beginDrawing(start,newLayer=false) {
      if(Drawing.active)return Drawing.selectTool(start);
      finishInput();
      const selected=current();
      const item=!newLayer&&selected?.kind==='image'&&applies(selected,page)&&!selected.hidden&&!selected.locked?selected:null;
      if (!item&&!['brush','shape','fill'].includes(start)) {
        drawer('layers');
        return showStatus('请先选择一个可编辑的图片或绘图层',true);
      }
      if (!item&&!checkLimit([...layers(),fresh('image')])) return;
      const node=item?nodeFor(item):null;
      const w=surface.clientWidth,h=surface.clientHeight;
      const box=node?geometry(item,node.firstElementChild,w,h):{x:w/2,y:h/2,width:w,height:h};
      const sources=pageLayers().filter(i=>i!==item&&!i.hidden).map(i=>({name:nameOf(i),render:()=>artwork(i)}));
      drawer('props');
      Drawing.open({surface,item,node,start,box},result=>{
        if (!result.mask)delete result.mask;
        if (!item) return add([{...fresh('image'),name:'绘图',...result}]);
        change(()=>{
          delete item.mask;
          Object.assign(item,result);
        });
      },sources);
    }
    $('new-drawing').onclick=()=>beginDrawing('brush',true);
    $('move-tool').setAttribute('aria-pressed','true');
    for (const button of document.querySelectorAll('.creative-add [data-tool]')) {
      const tool=button.dataset.tool;
      button.onclick=()=>tool==='move'?Drawing.apply():beginDrawing(tool);
    }
    resetControls();
    $('layer-picker').onclick=async()=>{
      const item=current();
      try {
        const result=await new EyeDropper().open();
        if (item===current()) change(()=>{item.color=result.sRGBHex;});
      } catch(e) {if (e.name!=='AbortError') showStatus('无法使用屏幕取色',true);}
    };
    for (const key of Object.keys(effects)) {
      const input=control(key);
      input.oninput=()=>{
        const item=current();
        if(!item||item.locked)return;
        pending ||=checkpoint();
        item[key]=input.type==='range'?input.valueAsNumber:input.value;
        const node=nodeFor(item);
        if (key==='blend'&&node) place(node,item);
        else redraw(node,item,true);
        if(input.type==='range')readout(key,item[key]);
      };
      input.onchange=input.onblur=()=>{
        if (!pending)return;
        const item=current();
        finishInput();
        if (item&&key!=='blend') redraw(nodeFor(item),item);
      };
    }
    $('reset-tone').onclick=()=>change(()=>{
      for(const key of ['brightness','contrast','saturation','warmth'])delete current()[key];
    });
  }

  const pointers = new Map();
  let gesture;
  function snap(value,axis,size,off) {
    const {guides,extents}=gesture;
    let best=3,delta=0,guide;
    if (!off) for (const target of guides[axis]) {
      for (const edge of [0,extents[axis]/2,-extents[axis]/2]) {
        const d=target-value*size/100-edge;
        if (Math.abs(d)<best) {best=Math.abs(d);guide=target;delta=d;}
      }
    }
    surface.classList.toggle('snap-'+axis,guide!=null);
    if (guide!=null) surface.style.setProperty('--guide-'+axis,guide*100/size+'%');
    return clamp(value+delta*100/size,0,100);
  }
  function moveMembers(item) {
    const {box,start,others}=gesture;
    const angle=(item.rotation-start.rotation)*Math.PI/180;
    const c=Math.cos(angle)*item.width/start.width,s=Math.sin(angle)*item.width/start.width;
    for (const {layer,origin,node} of others) {
      const x=(origin.x-start.x)*box.width,y=(origin.y-start.y)*box.height;
      layer.x=clamp(item.x+(x*c-y*s)/box.width,0,100);
      layer.y=clamp(item.y+(x*s+y*c)/box.height,0,100);
      layer.width=clamp(origin.width*item.width/start.width,2,100);
      layer.rotation=(origin.rotation+item.rotation-start.rotation+540)%360-180;
      if (node) place(node,layer);
    }
  }
  function beginGesture() {
    const item=current();
    const [a,b]=pointers.values();
    const box=surface.getBoundingClientRect();
    const cx=box.left+item.x*box.width/100,cy=box.top+item.y*box.height/100;
    const dx=b?b.x-a.x:a.x-cx,dy=b?b.y-a.y:a.y-cy;
    gesture.others=members().filter(i=>i!==item).map(layer=>({layer,origin:{...layer},node:nodeFor(layer)}));
    const extent=gesture.node.getBoundingClientRect();
    gesture.extents={x:extent.width,y:extent.height};
    const guides={x:new Set([0,box.width/2,box.width]),y:new Set([0,box.height/2,box.height])};
    const hidden=hiddenParts(printKey);
    const targets=parts.filter(g=>!hidden.includes(g.id)).flatMap(g=>g.items.filter(i=>!hidden.includes(i.id)).map(i=>i.node));
    for (const node of [...targets,...surface.querySelectorAll('[data-custom-id]')]) {
      if (node===gesture.node || multi.has(node.dataset.customId)) continue;
      const rect=node.getBoundingClientRect();
      if (!rect.width||!rect.height) continue;
      for(const t of [0,.5,1]) {
        guides.x.add(rect.left-box.left+t*rect.width);
        guides.y.add(rect.top-box.top+t*rect.height);
      }
    }
    Object.assign(gesture,{guides,box,start:{...item},a,b,dist:Math.max(1,Math.hypot(dx,dy)),angle:Math.atan2(dy,dx)});
  }
  mountPoint.addEventListener('pointerdown',e=>{
    if (Drawing.active || !active || e.button!==0 || pointers.size>=2 || mountPoint.parentElement.classList.contains('pan-ready')) return;
    if (!gesture) {
      const node=e.target.closest('[data-custom-id]');
      if (!node) {
        select(null);
        return;
      }
      const handle=e.target.dataset.handle;
      selection=node.dataset.customId;
      if(!multi.has(selection)) selectGroup();
      if (!current() || current().locked) return;
      finishInput();
      outline();panel();
      gesture={node,handle,before:checkpoint(),moved:false};
    }
    e.stopPropagation();e.preventDefault();
    mountPoint.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    beginGesture();
  });
  mountPoint.addEventListener('pointermove',e=>{
    if (!pointers.has(e.pointerId) || !current()) return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const [a,b]=pointers.values(),item=current();
    const {start,box,handle}=gesture;
    const mx=a.x-gesture.a.x,my=a.y-gesture.a.y;
    if (!gesture.moved && !b && Math.hypot(mx,my)<2) return;
    gesture.moved=true;
    if (!handle || b) {
      const x=start.x+100*(b?(mx+b.x-gesture.b.x)/2:mx)/box.width;
      const y=start.y+100*(b?(my+b.y-gesture.b.y)/2:my)/box.height;
      item.x=snap(x,'x',box.width,b||e.altKey);
      item.y=snap(y,'y',box.height,b||e.altKey);
    }
    if (handle || b) {
      const dx=b?b.x-a.x:a.x-box.left-box.width*start.x/100;
      const dy=b?b.y-a.y:a.y-box.top-box.height*start.y/100;
      if (b || handle==='resize') item.width=clamp(Math.round(start.width*2*Math.hypot(dx,dy)/gesture.dist)/2,2,100);
      if (b || handle==='rotate') item.rotation=(Math.round(start.rotation+(Math.atan2(dy,dx)-gesture.angle)*180/Math.PI)+540)%360-180;
      sliders(item);
    }
    place(gesture.node,item);
    moveMembers(item);
  });
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size && current()) {gesture.handle=null;beginGesture();return;}
    surface.classList.remove('snap-x','snap-y');
    if (gesture.moved) commit(gesture.before);
    else select(selection);
    gesture=null;
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) mountPoint.addEventListener(event,release);
  new ResizeObserver(()=>{
    if (!surface?.isConnected || !surface.clientWidth) return;
    for (const node of surface.children) {
      const item=layers().find(i=>i.id===node.dataset.customId);
      if (item) place(node,item);
    }
    units();
  }).observe(mountPoint);
  new MutationObserver(units).observe(mountPoint,{attributes:true,attributeFilter:['style']});

  function activate(value) {
    if (value && !project) return;
    if(Drawing.active) Drawing.apply();
    finishInput();
    if (value && body.classList.contains('sorting-mode')) $('list-browse').click();
    if (value && $('collapse-preview').getAttribute('aria-expanded')==='false') $('collapse-preview').click();
    active=value;
    body.classList.toggle('creating',value);
    for (const [id,chosen] of [['mode-edit',!value],['mode-create',value]]) {
      const button=$(id);button.disabled=chosen;
      if (chosen) button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    }
    const poster=mountPoint.querySelector('.poster');
    if (poster) poster.inert=value;
    drawer('');
    if (value) paintSurface();
    if (!value) { tuning=null;selection=null;picking=false;multi.clear();window.chartHistory.sync(); }
    window.scrollTo(0,0);
    outline();panel();
  }
  function connect(store) {
    save=store;
    setupTools();
    $('layer-search').oninput=layerList;
    $('native-done').onclick=()=>select(null);
    $('native-visible').onclick=()=>togglePart(selection);
    $('under-target').onchange=e=>{ if (e.target.value) reorder(selection,e.target.value); };
    $('reset-order').onclick=()=>change(()=>{ project.printOrders={...project.printOrders,[printKey]:[]}; });
    $('mode-edit').onclick=()=>activate(false);
    $('mode-create').onclick=()=>activate(true);
    $('room-create').onclick=()=>{ $('room-back').click();activate(true); };
    $('room-back').addEventListener('click',()=>activate(false));
    $('create-export').onclick=()=>{
      activate(false);$('tab-export').click();
      document.querySelector('.panel').scrollTop=0;
    };
    $('add-image').onclick=()=>{
      if(Drawing.active)Drawing.apply();
      $('custom-image').click();
    };
    $('custom-image').onchange=e=>{
      const files=[...e.target.files];e.target.value='';
      insertImages(files);
    };
    const canvas=mountPoint.parentElement;
    canvas.addEventListener('dragover',e=>{ if (active) e.preventDefault(); });
    canvas.addEventListener('drop',e=>{
      if (!active||Drawing.active) return;
      e.preventDefault();insertImages([...e.dataTransfer.files]);
    });
    $('custom-text-add').onclick=()=>{
      if(Drawing.active)Drawing.apply();
      add([{...fresh('text'),text:'添加文字',color:'#151518',bold:true,font:preferredFont}]);
      if (current()?.kind==='text') { $('custom-text').focus({preventScroll:true});$('custom-text').select(); }
    };
    $('show-layers').onclick=()=>drawer(body.dataset.drawer==='layers'?'':'layers');
    $('show-properties').onclick=()=>drawer(body.dataset.drawer==='props'?'':'props');
    $('deselect-layer').onclick=()=>select(null);
    $('custom-scope').onchange=e=>change(()=>{
      const item=current();
      item.scope=e.target.value;
      if (item.scope==='page') { item.page=page;item.pages=[page]; }
      if (item.scope==='custom' && !item.pages.length) item.pages=[page];
    });
    $('layer-copy').onclick=()=>{
      duplicate(chosenItems(),false);
    };
    $('layer-delete').onclick=()=>change(()=>{
      project.customElements=layers().filter(item=>item.id!==selection);
      selection=null;multi.clear();drawer('');
    });
    for (const [id,delta] of [['layer-up',1],['layer-down',-1]]) {
      $(id).onclick=()=>{
        const list=stack().all.filter(i=>i.kind!=='native'||i.node.getClientRects().length);
        const index=list.findIndex(i=>i.id===selection);
        let n=index+delta;
        while (list[n]&&multi.has(list[n].id)) n+=delta;
        const target=list[n];
        if (target) reorder(selection,target.id,delta>0);
      };
    }
    for (const [id,key] of [['flip-x','flipX'],['flip-y','flipY'],['layer-bold','bold'],['layer-italic','italic']]) {
      $(id).onclick=()=>change(()=>{ current()[key]=!current()[key]; });
    }
    $('center-layer').onclick=()=>change(()=>{current().x=current().y=50;});
    for (const [id,key] of [['custom-text','text'],['layer-font','font'],['layer-color','color'],
        ['layer-width','width'],['layer-rotation','rotation'],['layer-opacity','opacity']]) {
      const input=$(id);
      input.oninput=()=>{
        const item=current();
        if (!item || item.locked) return;
        pending ||= checkpoint();
        item[key]=input.type==='range'?input.valueAsNumber:input.value;
        const node=nodeFor(item);
        if (node) {
          if (input.type!=='range') redraw(node,item);
          place(node,item);
        }
        if (key==='text') { $('layer-title').textContent=nameOf(item);$('layer-title').title=item.text;layerList(); }
        sliders(item);
      };
      input.onchange=finishInput;
      input.onblur=finishInput;
    }
    window.addEventListener('keydown',e=>{
      if (!active || body.classList.contains('browsing') || e.target.closest('input,textarea,select,dialog')) return;
      if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.repeat) {
        const button=[...document.querySelectorAll('.creative-add [data-key]')].find(b=>b.dataset.key===e.key.toLowerCase());
        if(button){e.preventDefault();button.click();return;}
      }
      if(Drawing.active)return;
      const item=current();
      if (e.key==='Escape') {picking=false;select(null);return;}
      if (!item) return;
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='d') {e.preventDefault();$('layer-copy').click();}
      if (item.locked) return;
      if (e.key==='Delete'||e.key==='Backspace') {e.preventDefault();$('layer-delete').click();}
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const delta=e.shiftKey?1:.1;
        change(()=>{
          if (e.key==='ArrowLeft'||e.key==='ArrowRight') item.x=clamp(item.x+(e.key==='ArrowLeft'?-delta:delta),0,100);
          else item.y=clamp(item.y+(e.key==='ArrowUp'?-delta:delta),0,100);
        });
      }
    });
  }
  return {normalize,connect,mount,reset,syncHistory,snapshot,hiddenParts,orderFor,composite,get active(){return active;},
    undo:()=>Drawing.active?$('paint-undo').click():step(undoStack,redoStack),redo:()=>Drawing.active?$('paint-redo').click():step(redoStack,undoStack)};
})();
