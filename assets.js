// Large uploaded images belong in IndexedDB, not the small localStorage quota.
window.ChartAssets = (() => {
  let db;
  async function database() {
    if (!db) db = new Promise((resolve, reject) => {
      const request = indexedDB.open('annual-playlist', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('projects');
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    return db;
  }
  async function store(value) {
    const databaseRef = await database();
    return new Promise((resolve, reject) => {
      const transaction = databaseRef.transaction('projects', 'readwrite');
      transaction.objectStore('projects').put(value, 'current');
      transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error);
    });
  }
  async function restore() {
    const databaseRef = await database();
    const value = await new Promise((resolve, reject) => {
      const r = databaseRef.transaction('projects').objectStore('projects').get('current');
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
    // Migrate older drafts that persisted downloaded remote covers. Keep their URLs,
    // but retain data URLs only for user-provided images with no remote source.
    let changed = false;
    for (const item of value?.items || []) {
      if (item.album?.cover?.startsWith('data:image/') && item.album.sourceCover?.startsWith('http')) {
        item.album.cover = item.album.sourceCover; changed = true;
      }
    }
    for (const cover of Object.values(value?.coverOverrides || {})) {
      if (cover.data?.startsWith('data:image/') && cover.source?.startsWith('http')) {
        cover.data = ''; changed = true;
      }
    }
    if (changed) await store(value);
    return value;
  }
  async function clear() {
    const databaseRef = await database();
    await new Promise((resolve, reject) => {
      const tx = databaseRef.transaction('projects', 'readwrite');
      tx.objectStore('projects').clear(); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    for (const key of Object.keys(localStorage)) {
      // Connection settings are configuration, not cached user content.
      if (key.startsWith('annual-playlist:') && key !== 'annual-playlist:backend') localStorage.removeItem(key);
    }
    if ('caches' in window) for (const key of await caches.keys()) {
      if (key.startsWith('annual-playlist')) await caches.delete(key);
    }
  }
  function api(path) {
    const configured = localStorage.getItem('annual-playlist:backend') || (location.hostname === 'chlorophyllc.github.io' ? 'https://annual-playlist-netease.cookie4830.workers.dev' : '');
    return configured ? configured.replace(/\/$/, '') + '/' + path.replace(/^\//, '') : new URL(path.replace(/^\//, ''), location.href).href;
  }
  function localServer() {
    return ['localhost', '127.0.0.1'].includes(location.hostname) ||
      Boolean(localStorage.getItem('annual-playlist:backend')) ||
      location.hostname === 'chlorophyllc.github.io';
  }
  function dataURL(blob) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); }); }
  async function normalize(blob, remote = false, maxEdge = 1600) {
    if (blob.size > 20 * 1024 * 1024) throw new Error('请选择小于 20MB 的图片');
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image(); image.src = url; await image.decode();
      const factor = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
      // Keep downloaded JPEGs compact inside SVG pages. Uploaded originals
      // retain the existing lossless PNG storage format.
      const jpeg = remote && /^image\/jpe?g$/i.test(blob.type);
      if (jpeg && factor === 1) return dataURL(blob);
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * factor)); canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL(jpeg ? 'image/jpeg' : 'image/png', .98);
      canvas.width = canvas.height = 0;
      return result;
    } finally { URL.revokeObjectURL(url); }
  }
  async function cover(url, maxEdge = 1600) {
    if (/^data:image\/(png|jpeg|webp);base64,/i.test(url)) return url;
    if (!/^https?:\/\//i.test(url)) throw new Error('请输入图片链接，而不是作品页面地址');
    const direct = new URL(url);
    const netease = /^p\d+\.music\.126\.net$/.test(direct.hostname);
    if (netease) {
      // Preview <img> requests may cache a non-CORS response or an enormous
      // original. Ask the CDN for an export-sized version of the same cover.
      direct.protocol = 'https:';
      const size = [480, 800, 1200, 1600].find(n => n >= maxEdge) || 1600;
      direct.searchParams.set('param', size + 'y' + size);
    }
    const sources = [];
    // The bundled Cloudflare Worker only serves metadata. Only the local
    // server and custom backends can provide the optional cover endpoint.
    const proxy = new URL(api('api/cover'), location.href);
    if (localServer() && !proxy.hostname.endsWith('.workers.dev')) {
      proxy.searchParams.set('url', netease ? direct.href : url);
      sources.push(proxy.href);
    }
    sources.push(direct.href);
    if (netease) direct.searchParams.set('param', '1200y1200');
    sources.push(direct.href);
    for (const [i, source] of sources.entries()) {
      const retry = i === sources.length - 1;
      if (retry) await new Promise(resolve => setTimeout(resolve, 450));
      try {
        const response = await fetch(source, {
          signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer',
          cache: retry ? 'reload' : 'default'
        });
        if (!response.ok) throw new Error('封面请求失败');
        const data = await normalize(await response.blob(), true, maxEdge);
        if (data.startsWith('data:image/')) return data;
      } catch (error) {
        // A transport error, truncated body or failed decode must all try
        // the next source, just like a non-2xx response.
        if (retry) throw error;
      }
    }
    throw new Error('封面暂时无法下载，可上传本地图片');
  }
  return {store, restore, clear, api, localServer, dataURL, normalize, cover};
})();
