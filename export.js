(() => {
  const button = document.getElementById('export-button');
  const downloads = document.getElementById('export-downloads');
  let downloadURL;
  let running = false;

  function askAboutCovers(page, images) {
    const dialog = document.getElementById('cover-warning');
    document.getElementById('cover-warning-title').textContent =
      `第 ${page} 页有 ${images.length} 张封面未加载`;
    document.getElementById('cover-warning-items').replaceChildren(...images.map(img => {
      const item = document.createElement('li');
      item.textContent = img.dataset.entry;
      return item;
    }));
    dialog.returnValue = 'cancel'; // Escape must never reuse an earlier skip.
    return new Promise(resolve => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue), {once:true});
      dialog.showModal();
    });
  }

  async function prepareCovers(page, coverEdge, trigger) {
    const images = [...page.poster.querySelectorAll('img[data-cover]')];
    const groups = new Map();
    for (const img of images) {
      const url = img.dataset.cover;
      if (!groups.has(url)) groups.set(url, []);
      groups.get(url).push(img);
    }
    let pending = [...groups.keys()];
    while (pending.length) {
      let next = 0, completed = 0;
      await Promise.all(Array.from({length: Math.min(4, pending.length)}, async () => {
        while (next < pending.length) {
          const url = pending[next++];
          try {
            const data = await ChartAssets.cover(url, coverEdge);
            // Embedded covers bypass the network decoder. Check the actual
            // poster nodes here so failures also get the retry/skip dialog.
            await Promise.all(groups.get(url).map(img => {
              img.decoding = 'sync';
              img.src = data;
              return img.decode();
            }));
            groups.delete(url);
          }
          catch { /* Keep failed entries pending until the user decides. */ }
          setBusy(trigger, `封面 ${++completed}/${pending.length}`);
        }
      }));
      pending = [...groups.keys()];
      if (!pending.length) break;
      const missing = images.filter(img => groups.has(img.dataset.cover));
      const action = await askAboutCovers(page.page, missing);
      if (action === 'retry') continue;
      if (action !== 'skip') return null;
      for (const img of missing) img.remove();
      return {skipped: missing.length};
    }
    return {skipped: 0};
  }

  // Measure the export page itself, including its selected scale. A shadow
  // root keeps editor styles, zoom and screen size out of these coordinates.
  function measureCovers(root, images, scale, motion, groups) {
    if (!images.length && !motion && !groups) return {placements:[]};
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;opacity:0;overflow:hidden;pointer-events:none';
    host.inert = true;
    host.attachShadow({mode:'closed'}).append(root);
    document.body.append(host);
    try {
      // SVG layout snaps hairlines at 1x, even on Retina displays. Match
      // that rounding before measuring: fractional header/footer borders
      // otherwise shift the grid by a pixel on high-DPR WebKit.
      if (devicePixelRatio !== 1) {
        const borders = [];
        for (const node of root.querySelectorAll('.poster, .poster *')) {
          const css = getComputedStyle(node);
          for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
            const key = 'border' + side + 'Width';
            const value = parseFloat(css[key]);
            if (value > 0 && !Number.isInteger(value)) borders.push([node, key, Math.max(1, Math.floor(value))]);
          }
        }
        for (const [node, key, px] of borders) node.style[key] = px + 'px';
      }
      const origin = root.getBoundingClientRect();
      if (groups) {
        for (const group of groups) {
          if (group.id==='covers') continue;
          group.entries=group.nodes.map((node,i)=>{
            const rect=node.getBoundingClientRect();
            const x=Math.max(0,Math.round(rect.left-origin.left));
            const y=Math.max(0,Math.round(rect.top-origin.top));
            const w=Math.min(root.offsetWidth*scale,Math.round(rect.right-origin.left))-x;
            const h=Math.min(root.offsetHeight*scale,Math.round(rect.bottom-origin.top))-y;
            const label=node.textContent.trim() || node.getAttribute('aria-label') || group.label;
            return {node,x,y,w,h,name:String(i+1).padStart(2,'0')+' '+label.slice(0,72)};
          });
        }
      }
      const scene = motion && IssueMotion.measure(root, origin, paintCover);
      // Direct canvas drawing bypasses CSS overflow on the wave cover.
      const frame = root.querySelector('.issue-window')?.getBoundingClientRect();
      const snap = n => Math.round(n / scale) * scale;
      const crop = frame && {top:snap(frame.top-origin.top), height:snap(frame.bottom-origin.top)-snap(frame.top-origin.top)};
      if (scene && crop) Object.assign(scene,crop);
      const placements = images.filter(img=>!img.closest('.pb-split .poster-item:not(.chosen)')).map(img => {
        const rect = img.getBoundingClientRect();
        const css = getComputedStyle(img);
        const transform = getComputedStyle(img.parentElement).transform;
        const matrix = transform === 'none' ? null : new DOMMatrix(transform);
        // For tilted covers, the bounding rect includes the sleeve's
        // rotation. Its center is unchanged, but use the unrotated size.
        // Snap shared edges in the poster's own CSS pixels before scaling,
        // just as the browser paints the sleeve and its outline.
        const left = snap(rect.left - origin.left), top = snap(rect.top - origin.top);
        const width = matrix ? parseFloat(css.width) * scale : snap(rect.right - origin.left) - left;
        const height = matrix ? parseFloat(css.height) * scale : snap(rect.bottom - origin.top) - top;
        if (!(width > 0 && height > 0 && img.naturalWidth && img.naturalHeight)) {
          throw new Error('无法绘制封面 ' + img.dataset.entry);
        }
        return {img, width, height, fit:css.objectFit, round:img.parentElement.classList.contains('round-cover'),
          x:matrix ? rect.left - origin.left + rect.width / 2 : left + width / 2,
          y:matrix ? rect.top - origin.top + rect.height / 2 : top + height / 2,
          angle:matrix ? Math.atan2(matrix.b, matrix.a) : 0};
      });
      return {placements, scene, crop};
    } finally {
      host.remove();
      root.remove();
    }
  }

  function paintCover(ctx, {img, width, height, fit, x, y, angle, round}) {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const factor = (fit === 'contain' ? Math.min : Math.max)(width / iw, height / ih);
    const w = iw * factor, h = ih * factor;
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    ctx.beginPath();
    if (round) ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, 2 * Math.PI);
    else ctx.rect(-width / 2, -height / 2, width, height);
    ctx.clip();
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  async function paintLayer(ctx, root) {
    const canvas = ctx.canvas;
    // Imported titles and credits may contain controls accepted by HTML
    // but illegal in XML 1.0. Clean only the serialized copy, including
    // tooltip attributes. Unicode mode leaves valid emoji pairs intact.
    const markup = new XMLSerializer().serializeToString(root)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    try { await image.decode(); }
    catch { throw new Error('整页排版无法转为图片，请尝试减少每页数量或降低分辨率'); }
    if (root.querySelector('img')) {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    ctx.drawImage(image, 0, 0);
  }

  // WebKit can skip a CSS image inside foreignObject. Paint the theme paper
  // first, then the decoded wallpaper, leaving borders and ornaments on top.
  async function paintWallpaper(ctx, root, poster, img) {
    const paper = poster.cloneNode(false);
    paper.classList.add('paper-only');
    poster.replaceWith(paper);
    await paintLayer(ctx, root);
    paper.replaceWith(poster);
    poster.style.background = 'transparent';
    const {width, height} = ctx.canvas;
    ctx.save();
    ctx.globalAlpha = Number(img.style.opacity);
    if (img.dataset.mode === 'tile') {
      // WebKit can taint the output if a pattern uses a data URL directly.
      // Keep the tile bounded by the source, even for very tall images.
      const tile = document.createElement('canvas');
      tile.width = img.naturalWidth;
      tile.height = img.naturalHeight;
      tile.getContext('2d').drawImage(img, 0, 0);
      const scale = width * Number(img.dataset.tileWidth) / 100 / tile.width;
      ctx.scale(scale, scale);
      ctx.fillStyle = ctx.createPattern(tile, 'repeat');
      ctx.fillRect(0, 0, width / scale, height / scale);
      tile.width = tile.height = 0;
    } else if (img.dataset.mode === 'fill') {
      ctx.drawImage(img, 0, 0, width, height);
    } else {
      paintCover(ctx, {img, width, height, x:width/2, y:height/2, fit:'cover'});
    }
    ctx.restore();
  }

  // Use the native renderer with exactly the stylesheet and container used by
  // the preview. Scale the HTML before rasterizing it. WebKit can clip the
  // foreignObject or paint it at 1x if only the outer SVG viewBox is scaled.
  async function rasterize(page, ratio, longEdge, format, artwork, playback, detailed) {
    const {poster,layers,hidden}=page;
    const groups=detailed ? page.parts : null;
    const images = [...poster.querySelectorAll('img[data-cover]')];
    const materials = [...poster.querySelectorAll('img:not([data-cover])')];
    for (const img of materials) {
      img.decoding = 'sync';
      if (!img.src.startsWith('data:')) {
        const url = new URL(img.src);
        if (url.origin !== location.origin) throw new Error('主题素材需要来自本站');
        if (!artwork.has(img.src)) {
          const response = await fetch(img.src);
          if (!response.ok) throw new Error('主题素材加载失败');
          artwork.set(img.src, await ChartAssets.dataURL(await response.blob()));
        }
        img.src = artwork.get(img.src);
      }
    }
    await Promise.all(materials.map(async img => {
      try { await img.decode(); }
      catch {
        if (img.matches('.poster-wallpaper')) throw new Error('背景图片无法读取，请移除或重新上传背景图片');
        if (img.matches('.issue-brand img')) throw new Error('刊标图片无法读取，请恢复默认刊标或重新上传');
        throw new Error('主题素材无法读取，请刷新页面后重试');
      }
    }));
    for (const img of images) delete img.dataset.cover;
    const wallpaper = poster.querySelector('.poster-wallpaper');
    wallpaper?.remove();
    const {width, height} = posterSize(ratio);
    const canvas = document.createElement('canvas');
    canvas.width = width * longEdge / 1600;
    canvas.height = height * longEdge / 1600;
    const root = document.createElement('div');
    root.lang = 'zh-CN';
    root.style.cssText = `width:${width}px;height:${height}px;container-type:inline-size;transform-origin:top left;transform:scale(${longEdge / 1600})`;
    const style = document.createElement('style');
    style.textContent = ThemeRegistry.posterCSS();
    root.append(style, poster);
    // Decoding the outer SVG does not guarantee that WebKit has painted
    // nested cover images. Use the decoded originals directly on the canvas.
    const motion = format==='video' || format==='preview';
    const {placements,scene,crop} = measureCovers(root, images, longEdge / 1600, motion, groups);
    for (const img of images) {
      if (detailed) {
        // Keep the ordinary composite untouched. Only the PSD background
        // drops the music note beneath a successfully loaded jacket.
        const placeholder=img.parentElement.querySelector('.cover-placeholder');
        if (placeholder) placeholder.dataset.loadedJacket='';
      }
      img.remove();
    }
    const overlays = placements.length || motion ? [...poster.querySelectorAll(
      '.poster-cover > :is(.poster-rank,.poster-rating,.theme-art-ornament),.tape-frame,.tape-count,.tape-headline'
    )] : [];
    const layer = () => {
      const surface=document.createElement('canvas');
      surface.width=canvas.width;
      surface.height=canvas.height;
      return surface;
    };
    let overlay, background;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('设备无法创建超清画布，请降低分辨率重试');
      if (wallpaper) await paintWallpaper(ctx, root, poster, wallpaper);
      if (detailed) {
        background=layer();
        if (wallpaper) background.getContext('2d')?.drawImage(canvas,0,0);
      }
      for (const node of overlays) node.style.visibility = 'hidden';
      // Studio moves individual parts over a clean print. Keep placeholders
      // (including skipped artwork) and ratings attached to their own sleeve.
      if (scene?.studio) for (const node of scene.parts) node.style.visibility='hidden';
      await paintLayer(ctx, root);
      if (!ctx.getImageData(canvas.width-2,canvas.height-2,1,1).data[3]) {
        throw new Error('画布未完整绘制，请降低分辨率或每页数量重试');
      }
      let sleeves=ctx;
      if (scene?.kind==='flow') {
        scene.playback=playback;
        scene.duration=playback.duration;
        scene.frame=layer().getContext('2d',{alpha:false,willReadFrequently:true});
      }
      if (scene?.studio) {
        scene.sheet=layer();
        sleeves=scene.sheet.getContext('2d');
        poster.style.visibility='hidden';
        for (const node of scene.parts) node.style.visibility='visible';
        await paintLayer(sleeves, root);
        for (const node of scene.parts) node.style.visibility='hidden';
      }
      if (crop) {
        sleeves.save();
        sleeves.beginPath();
        sleeves.rect(0,crop.top,canvas.width,crop.height);
        sleeves.clip();
      }
      for (const placement of placements) if (!placement.img.hasAttribute('data-print-hidden')) paintCover(sleeves, placement);
      if (crop) sleeves.restore();
      if (overlays.length) {
        // Keep the same layout for the transparent foreground, including
        // clipping, text metrics, rotations and the theme's stacking order.
        poster.style.visibility = 'hidden';
        const headline = scene?.tape && poster.querySelector('.tape-headline');
        if (headline) {
          // Isolate the moving type so fixed marks and user annotations stay put.
          scene.typeLayer = layer();
          headline.style.visibility = 'visible';
          await paintLayer(scene.typeLayer.getContext('2d'), root);
          headline.style.visibility = 'hidden';
        }
        const badges = scene?.studio ? overlays.filter(el=>el.matches('.poster-rating')) : [];
        if (badges.length) {
          for (const node of badges) node.style.visibility='visible';
          await paintLayer(sleeves,root);
          for (const node of badges) node.style.visibility='hidden';
        }
        const fixed=overlays.filter(node=>node!==headline && !badges.includes(node));
        if (fixed.length) {
          for (const node of fixed) node.style.visibility='visible';
          if (motion) overlay=layer();
          await paintLayer(motion ? overlay.getContext('2d') : ctx, root);
        }
      }
      let psd;
      if (format==='psd') {
        const writer=await import('./psd.js?v=1.8.0');
        if (detailed) {
          try {
            const excluded=new Set([...page.plan.lifted,...hidden.filter(id=>id.startsWith('@'))]);
            const kept=node=>!excluded.has(node.dataset.printKey);
            for (const group of groups) if (group.entries) group.entries=group.entries.filter(e=>kept(e.node));
            psd=await writer.splitPoster({canvas,root,poster,groups,hidden,placements:placements.filter(p=>kept(p.img)),
              crop,overlays:overlays.filter(kept),background,layer,paintLayer,paintCover});
          } catch (error) {
            // A failed extra pass must not discard an already valid still.
            console.warn('无法拆分主题图层',error);
          } finally {
            background.width=background.height=0;
          }
          page.flattened=!psd;
        }
        psd ||= writer.createPSD(canvas);
      }
      if (page.plan?.lifted.length) {
        // Reuse the measured poster and its original grid. Only the selected
        // runs are raised above custom artwork, with no duplicate ink below.
        poster.style.visibility='hidden';
        for (const node of overlays) node.style.visibility='hidden';
        const raised=layer(), brush=raised.getContext('2d',{willReadFrequently:false});
        try {
          for (const {native,item} of page.plan.above) {
            if (item) { await Creation.composite(ctx,[item],psd);continue; }
            const visible=native.filter(i=>!hidden.includes(i.id)&&!hidden.includes(i.group));
            if (!visible.length) continue;
            brush.clearRect(0,0,raised.width,raised.height);
            for (const entry of visible) {
              if (entry.group!=='covers') continue;
              const placement=placements.find(p=>p.img.dataset.printKey===entry.id);
              if (!placement) continue;
              brush.save();
              if (crop) {
                brush.beginPath();brush.rect(0,crop.top,canvas.width,crop.height);brush.clip();
              }
              paintCover(brush,placement);
              brush.restore();
            }
            const nodes=visible.flatMap(i=>i.nodes).filter(node=>poster.contains(node) &&
              !(node.matches('.cover-placeholder') && placements.some(p=>p.img.dataset.printKey===node.dataset.printKey)));
            if (nodes.length) {
              for (const node of nodes) {
                node.removeAttribute('data-print-hidden');node.style.visibility='visible';
              }
              await paintLayer(brush,root);
              for (const node of nodes) node.style.visibility='hidden';
            }
            if (psd) psd.add(raised,visible[0].label+' · '+visible.length);
            ctx.drawImage(raised,0,0);
          }
        } finally {raised.width=raised.height=0;}
      } else if (layers.length) {
        if (psd && detailed) psd.begin();
        if (motion && !overlay) overlay=layer();
        await Creation.composite(motion ? overlay.getContext('2d') : ctx, layers, psd);
        if (psd && detailed) psd.end('创作图层');
      }
      if (psd) return psd.finish();
      if (format==='preview') return await IssueMotion.preview(canvas,placements,scene,overlay);
      if (motion) return await IssueMotion.record(canvas,placements,scene,overlay);
      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片编码失败')), mime, .94));
    } finally {
      for (const surface of [canvas,overlay,background,scene?.sheet,scene?.typeLayer,scene?.frame?.canvas,...(scene?.cache?.values() || [])]) {
        if (surface) surface.width=surface.height=0;
      }
    }
  }

  // ZIP STORE: the PNG/JPG payload is already compressed. One download avoids
  // browser restrictions on automatically downloading several files.
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  async function zip(files) {
    const parts = [], directory = []; let offset = 0, directorySize = 0;
    for (const file of files) {
      const name = new TextEncoder().encode(file.name), data = new Uint8Array(await file.blob.arrayBuffer());
      const crc = crc32(data);
      const header = new Uint8Array(30 + name.length), h = new DataView(header.buffer);
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
      h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); header.set(name, 30);
      const central = new Uint8Array(46 + name.length), c = new DataView(central.buffer);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true); central.set(name, 46);
      parts.push(header, file.blob); directory.push(central); offset += header.length + data.length; directorySize += central.length;
    }
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, directorySize, true); e.setUint32(16, offset, true);
    return new Blob([...parts, ...directory, end], {type: 'application/zip'});
  }

  // Every export entry point (panel button, app bar) runs this with
  // its own button as the trigger, so progress stays visible wherever the user
  // started from and the result is reported once.
  async function runExport(trigger = button) {
    if (running) return;
    const previewOnly = trigger===IssueMotion.previewButton;
    running = true;
    if (!previewOnly) downloads.replaceChildren();
    setBusy(trigger, previewOnly ? '正在准备预览…' : '正在导出…');
    try {
      const motion = previewOnly || trigger === IssueMotion.button;
      const format = previewOnly ? 'preview' : motion ? 'video' : document.getElementById('export-format').value;
      const detailed=format==='psd' && document.getElementById('psd-detail').checked;
      const longEdge = motion ? 1600 : Number(document.getElementById('export-quality').value);
      const all = !motion && document.getElementById('export-scope').value === 'all';
      await document.fonts.ready;
      const {title, ratio, snapshots, playback} = window.captureChartPages(all,motion);
      if (motion && snapshots[0].layout.issue!=='front') throw new Error('请选择支持动态封面的特刊版式');
      const flow=motion && snapshots[0].poster.dataset.cover==='flow';
      const seconds=playback?.duration ?? 4;
      let skipped = 0;
      const safeTitle = (title || '年度歌单').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 70);
      const files = [];
      let zipBytes = 0;
      const artwork = new Map();
      for (const [index, page] of snapshots.entries()) {
        // Limit mobile memory to one page of decoded artwork, even for ZIP.
        // Dense sheets need far less than 1600 pixels per jacket. Allow
        // headroom for 2×2 featured covers and for a rectangular fill crop.
        const {columns, rows, large} = page.layout;
        const {width, height} = posterSize(ratio);
        const catalog=page.poster.dataset.player && page.layout.issue==='sheet';
        const tile = (catalog ? height/rows : Math.max(width / columns, height / rows)) * longEdge / 1600;
        const pocket=page.poster.dataset.player==='pocket' && !catalog;
        const minimum=flow ? 800 : pocket ? longEdge*.30 : 0;
        const coverEdge = Math.min(1600, Math.max(minimum,Math.ceil(tile * (large ? 2.2 : 1.1))));
        if (!motion) {
          for (const img of page.poster.querySelectorAll('.pb-split .poster-item:not(.chosen) img')) img.remove();
        }
        if (!motion) {
          page.parts=PosterParts.collect(page.poster);
          page.plan=PosterParts.stack(page.parts,page.layers,page.order);
          page.layers=page.plan.all.filter(item=>item.kind!=='native');
          PosterParts.apply(page.parts,[...page.hidden,...page.plan.lifted]);
          if (!detailed) {
            for (const img of page.poster.querySelectorAll('img[data-cover]')) {
              if (page.hidden.includes('covers') || page.hidden.includes(img.dataset.printKey)) img.remove();
            }
          }
        }
        const prepared = await prepareCovers(page, coverEdge, trigger);
        if (!prepared) return;
        skipped += prepared.skipped;
        const progress = `第 ${index + 1} / ${snapshots.length} 页`;
        setBusy(trigger, progress + '…');
        const blob = await rasterize(page, ratio, longEdge, format, artwork, playback, detailed);
        if (previewOnly) return;
        page.poster = page.plan = page.parts = null;
        // Reserve space for UTF-8 filenames and directory entries in ZIP32.
        zipBytes += blob.size + 1024;
        if (all && zipBytes >= 2**32) throw new Error('压缩包超过 4 GB，请降低分辨率或逐页导出');
        files.push({name: motion ? `${safeTitle}-封面.${IssueMotion.extension}` : `${safeTitle}-${String(page.page).padStart(2, '0')}.${format === 'jpeg' ? 'jpg' : format}`, blob});
      }
      const blob = all ? await zip(files) : files[0].blob;
      if (downloadURL) URL.revokeObjectURL(downloadURL);
      downloadURL = URL.createObjectURL(blob);
      if (motion) {
        const preview = document.createElement('video');
        preview.src = downloadURL;
        preview.controls = preview.loop = preview.muted = preview.playsInline = true;
        preview.setAttribute('aria-label','导出的特刊动态封面');
        downloads.append(preview);
      }
      const link = document.createElement('a'); link.href = downloadURL;
      link.download = all ? `${safeTitle}.zip` : files[0].name; link.textContent = '再次下载'; downloads.append(link); link.click();
      const result = motion ? '已生成 '+seconds+' 秒封面短视频。'
        : `已生成 ${files.length} ${format==='psd'?'个 PSD 文件':'张图片'}，长边 ${longEdge} px。`;
      const flat=snapshots.filter(page=>page.flattened).map(page=>page.page);
      const warning=(skipped ? ` ${skipped} 张封面未取得，已保留空位。` : '') +
        (flat.length ? ` 第 ${flat.join('、')} 页未能安全拆分，已保留合并的主题底图。` : '');
      if (warning) showStatus(result+warning);
      else showExportSuccess(result);
    } catch (error) {
      const suggestion = !previewOnly && trigger !== IssueMotion.button && document.getElementById('export-quality').value === '4800' ? '。可切换到 3200 px 或分批导出。' : '';
      showStatus(`${previewOnly ? '预览' : '导出'}失败：${error.message || '请重试'}${suggestion}`, true);
    } finally {
      clearBusy(trigger);
      running = false;
      syncFormat();
    }
  }
  const formatPicker = document.getElementById('export-format');
  function syncFormat() {
    const psd = formatPicker.value === 'psd';
    document.getElementById('psd-help').hidden = !psd;
    if (running) return;
    const label = psd ? '导出 PSD' : '导出图片';
    button.textContent = label + ' ↓';
    document.getElementById('export-primary').textContent = label;
  }
  formatPicker.addEventListener('change', syncFormat);
  syncFormat();
  IssueMotion.previewButton.addEventListener('click', () => runExport(IssueMotion.previewButton));
  IssueMotion.button.addEventListener('click', () => runExport(IssueMotion.button));
  window.runExport = runExport;
  button.addEventListener('click', () => runExport(button));
})();
