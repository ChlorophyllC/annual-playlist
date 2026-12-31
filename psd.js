// PSD v1, RGB/8, pixel layers. Keep planar bytes in Blobs so the
// browser can release each RGBA surface before the next layer is rendered.
const u16 = n => Uint8Array.of(n>>>8,n);
const u32 = n => Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
function names(name, index, divider) {
  const ascii = index ? 'Layer '+index : 'Poster';
  const pascal = new Uint8Array((ascii.length+4)&~3);
  pascal[0]=ascii.length;
  pascal.set(new TextEncoder().encode(ascii),1);
  const unicode = new DataView(new ArrayBuffer(name.length*2));
  for(let i=0;i<name.length;i++) unicode.setUint16(i*2,name.charCodeAt(i));
  return new Blob([u32(0),u32(0),pascal,'8BIMluni',u32(4+unicode.byteLength),u32(name.length),unicode,
    ...(divider ? ['8BIMlsct',u32(4),u32(divider)] : [])]);
}
function channels(canvas,alpha,layer) {
  const {width,height}=canvas;
  const pixels=canvas.data || canvas.getContext('2d').getImageData(0,0,width,height).data;
  const plane=new Uint8Array(width*height);
  const result=[];
  for (const component of alpha ? [3,0,1,2] : [0,1,2]) {
    for (let i=0,j=component;i<plane.length;i++,j+=4) plane[i]=pixels[j];
    // Raw layer channels each carry a compression flag. The final merged
    // image has one flag shared by all three channels.
    result.push(new Blob(layer?[u16(0),plane]:[plane]));
  }
  return result;
}
export function createPSD(base, paper=base) {
  const {width,height}=base;
  const records=[],data=[];
  let bytes=0;
  function add(canvas,name,left=0,top=0,opacity=100,hidden=false,divider=0,blend='normal') {
    const mode=({multiply:'mul ',screen:'scrn',overlay:'over','soft-light':'sLit'})[blend]||'norm';
    const w=canvas.width,h=canvas.height,first=!records.length;
    const planes=divider ? Array(4).fill(new Blob([u16(0)])) : channels(canvas,!first,true);
    const info=planes.map((plane,i)=>new Blob([u16(first?i:i-1),u32(plane.size)]));
    const extra=names(name,records.length,divider);
    records.push(new Blob([
      u32(top),u32(left),u32(top+h),u32(left+w),u16(planes.length),...info,
      '8BIM'+mode,Uint8Array.of(Math.round(opacity*255/100),0,hidden?2:0,0),u32(extra.size),extra
    ]));
    data.push(...planes);
    bytes+=planes.reduce((n,p)=>n+p.size,0);
    if (bytes+width*height*3>0x7fff0000) throw new Error('PSD 文件过大，请降低分辨率或减少图层');
  }
  // PSD records are stored bottom first. An empty bounding record opens
  // each run, then the named folder record closes it above its children.
  const empty={width:0,height:0};
  const begin=()=>add(empty,'</Layer group>',0,0,100,false,3);
  const end=(name,hidden=false)=>add(empty,name,0,0,100,hidden,2);
  add(paper,paper===base ? '海报底图' : '背景与版式');
  function finish() {
    const layers=new Blob([u16(records.length),...records,...data]);
    const pad=layers.size%2;
    const mask=new Blob([u32(layers.size+pad),layers,new Uint8Array(pad),u32(0)]);
    return new Blob([
      '8BPS',u16(1),new Uint8Array(6),u16(3),u32(height),u32(width),u16(8),u16(3),
      u32(0),u32(0),u32(mask.size),mask,u16(0),...channels(base,false,false)
    ],{type:'image/vnd.adobe.photoshop'});
  }
  return {add,begin,end,finish};
}

// Render a whole type group once in the original document. Split the result
// only at measured boxes. If any ink overflows or boxes overlap, keep the
// group together rather than cutting a glyph or duplicating pixels.
function writeType(psd,ctx,entries,label,hidden) {
  const {width,height}=ctx.canvas;
  const sheet=ctx.getImageData(0,0,width,height);
  const pixels=new Uint32Array(sheet.data.buffer);
  let left=width,right=0,top=height,bottom=0,count=0;
  for (let y=0;y<height;y++) {
    for (let x=0,i=y*width;x<width;x++,i++) {
      if (!pixels[i]) continue;
      left=Math.min(left,x);right=Math.max(right,x+1);
      top=Math.min(top,y);bottom=y+1;count++;
    }
  }
  if (!count) return;
  const boxes=entries.filter(box=>box.w>0 && box.h>0).map(({x,y,w,h,name})=>{
    // SVG rounds edges before the export scale is applied. Leave room for
    // the same fractional layout pixels when cutting 2x and 3x sheets.
    const margin=Math.ceil(Math.max(width,height)/1600);
    const l=Math.max(0,x-margin), t=Math.max(0,y-margin);
    return {name,x:l,y:t,w:Math.min(width,x+w+margin)-l,h:Math.min(height,y+h+margin)-t};
  });
  let remaining=count;
  // Count each pixel once. Overlapping ink or an unmeasurable box means
  // that isolating this run would require another layout pass per word.
  outer: for (const {x,y,w,h} of boxes) {
    for (let row=y;row<y+h;row++) {
      for (let i=row*width+x,end=i+w;i<end;i++) {
        if (!pixels[i]) continue;
        if (pixels[i]===1) { remaining=-1;break outer; }
        pixels[i]=1;
        remaining--;
      }
    }
  }
  psd.begin();
  if (remaining || boxes.length<2) {
    psd.add(ctx.getImageData(left,top,right-left,bottom-top),label,left,top);
  } else {
    for (const {x,y,w,h,name} of boxes) {
      const part=ctx.getImageData(x,y,w,h);
      if (new Uint32Array(part.data.buffer).some(Boolean)) psd.add(part,name,x,y);
    }
  }
  psd.end(label,hidden);
}

