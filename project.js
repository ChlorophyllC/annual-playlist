const ChartProject = (() => {
  const button = document.getElementById('project-export'), input = document.getElementById('project-import'), importLabel = document.querySelector('.project-import-label');
  let downloadUrl;
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const mimeExt = {'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
    return (crc ^ -1) >>> 0;
  }
  function u16(view, offset, value) { view.setUint16(offset, value, true); }
  function u32(view, offset, value) { view.setUint32(offset, value, true); }
  function zipStore(files) {
    const locals = [], central = []; let offset = 0;
    for (const [name, data] of files) {
      const nameBytes = encoder.encode(name), bytes = typeof data === 'string' ? encoder.encode(data) : data, checksum = crc32(bytes);
      const local = new Uint8Array(30 + nameBytes.length + bytes.length), lv = new DataView(local.buffer);
      u32(lv,0,0x04034b50);u16(lv,4,20);u16(lv,6,0x0800);u16(lv,8,0);u32(lv,14,checksum);u32(lv,18,bytes.length);u32(lv,22,bytes.length);u16(lv,26,nameBytes.length);local.set(nameBytes,30);local.set(bytes,30+nameBytes.length);locals.push(local);
      const dir = new Uint8Array(46 + nameBytes.length), dv = new DataView(dir.buffer);
      u32(dv,0,0x02014b50);u16(dv,4,20);u16(dv,6,20);u16(dv,8,0x0800);u16(dv,10,0);u32(dv,16,checksum);u32(dv,20,bytes.length);u32(dv,24,bytes.length);u16(dv,28,nameBytes.length);u32(dv,42,offset);dir.set(nameBytes,46);central.push(dir);offset += local.length;
    }
    const centralSize = central.reduce((total, part) => total + part.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    u32(ev,0,0x06054b50);u16(ev,8,files.length);u16(ev,10,files.length);u32(ev,12,centralSize);u32(ev,16,offset);
    return new Blob([...locals,...central,end],{type:'application/zip'});
  }
  async function unzipStore(file) {
    if (file.size > 100 * 1024 * 1024) throw new Error('工程 ZIP 不能超过 100MB');
    const bytes = new Uint8Array(await file.arrayBuffer()), view = new DataView(bytes.buffer), files = new Map(); let offset = 0, total = 0;
    while (offset + 4 <= bytes.length && view.getUint32(offset,true) === 0x04034b50) {
      if (offset + 30 > bytes.length) throw new Error('ZIP 文件结构不完整');
      const flags=view.getUint16(offset+6,true), method=view.getUint16(offset+8,true), size=view.getUint32(offset+18,true), nameLength=view.getUint16(offset+26,true), extraLength=view.getUint16(offset+28,true);
      if (flags & 8 || method !== 0) throw new Error('工程 ZIP 压缩格式无效');
      const name=decoder.decode(bytes.subarray(offset+30,offset+30+nameLength));
      if (!name || name.startsWith('/') || name.includes('..') || name.includes('\\')) throw new Error('ZIP 内包含非法文件名');
      const start=offset+30+nameLength+extraLength, end=start+size;
      if (end > bytes.length) throw new Error('ZIP 文件内容不完整');
      total += size; if (total > 120*1024*1024 || files.size > 5000) throw new Error('工程资源总量超出限制');
      const content=bytes.slice(start,end);if(crc32(content)!==view.getUint32(offset+14,true))throw new Error(`文件校验失败：${name}`);
      files.set(name,content);offset=end;
    }
    if (!files.size) throw new Error('ZIP 中没有可读取的工程文件');
    return files;
  }
  function dataBytes(dataUrl) {
    const match=dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/i);if(!match)throw new Error('只支持 PNG、JPG 或 WebP 上传图片');
    const binary=atob(match[2]),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return {bytes,extension:mimeExt[match[1].toLowerCase()],mime:match[1].toLowerCase()};
  }
  function validate(payload) {
    if(payload.format!=='annual-playlist-project'||payload.version!==2||!payload.playlist?.playlist||!Array.isArray(payload.playlist.items)||payload.playlist.items.length>5000) throw new Error('不是当前版本的工程文件');
    const clean=structuredClone(payload);
    for(const [index,item] of clean.playlist.items.entries()) { if(!item||typeof item!=='object'||!['string','number'].includes(typeof item.id))throw new Error('作品记录不完整');item.position??=index;if(item.album?.cover&&!/^(https?:\/\/|data:image\/(png|jpeg|webp);base64,|assets\/)/i.test(item.album.cover))throw new Error('不支持的封面格式'); }
    const d=clean.design||{};if(![...PLAYLIST_THEMES.map(theme=>theme.id),...PLAYLIST_SEASONS].includes(d.theme)||!['songs','albums'].includes(d.chartType)||!['portrait','square','wide'].includes(d.ratio))throw new Error('工程主题或比例无效');
    if(d.theme !== 'seasonal' && ['spring','summer','autumn','winter'].includes(d.theme)){d.season=d.theme;d.theme='seasonal';}
    d.themeOptions=d.themeOptions&&typeof d.themeOptions==='object'?d.themeOptions:{};
    clean.playlist.customElements = Creation.normalize(clean.playlist.customElements ?? d.customElements);
    delete d.customElements;
    d.coverMode=['square','fill'].includes(d.coverMode)?d.coverMode:'square';d.art=d.art==='text'?'text':'covers';normalizePosterLayout(d);d.editorialBg=/^#[0-9a-f]{6}$/i.test(d.editorialBg)?d.editorialBg:'#ddf23b';d.editorialAccent=/^#[0-9a-f]{6}$/i.test(d.editorialAccent)?d.editorialAccent:'#da2578';d.textEdits=d.textEdits&&typeof d.textEdits==='object'?d.textEdits:{};d.orders=d.orders&&typeof d.orders==='object'?d.orders:{};for(const order of Object.values(d.orders))if(!Array.isArray(order))throw new Error('排序记录无效');
    if (d.issueLogo && !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(d.issueLogo)) throw new Error('刊标图片格式无效');
    for (const id of wallpaperThemes) {
      const image = clean.playlist[id+'Background'];
      if (image && (typeof image !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(image))) throw new Error('背景图片格式无效');
    }
    if (!/^#[0-9a-f]{6}$/i.test(d.basicColor)) delete d.basicColor;
    if (!['hue','light','original'].includes(d.chromaSort)) delete d.chromaSort;
    d.issueFixed = d.issueFixed === true;
    d.issueName = typeof d.issueName === 'string' ? d.issueName.slice(0,28) : '';
    return clean;
  }
  button.addEventListener('click',async()=>{
    if(button.disabled)return;setBusy(button,'正在打包…');
    try {
      const state=window.getProjectState();if(!state.playlist)throw new Error('请先新建或导入榜单');
      const payload={format:'annual-playlist-project',version:2,exportedAt:new Date().toISOString(),...state},files=[];let assetCount=0;
      const saveImage=(object,field,sourceField)=>{
        const value=object?.[field];if(typeof value!=='string')return;
        // Legacy browser caches for a URL are omitted: the stable original URL is enough.
        if(value.startsWith('data:image/')&&object[sourceField]?.startsWith('http')){object[field]=object[sourceField];return;}
        if(!value.startsWith('data:image/'))return;
        const {bytes,extension}=dataBytes(value),name=`assets/image-${String(++assetCount).padStart(4,'0')}.${extension}`;files.push([name,bytes]);object[field]=name;
      };
      for(const item of payload.playlist.items)saveImage(item.album,'cover','sourceCover');
      for(const cover of Object.values(payload.playlist.coverOverrides||{}))saveImage(cover,'data','source');
      // Duplicating a sticker should not duplicate its bytes in the archive.
      const stickers=new Map();
      for (const item of payload.playlist.customElements || []) {
        if (item.kind !== 'image') continue;
        for(const field of ['data','mask']) {
          const value=item[field];
          if (!value) continue;
          if (stickers.has(value)) item[field]=stickers.get(value);
          else { saveImage(item,field); stickers.set(value,item[field]); }
        }
      }
      saveImage(payload.design,'issueLogo');
      for (const pub of Object.values(payload.design.publications || {})) saveImage(pub,'issueLogo');
      for (const id of wallpaperThemes) saveImage(payload.playlist,id+'Background');
      payload.assetCount=assetCount;
      files.unshift(['project.json',JSON.stringify(payload)]);
      download(zipStore(files),payload.playlist.playlist.name);
      showExportSuccess(assetCount?`工程 ZIP 已保存：歌单和设置在 project.json，${assetCount} 张自定义图片单独放在 assets/。在线封面保留链接，不重复打包。`:'工程 ZIP 已保存。在线封面只保留来源链接，没有重复打包图片。');
    }catch(error){showStatus(`保存失败：${error.message}`,true);}finally{clearBusy(button);}
  });
  function download(blob,title) {
    if(blob.size>100*1024*1024)throw new Error('文件超过 100 MB，请减少作品数量');
    if(downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=downloadUrl;
    link.download=(title || '年度歌单').replace(/[<>:"/\\|?*]/g,'_').slice(0,88)+'.annual.zip';
    link.click();
  }

  // Share archives always carry their own covers. Use the normal project
  // reader, but never restore someone else's file into the editor implicitly.
  async function thumbnail(url) {
    const image=new Image();
    image.src=await ChartAssets.cover(url,480);
    await image.decode();
    const scale=Math.min(1,480/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(scale*image.naturalWidth));
    canvas.height=Math.max(1,Math.round(scale*image.naturalHeight));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.82));
    canvas.width=canvas.height=0;
    if(!blob)throw new Error('封面压缩失败');
    return new Uint8Array(await blob.arrayBuffer());
  }
  async function share(chart,trigger) {
    if(!chart || !chart.rows.length) return showStatus('请先添加作品',true);
    if(trigger.disabled)return;
    setBusy(trigger,'正在打包…');
    try{
      const {rows,albums,title,id,range,metal,coverMode,showRanks}=chart;
      const uid='manual:'+crypto.randomUUID(), key=uid+(albums?':albums':'');
      const edits={title}, files=[], paths=new Map();
      const items=rows.map((row,i)=>{
        const n=i+1,artists=[{name:row.artist}];
        if(row.cover && !paths.has(row.cover))paths.set(row.cover,'assets/'+(paths.size+1)+'.jpg');
        const album={id:n,name:row.name,cover:paths.get(row.cover)||''};
        const itemKey=albums?'album:'+n:'item:'+n+':'+i;
        if(row.rank!=null)edits[itemKey+':rank']=row.rank;
        return {id:n,position:i,kind:albums?'album':'song',matched:true,name:row.name,artists,album,duration:row.duration};
      });
      if(rows.length>5000 || paths.size>=5000)throw new Error('分享包最多支持 5000 项和 4999 张不同封面');
      const queue=paths.entries();
      let bytes=0,failure;
      async function worker(){
        while(!failure){
          const job=queue.next();
          if(job.done)return;
          const [url,path]=job.value;
          let cover;
          try {cover=await thumbnail(url);}
          catch {failure='第 '+(rows.findIndex(row=>row.cover===url)+1)+' 项封面无法打包，请检查图片或网络后重试';return;}
          bytes+=cover.length;
          if(bytes>100*1024*1024){failure='分享包超过 100 MB，请减少作品数量';return;}
          files.push([path,cover]);
          setBusy(trigger,'封面 '+files.length+'/'+paths.size);
        }
      }
      await Promise.all(Array.from({length:3},worker));
      if(failure)throw new Error(failure);
      const payload={
        format:'annual-playlist-project',version:2,assetCount:files.length,exportedAt:new Date().toISOString(),
        playlist:{playlist:{id:uid,name:title,count:items.length},sourceCount:items.length,items},
        design:{theme:'playback',chartType:albums?'albums':'songs',ratio:'portrait',coverMode,showRanks,
          textEdits:{[key]:edits},issueChoices:{playback:{family:'flow',variants:{flow:id}}},
          issueColors:{'playback.flow.03':metal},flowPlayback:{[key]:range}}
      };
      const blob=zipStore([['project.json',JSON.stringify(payload)],...files]);
      download(blob,(title || '歌单')+'-互动');
      showStatus('分享包已下载，'+items.length+' 项 · '+(blob.size/1048576).toFixed(2)+' MB。在互动页打开即可浏览。');
    }catch(error){showStatus(error.message,true);}
    finally{clearBusy(trigger);}
  }

  async function read(file) {
    if(!file.name.toLowerCase().endsWith('.zip'))throw new Error('请打开 .annual.zip 工程文件');
    const entries=await unzipStore(file),json=entries.get('project.json');if(!json)throw new Error('ZIP 缺少 project.json');
    const payload=JSON.parse(decoder.decode(json));
    if(!Array.isArray(payload?.playlist?.items) || payload.playlist.items.length>5000)
      throw new Error('工程作品列表无效');
    const images=new Map();
    const restoreImage=value=>{
      if(typeof value!=='string'||!value.startsWith('assets/'))return value;
      if(images.has(value))return images.get(value);
      const bytes=entries.get(value);if(!bytes)throw new Error(`ZIP 缺少资源：${value}`);
      const ext=value.split('.').pop().toLowerCase(),mime=ext==='jpg'||ext==='jpeg'?'image/jpeg':ext==='webp'?'image/webp':ext==='png'?'image/png':'';if(!mime)throw new Error('资源图片格式无效');
      let binary='';
      for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
      const data=`data:${mime};base64,${btoa(binary)}`;
      images.set(value,data);
      return data;
    };
    for(const item of payload.playlist?.items||[])if(item.album)item.album.cover=restoreImage(item.album.cover);
    for(const cover of Object.values(payload.playlist?.coverOverrides||{}))cover.data=restoreImage(cover.data);
    for (const id of wallpaperThemes) {
      const field = id+'Background';
      if (payload.playlist[field]) payload.playlist[field]=restoreImage(payload.playlist[field]);
    }
    if (Array.isArray(payload.playlist.customElements)) {
      for (const item of payload.playlist.customElements) if (item?.kind === 'image') {
        item.data = restoreImage(item.data);
        if (item.mask) item.mask=restoreImage(item.mask);
      }
    }
    if (payload.design?.issueLogo) payload.design.issueLogo=restoreImage(payload.design.issueLogo);
    for (const pub of Object.values(payload.design?.publications || {})) {
      if (pub?.issueLogo) pub.issueLogo=restoreImage(pub.issueLogo);
    }
    return validate(payload);
  }
  input.addEventListener('change',async()=>{
    const file=input.files?.[0];if(!file)return;
    input.disabled=true;setBusy(importLabel,'正在导入…');
    try {
      const payload=await read(file);
      await window.loadProjectState(payload);
      showStatus('工程已恢复，已载入 '+(payload.assetCount||0)+' 张图片。');
    }catch(error){showStatus('导入失败，'+error.message,true);}
    finally{input.value='';input.disabled=false;clearBusy(importLabel);}
  });
  return {read,share};
})();
