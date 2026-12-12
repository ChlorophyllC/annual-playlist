// Sample a small thumbnail. Weight colorful pixels to keep an album's signature
// hue when it has a large white margin or a black background.
const CoverColors = (() => {
  const samples = new Map();
  let generation = 0;
  const source = item => item.album?.cover;
  async function sample(url) {
    const image = new Image();
    image.src = await ChartAssets.cover(url, 64);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image,0,0,32,32);
    const pixels = ctx.getImageData(0,0,32,32).data;
    const buckets = new Map();
    let light = 0, count = 0;
    for (let i=0; i<pixels.length; i+=4) {
      if (pixels[i+3] < 100) continue;
      const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
      const max=Math.max(r,g,b), min=Math.min(r,g,b), diff=max-min;
      const hue = !diff ? 0 : (360 + 60 * (max===r ? (g-b)/diff : max===g ? 2+(b-r)/diff : 4+(r-g)/diff)) % 360;
      const key = diff < 26 ? -1 : Math.round(hue / 20) % 18;
      const weight = .035 + (diff/255)**1.5;
      const bucket = buckets.get(key) || {weight:0, hue:0, rgb:[0,0,0], count:0};
      bucket.weight += weight;
      bucket.hue += weight * (hue>350 && key===0 ? hue-360 : hue);
      bucket.rgb[0]+=r; bucket.rgb[1]+=g; bucket.rgb[2]+=b;
      bucket.count++;
      buckets.set(key,bucket);
      light += .2126*r+.7152*g+.0722*b;
      count++;
    }
    if (!count) return null;
    const [key, main] = [...buckets].sort((a,b)=>b[1].weight-a[1].weight)[0];
    return {hue:key===-1 ? 360 : main.hue/main.weight, light:light/count,
      color:'rgb(' + main.rgb.map(x=>Math.round(x/main.count)).join(',') + ')'};
  }

  // Only publish a completed set. Re-rendering an unrelated control must not
  // trigger a new batch, and leaving the theme stops the queue.
  let active = null;
  function prepare(items, progress, finished) {
    const urls = [...new Set(items.map(source).filter(Boolean))];
    if (active && urls.length===active.length && urls.every((url,i)=>url===active[i])) return;
    const id = ++generation;
    const needed = new Set(urls);
    for (const url of samples.keys()) if (!needed.has(url)) samples.delete(url);
    const todo = urls.filter(url=>!samples.has(url));
    active = null;
    if (!todo.length) return;
    active = urls;
    let next = 0, done = 0;
    progress(done,todo.length);
    const worker = async () => {
      while (id===generation && next<todo.length) {
        const url = todo[next++];
        let value = null;
        try { value = await sample(url); } catch { /* allow partial charts and retry */ }
        if (id!==generation) return;
        samples.set(url,value);
        progress(++done,todo.length);
      }
    };
    Promise.all(Array.from({length:Math.min(4,todo.length)},worker)).then(()=>{
      if (id===generation) { active=null; finished(); }
    });
  }
  function order(items, mode) {
    if (active || mode==='original') return items;
    const key = mode==='light' ? 'light' : 'hue';
    return [...items].sort((a,b)=>{
      const x=samples.get(source(a)), y=samples.get(source(b));
      if (!x || !y) return Number(!x)-Number(!y);
      return x[key]-y[key] || x.light-y.light;
    });
  }
  function colors(items) {
    return active ? [] : items.map(item=>samples.get(source(item))?.color).filter(Boolean);
  }
  function decorate(poster, footer, items, text) {
    const palette = colors(items);
    if (!palette.length) return;
    // Keep the actual swatches in the footer, and use luminous tints of the
    // colored sleeves for the paper. Achromatic collections stay monochrome.
    const hues = items.map(item=>samples.get(source(item))?.hue).filter(hue=>hue<360);
    const tints = hues.length ? hues.map(hue=>`hsl(${hue} 78% 79%)`) : palette;
    const points = ['0% 0%','91% 11%','9% 56%','100% 71%','24% 105%'];
    const layers = points.map((point,i)=>{
      const tint = tints[Math.round((tints.length-1)*i/(points.length-1))];
      const color = hues.length ? tint : `color-mix(in srgb,${tint} 45%,white)`;
      return `radial-gradient(ellipse 83% 65% at ${point},${color},transparent 100%)`;
    });
    poster.style.backgroundImage = layers.join(',');
    const strip = text('div','color-key','');
    for (const color of palette) {
      const chip = text('i','','');
      chip.style.backgroundColor=color;
      strip.append(chip);
    }
    footer.firstElementChild.replaceWith(strip);
  }
  return {prepare, order, colors, decorate,
    get busy() { return Boolean(active); },
    cancel() { if (active) { ++generation; active=null; } },
    retry() { for (const [url,value] of samples) if (!value) samples.delete(url); }
  };
})();