// Compare the actual reassembly to the ordinary still before committing it.
// Ignore rounding from compositing antialiased edges on transparent canvases.
function aligned(reference,proof) {
  const {width,height}=reference;
  // Repainting a scaled SVG can also change a few edge samples on stamps.
  // Reject high-contrast differences or more than 0.005% changed pixels.
  let budget=width*height/20000;
  for (let y=0;y<height;y+=128) {
    const rows=Math.min(height-y,128);
    const a=reference.getContext('2d').getImageData(0,y,width,rows).data;
    const b=proof.getImageData(0,y,width,rows).data;
    for (let i=0;i<a.length;i+=4) {
      const delta=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
      if (delta>64 || (delta>4 && --budget<0)) return false;
    }
  }
  return true;
}

export async function splitPoster({canvas,root,poster,groups,hidden,placements,crop,overlays,background,layer,paintLayer,paintCover}) {
  const proof=background.getContext('2d');
  const scratch=layer();
  // Keep the same rendering path as the reference canvas. Allowing a switch
  // to CPU after repeated reads changes image interpolation and type edges.
  const brush=scratch.getContext('2d',{willReadFrequently:false});
  const {width,height}=canvas;
  const overlaySet=new Set(overlays);
  const type=groups.filter(group=>group.id!=='covers');
  const members=new Set(type.flatMap(g=>g.entries.map(entry=>entry.node)));
  const ornaments=overlays.filter(node=>!members.has(node));
  try {
    // This is the disposable export tree. No browser preview nodes change.
    poster.style.visibility='';
    for (const node of members) node.removeAttribute('data-print-hidden');
    for (const node of poster.querySelectorAll('[data-loaded-jacket]')) node.style.visibility='hidden';
    for (const node of [...members,...ornaments]) node.style.visibility='hidden';
    await paintLayer(proof,root);
    const psd=createPSD(canvas,background);
    poster.style.visibility='hidden';
    async function print(entries,label,muted) {
      if (!entries.length || entries.every(entry=>entry.w===0 && entry.h===0)) return;
      brush.clearRect(0,0,width,height);
      for (const {node} of entries) node.style.visibility='visible';
      await paintLayer(brush,root);
      for (const {node} of entries) node.style.visibility='hidden';
      if (!muted) proof.drawImage(scratch,0,0);
      writeType(psd,brush,entries,label,muted);
    }
    async function textPass(front) {
      for (const {id,label,entries} of type) {
        await print(entries.filter(({node})=>overlaySet.has(node)===front),label,hidden.includes(id));
      }
    }
    await textPass(false);
    const muted=hidden.includes('covers');
    let opened=false;
    for (const placement of placements) {
      const {x,y,width:w,height:h,angle,img}=placement;
      const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
      const dx=(w*c+h*s)/2+1,dy=(w*s+h*c)/2+1;
      const left=Math.max(0,Math.floor(x-dx)),top=Math.max(crop?.top ?? 0,0,Math.floor(y-dy));
      const right=Math.min(width,Math.ceil(x+dx)),bottom=Math.min(height,crop ? crop.top+crop.height : height,Math.ceil(y+dy));
      if (right<=left || bottom<=top) continue;
      brush.clearRect(left,top,right-left,bottom-top);
      paintCover(brush,placement);
      const tile=brush.getImageData(left,top,right-left,bottom-top);
      if (!opened) {psd.begin();opened=true;}
      psd.add(tile,img.dataset.entry || img.alt,left,top);
      if (!muted) proof.drawImage(scratch,left,top,tile.width,tile.height,left,top,tile.width,tile.height);
    }
    if (opened) psd.end('作品封面',muted);
    await print(ornaments.map(node=>({node})),'前景装饰',false);
    await textPass(true);
    return aligned(canvas,proof) ? psd : null;
  } finally {
    scratch.width=scratch.height=0;
  }
}
