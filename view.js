// Keep the unscaled layout inside a clipped viewport. Neither zoom nor pan
// changes a container query, font, border or shadow in the poster itself.
window.posterView = (() => {
  const mount = document.getElementById('poster-mount');
  const canvas = mount.parentElement;
  let ratio = 'portrait', zoom = 1, x = 0, y = 0;
  const stage = canvas.closest('.stage__sticky');
  const byId = id => document.getElementById(id);
  const mobile = matchMedia('(max-width:899px)');
  const collapse = byId('collapse-preview'), full = byId('fullscreen');
  let dragging = null, space = false, collapsed = false, restoreCollapse = false;
  const clamp = (n, limit) => Math.max(-limit, Math.min(limit, n));
  function paint() {
    const {width, height} = posterSize(ratio);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.classList.toggle('magnified', zoom > 1);
    byId('zoom-fit').textContent = zoom === 1 ? '适应窗口' : Math.round(zoom * 100) + '%';
    byId('zoom-out').disabled = zoom <= .5;
    byId('zoom-in').disabled = zoom >= 5;
    const scale = Math.min((w - 20) / width, (h - 20) / height) * zoom;
    x = clamp(x, Math.max(0, (width * scale - w) / 2 + 10));
    y = clamp(y, Math.max(0, (height * scale - h) / 2 + 10));
    Object.assign(mount.style, {
      width: width + 'px', height: height + 'px',
      transform: `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`
    });
  }
  function layout(next) {
    if (ratio !== next) { ratio = next; zoom = 1; x = y = 0; }
    document.documentElement.style.setProperty('--poster-ar', posterSize(ratio).width / posterSize(ratio).height);
    paint();
  }
  function setZoom(next, offsetX = 0, offsetY = 0) {
    next = Math.max(.5, Math.min(5, next));
    x = offsetX - (offsetX - x) * next / zoom;
    y = offsetY - (offsetY - y) * next / zoom;
    zoom = next;
    if (zoom <= 1) x = y = 0;
    paint();
  }
  byId('zoom-out').onclick = () => setZoom(zoom - .25);
  byId('zoom-in').onclick = () => setZoom(zoom + .25);
  byId('zoom-fit').onclick = () => setZoom(1);
  canvas.addEventListener('dblclick', event => {
    if (event.target.closest('[contenteditable=true],[contenteditable=plaintext-only], [data-custom-id], svg[role=button]')) return;
    const box = canvas.getBoundingClientRect();
    setZoom(zoom > 1 ? 1 : 2, event.clientX - box.left - box.width/2, event.clientY - box.top - box.height/2);
  });
  function setCollapsed(value) {
    collapsed = value;
    stage.classList.toggle('is-collapsed', value);
    collapse.setAttribute('aria-expanded', String(!value));
    collapse.setAttribute('aria-label', value ? '展开预览' : '收起预览');
    collapse.textContent = value ? '⌄' : '⌃';
  }
  collapse.onclick = () => setCollapsed(!collapsed);
  function sortMode(value) {
    if (value) restoreCollapse = collapsed;
    setCollapsed(value || restoreCollapse);
    if (mobile.matches) window.scrollTo(0, 0);
  }
  const isFull = () => stage.classList.contains('is-full');
  function setFull(value) {
    stage.classList.toggle('is-full', value);
    full.setAttribute('aria-pressed', String(value));
    full.title = value ? '退出全屏' : '全屏预览';
    full.setAttribute('aria-label', full.title);
    document.body.classList.toggle('preview-full', value);
    for (const node of document.querySelectorAll('.app-bar,.panel,.library')) node.inert = value;
    full.focus({preventScroll:true});
    setZoom(1);
  }
  full.onclick = async () => {
    if (isFull()) {
      if (document.fullscreenElement === stage) await document.exitFullscreen();
      setFull(false);
    } else {
      setFull(true);
      // iOS versions without element fullscreen keep the full-window view.
      try { await stage.requestFullscreen?.(); } catch { /* full window */ }
    }
  };
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isFull()) setFull(false);
  });
  window.addEventListener('keydown', event => {
    if (event.target.closest('dialog')) return;
    if (event.key === 'Escape' && isFull() && !event.target.isContentEditable) {
      full.click(); return;
    }
    if (event.code !== 'Space' || event.target.isContentEditable ||
        event.target.closest('input,select,textarea,dialog') ||
        (event.target.closest('button') && !canvas.matches(':hover'))) return;
    if (zoom <= 1 || !document.getElementById('welcome').hidden) return;
    event.preventDefault();
    space = true; canvas.classList.add('pan-ready');
  });
  function releaseSpace() { space = false; canvas.classList.remove('pan-ready'); }
  window.addEventListener('keyup', e => { if (e.code === 'Space') releaseSpace(); });
  window.addEventListener('blur', releaseSpace);
  canvas.addEventListener('pointerdown', event => {
    if (zoom <= 1 || dragging || (!space && event.pointerType === 'mouse' && event.button !== 1)) return;
    event.preventDefault();
    dragging = {id:event.pointerId, x:event.clientX - x, y:event.clientY - y};
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('panning');
  });
  canvas.addEventListener('pointermove', event => {
    if (dragging?.id !== event.pointerId) return;
    x = event.clientX - dragging.x; y = event.clientY - dragging.y;
    paint();
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (event.pointerId !== dragging?.id) return;
    dragging = null;
    canvas.classList.remove('panning');
  });
  new ResizeObserver(paint).observe(canvas);
  return {layout, sortMode};
})();

// Real examples reuse the poster renderer, isolated from editing and search.
window.showSamplePosters = items => {
  const host = document.getElementById('welcome-art');
  if (host.hidden || host.dataset.ready) return;
  host.dataset.ready = 'true';
  const root = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = [...document.getElementById('poster-style').sheet.cssRules].map(rule => rule.cssText).join('\n') +
    '.proof{container-type:inline-size;position:absolute;top:50%;left:50%;width:1200px;height:1600px;box-shadow:0 42px 96px #0004;transform-origin:center}';
  root.append(style);
  const examples = ['editorial','vinyl','spring'].map((theme,index) => {
    const proof = document.createElement('div');
    proof.className = 'proof';
    proof.inert = true;
    const poster = buildPoster({
      state:{theme,ratio:'portrait',coverMode:'square',labels:true,art:'covers',editorialBg:'#ddf23b',editorialAccent:'#da2578'},
      items:items.slice(index*6,index*6+6),page:0,pages:1,format:{count:6,rows:3,columns:2},
      selectedTheme:theme, defaultTitle:()=>['On Repeat','Side A','Spring Notes'][index],
      titleSize:()=>'',ratingNode:()=>null,
      editable:(tag,cls,value)=>Object.assign(document.createElement(tag),{className:cls,textContent:value})
    });
    proof.append(poster); root.append(proof);
    return proof;
  });
  new ResizeObserver(() => {
    const scale = Math.min(host.clientWidth/3200,host.clientHeight/1650);
    examples.forEach((proof,i) => {
      const dx = [-880,880,0][i], angle = [-10,10,0][i];
      proof.style.transform = `translate(-50%,-50%) scale(${scale}) translate(${dx}px,${i===2?-50:35}px) rotate(${angle}deg)`;
    });
  }).observe(host);
};
