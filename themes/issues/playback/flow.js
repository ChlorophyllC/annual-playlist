// Cover Flow starts and ends on the printed sheet. The playback range
// only selects the moving sleeves and never reorders the chart.
const PlaybackFlow = (() => {
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>clamp(x)**2*(3-2*clamp(x));
  const mix=(a,b,t)=>a+(b-a)*t;
  function playback(total,saved) {
    const rank=(value,fallback)=>Math.max(1,Math.min(total,Number.isSafeInteger(value) ? value : fallback));
    const start=rank(saved?.start,1),end=rank(saved?.end,10);
    const reverse=start===end ? saved?.reverse===true : start>end;
    return {start,end,reverse,duration:5+Math.ceil(.75*Math.abs(end-start))};
  }
  function layout(ratio,n) {
    // Fit square tiles into the area below the title. Prefer full rows
    // when two arrangements give roughly the same sleeve size.
    const aspect={portrait:1,square:1.32,wide:2.48}[ratio];
    let best=0,columns=1;
    for (let c=1;c<=Math.min(n,Math.ceil(Math.sqrt(n*aspect))+2);c++) {
      const rows=Math.ceil(n/c);
      const score=Math.min(aspect/c,1/rows)*(1-.24*(1-n/(c*rows)));
      if (score>best) { best=score; columns=c; }
    }
    return {slots:n,columns,rows:Math.ceil(n/columns)};
  }
  // Measure inside the real poster so device, toolbar and screen stay aligned
  // when the editor is zoomed or the exported aspect ratio changes.
  function measure(poster,origin,liveWidth=0) {
    const sx=liveWidth ? liveWidth/origin.width : 1;
    function box(el){
      const r=el.getBoundingClientRect();
      const x=Math.round((r.left-origin.left)*sx), y=Math.round((r.top-origin.top)*sx);
      return {x,y,w:Math.round((r.right-origin.left)*sx)-x,h:Math.round((r.bottom-origin.top)*sx)-y};
    }
    const player=poster.dataset.player;
    const field=box(poster.querySelector('.flow-field'));
    const screen={...field};
    const cards=Array.from(poster.querySelectorAll('.poster-item'));
    const entries=cards.map(card=>{
      const item=PlaybackSkin.entry(card);
      item.contain=item.img && getComputedStyle(item.img).objectFit==='contain';
      return item;
    });
    const lcd=poster.querySelector('.pb-lcd');
    if(player==='desktop') screen.h=Math.round(field.h*.49);
    const pocket=player==='pocket' && box(poster.querySelector('.chosen .poster-cover'));
    const pane=pocket && box(poster.querySelector('.pb-wall'));
    const boxes=cards.map(card=>pocket || box(card.querySelector('.poster-cover')));
    return {kind:'flow',player,field,screen,entries,boxes,cache:new Map(),lcd:lcd && !liveWidth ? box(lcd) : null,
      ink:'#fff',bg:'#000',pocket,pane};
  }
  function timeline(s,time) {
    const {start,end,reverse}=s.playback;
    const open=ease((time-1)/1.1)*ease((s.duration-.42-time)/1.16);
    const step=Math.abs(end-start)*clamp((time-2.1)/(s.duration-4.2));
    const whole=Math.floor(step);
    const index=start-1+(reverse ? -1 : 1)*(whole+ease((step-whole-.39)/.61));
    return {index,open};
  }

  // Only the selected sleeve travels. The others stay on the wall or
  // fade into their final positions on the player, never crossing it.
  const sleeveSize=screen=>Math.min(screen.w*.46,screen.h*.6);
  function geometry(s,index,open) {
    const {w,h,x,y}=s.screen;
    const size=sleeveSize(s.screen);
    const cx=x+w/2,cy=y+h*.39;
    const n=s.entries.length;
    const poses=[];
    const span=10;
    const first=n>2*span+1 ? Math.round(index)-span : 0;
    for(let j=first;j<first+Math.min(n,2*span+1);j++){
      const i=(j+n)%n;
      let offset=i-index;
      if (n>=3) offset-=n*Math.round(offset/n);
      const distance=Math.abs(offset);
      const side=Math.sign(offset);
      const tilt=ease(distance);
      const depth=Math.max(0,distance-1);
      const d=size*(1-.17*tilt-.038*Math.min(depth,5));
      const pitch=Math.max(.151,w/size*.065);
      // Separate the two faces before swapping their drawing order.
      const shift=size*(Math.min(1,distance)*.66+.06*Math.sin(Math.min(1,distance)*Math.PI)+pitch*depth);
      if (shift>w/2+d*.31) continue;
      const focus=i===Math.round(index);
      const edge=n>=3 ? ease((n/2-distance)*2) : 1;
      const alpha=focus || open>.6 ? edge : 0;
      if (!alpha) continue;
      const b=s.boxes[i],t=focus ? open : 1;
      poses.push({i,distance,alpha,
        x:mix(b.x+b.w/2,cx+side*shift,t),
        y:mix(b.y+b.h/2,cy+(size-d)*.18,t),
        w:mix(b.w,d*(1-.42*tilt),t),
        h:mix(b.h,d,t),
        skew:-side*.14*tilt*t});
    }
    return poses.sort((a,b)=>b.distance-a.distance);
  }

  // Rasterize a sleeve and its reflection once, from the same pixels.
  // Keep a bounded working set even when browsing hundreds of entries.
  function texture(s,i) {
    if (s.cache.has(i)) {
      const hit=s.cache.get(i);
      s.cache.delete(i);
      s.cache.set(i,hit);
      return hit;
    }
    const size=Math.ceil(sleeveSize(s.screen));
    const canvas=document.createElement('canvas');
    const depth=Math.ceil(size*.38);
    canvas.width=size;
    canvas.height=size+depth+2;
    const ctx=canvas.getContext('2d');
    const {img,contain}=s.entries[i];
    ctx.fillStyle=s.bg;
    ctx.fillRect(0,0,size,size);
    if (img?.naturalWidth) {
      const w=img.naturalWidth,h=img.naturalHeight;
      const scale=size/(contain ? Math.max(w,h) : Math.min(w,h));
      ctx.save();
      ctx.beginPath();ctx.rect(0,0,size,size);ctx.clip();
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,(size-w*scale)/2,(size-h*scale)/2,w*scale,h*scale);
      ctx.restore();
    } else {
      ctx.fillStyle='#e6e5dc';ctx.fillRect(0,0,size,size);
      ctx.fillStyle='#a9a18e';ctx.font='bold '+size*.28+'px serif';
      ctx.textAlign='center';ctx.fillText('♪',size/2,size*.6);
    }
    ctx.save();
    ctx.translate(0,canvas.height);
    ctx.scale(1,-1);
    ctx.drawImage(canvas,0,size-depth,size,depth,0,0,size,depth);
    ctx.beginPath();ctx.rect(0,0,size,depth);ctx.clip();
    const fade=ctx.createLinearGradient(0,0,0,depth);
    fade.addColorStop(0,'transparent');
    fade.addColorStop(.5,'rgba(0,0,0,.14)');
    fade.addColorStop(1,'rgba(0,0,0,.54)');
    ctx.globalCompositeOperation='destination-in';
    ctx.fillStyle=fade;
    ctx.fillRect(0,0,size,depth);
    ctx.restore();
    // The nearer reflection masks the one behind it, even over dark art.
    ctx.globalCompositeOperation='destination-over';
    ctx.fillStyle=s.bg;
    ctx.fillRect(0,size,size,depth+2);
    s.cache.set(i,canvas);
    if (s.cache.size>16) {
      const oldest=s.cache.keys().next().value;
      s.cache.get(oldest).width=0;
      s.cache.delete(oldest);
    }
    return canvas;
  }

  function sleeve(ctx,s,p,open) {
    const {x,y,w,h,skew,alpha,i}=p;
    const tex=texture(s,i);
    ctx.save();
    ctx.translate(x,y);
    ctx.transform(1,skew,0,1,0,0);
    ctx.translate(-w/2,-h/2);
    ctx.globalAlpha=alpha;
    if (open===1) ctx.drawImage(tex,0,0,w,h*tex.height/tex.width);
    else {
      // Delay the reflection until the selected sleeve clears the grid.
      ctx.drawImage(tex,0,0,tex.width,tex.width,0,0,w,h);
      const depth=tex.height-tex.width;
      ctx.globalAlpha=alpha*ease((open-.48)/.52);
      ctx.drawImage(tex,0,tex.width,tex.width,depth,0,h,w,h*depth/tex.width);
    }
    if (skew) {
      const shade=ctx.createLinearGradient(0,0,w,0);
      shade.addColorStop(skew>0?0:1,'rgba(0,0,0,.35)');
      shade.addColorStop(skew>0?1:0,'rgba(0,0,0,.06)');
      ctx.globalAlpha=alpha*open*ease(p.distance);
      ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    }
    ctx.restore();
  }
  function caption(ctx,s,index,open) {
    const {x,y,w,h}=s.screen;
    const {name,artist,rank}=s.entries[Math.round(index)];
    const size=Math.min(w*.060,h*.065);
    const cx=x+w/2;
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle=s.ink;
    const opacity=ease((open-.58)/.42);
    function line(label,baseline,font,weight,alpha) {
      ctx.globalAlpha=opacity*alpha;
      const fontAt=px=>weight+' '+px+'px "Helvetica Neue",Arial,sans-serif';
      ctx.font=fontAt(font);
      const available=w*.94;
      // Leave room for font hinting and fallback glyphs after resizing.
      const scale=Math.max(.65,Math.min(1,available*.985/Math.max(1,ctx.measureText(label).width)));
      ctx.font=fontAt(font*scale);
      if (ctx.measureText(label).width>available) {
        const chars=Array.from(label);
        let lo=0,hi=chars.length;
        while (hi-lo>1) {
          const mid=(hi+lo)>>1;
          if (ctx.measureText(chars.slice(0,mid).join('')+'…').width<=available) lo=mid;
          else hi=mid;
        }
        label=chars.slice(0,lo).join('')+'…';
      }
      ctx.fillText(label,cx,y+h*baseline);
    }
    const baseline=s.player==='classic' ? .754 : .819;
    const title=(rank && s.player!=='desktop' ? rank+'   ' : '')+name;
    ctx.font='700 '+size*.82+'px "Helvetica Neue",Arial,sans-serif';
    if (ctx.measureText(title).width>w*.94) {
      // Keep the artist on a fixed baseline and split long titles near
      // their visual midpoint. Avoid splitting a word when possible.
      const chars=Array.from(title),middle=Math.floor(chars.length/2);
      let split=middle;
      for (let i=0;i<middle/2;i++) {
        if (chars[middle+i]===' ') {split=middle+i;break}
        if (chars[middle-i]===' ') {split=middle-i;break}
      }
      line(chars.slice(0,split).join('').trim(),baseline-.028,size*.79,700,1);
      line(chars.slice(split).join('').trim(),baseline+.032,size*.79,700,1);
    } else line(title,baseline,size,700,1);
    line(artist,baseline+.09,size*.80,600,.85);
  }
  function draw(ctx,s,t) {
    const {index,open}=s.manual || timeline(s,t*s.duration);
    s.view={index,open};
    if (open===0) return;
    const {x,y,w,h}=s.field;
    ctx.save();
    ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
    // Restore the surface under the moving sleeve before dimming the menu.
    // Pocket's right pane has its own diagonal gradient, not a white tile.
    if (open<.60) {
      const b=s.boxes[Math.round(index)];
      if(s.pane){
        const p=s.pane,offset=(p.w-p.h)/4;
        const paper=ctx.createLinearGradient(p.x+offset,p.y-offset,p.x+p.w-offset,p.y+p.h+offset);
        paper.addColorStop(0,'#dbdce0');
        paper.addColorStop(1,'#fff');
        ctx.fillStyle=paper;
        ctx.fillRect(p.x,p.y,p.w,p.h);
      }else{
        ctx.fillStyle=s.player==='classic' ? '#000' : '#fff';
        const margin=b.w*.075;
        ctx.fillRect(b.x-margin,b.y-margin,b.w+2*margin,b.h+2*margin);
      }
    }
    ctx.fillStyle=s.bg;
    ctx.globalAlpha=ease(open/.60);
    ctx.fillRect(x,y,w,h);
    const poses=geometry(s,index,open);
    s.view.poses=poses;
    const focus=Math.round(index);
    // Fade the composed stack as one layer so overlapping neighbours
    // never become translucent windows onto one another.
    for (const pose of poses) if (pose.i!==focus) sleeve(ctx,s,pose,1);
    if (open>.60 && open<1) {
      ctx.globalAlpha=1-ease((open-.6)/.40);
      ctx.fillRect(x,y,w,h);
    }
    const front=poses.find(p=>p.i===focus);
    // The recorded loop lands on the original menu. Blend back to its
    // artwork as the last sleeve docks, without changing live selection.
    if(s.pocket && !s.manual && open<.48 && focus!==s.playback.start-1){
      sleeve(ctx,s,{...front,i:s.playback.start-1},open);
      sleeve(ctx,s,{...front,alpha:ease(open/.48)},open);
    }else sleeve(ctx,s,front,open);
    caption(ctx,s,index,open);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha=ease((open-.56)/.44);
    if(s.player==='desktop') desktop(ctx,s,focus);
    if(s.player==='classic') progress(ctx,s,index);
    ctx.restore();
  }

  function gradient(ctx,y,height,top,bottom){
    const g=ctx.createLinearGradient(0,y,0,y+height);
    g.addColorStop(0,top);g.addColorStop(1,bottom);
    return g;
  }
  function progress(ctx,s,index){
    const {x,y,w,h}=s.field;
    const width=Math.min(w*.7,h*.76),left=x+(w-width)/2;
    const cy=y+h*.925,step=Math.min(w*.022,h*.024);
    s.seek={left,width,cy,step};
    const edge=left+width*index/Math.max(1,s.entries.length-1);
    ctx.fillStyle=gradient(ctx,cy-step/2,step,'#101010','#555');
    ctx.fillRect(left,cy-step/2,width,step);
    ctx.fillStyle=gradient(ctx,cy-step/2,step,'#73e1ff','#1765cf');
    ctx.fillRect(left,cy-step/2,edge-left,step);
    ctx.fillStyle='#f8f8f8';
    ctx.font='bold '+step*1.4+'px Arial';
    ctx.textBaseline='middle';
    ctx.textAlign='right';
    if(s.entries[0].rank)ctx.fillText(Math.round(index)+1,left-step,cy);
    ctx.textAlign='left';ctx.fillText(s.entries.length,left+width+step,cy);
    ctx.translate(edge,cy);ctx.rotate(Math.PI/4);
    ctx.fillRect(-step/2,-step/2,step,step);
  }
  function fit(ctx,value,x,y,width) {
    if(ctx.measureText(value).width>width) {
      const chars=Array.from(value);
      let low=0,high=chars.length;
      while(high-low>1){
        const mid=(low+high)>>1;
        if(ctx.measureText(chars.slice(0,mid).join('')+'…').width<=width) low=mid;
        else high=mid;
      }
      value=chars.slice(0,low).join('')+'…';
    }
    ctx.fillText(value,x,y);
  }
  function desktop(ctx,s,i) {
    const {x,y,w,h}=s.field,top=y+s.screen.h;
    const rows=h/w>.68?8:6;
    const first=Math.max(0,Math.min(i-Math.floor(rows/2),s.entries.length-rows));
    const line=(h-s.screen.h)/(rows+1);
    s.table={top:top+line,line,rows,first};
    ctx.textBaseline='middle';
    ctx.textAlign='left';
    ctx.fillStyle='white';ctx.fillRect(x,top,w,line*(rows+1));
    for(let j=-1;j<rows;j++) {
      const head=j<0,entry=s.entries[first+j];
      if(!head && !entry)break;
      const chosen=!head && first+j===i;
      const cy=top+(j+1)*line;
      ctx.fillStyle=head?gradient(ctx,cy,line,'#fdfdfd','#c7cad0'):
        chosen?gradient(ctx,cy,line,'#5ba2fb','#1161ce'):j%2?'#eaf2fd':'#fff';
      ctx.fillRect(x,cy,w,line+0.5);
      ctx.fillStyle=chosen?'#fff':'#151a24';
      ctx.font=(chosen || head?'bold ':'')+Math.min(line*.57,w*.029)+'px Arial,sans-serif';
      const cells=head?[s.entries[0].rank?'#':'','Name','Artist','Time']:[entry.rank,entry.name,entry.artist,entry.time];
      const stops=[.017,.109,.532,.855,1];
      for(let k=0;k<4;k++)fit(ctx,cells[k],x+stops[k]*w,cy+line*.5,(stops[k+1]-stops[k]-.015)*w);
    }
    if(s.lcd){
      const {x,y,w,h}=s.lcd,entry=s.entries[i];
      ctx.fillStyle=gradient(ctx,y,h,'#c7cdb2','#e3e7cd');
      ctx.fillRect(x+w*.026,y+h*.07,w*.948,h*.86);
      ctx.fillStyle='#303329';ctx.textAlign='center';
      ctx.font='bold '+h*.2+'px Arial';fit(ctx,entry.name,x+w*.5,y+h*.28,w*.88);
      ctx.font=h*.174+'px Arial';fit(ctx,entry.artist,x+w*.5,y+h*.535,w*.88);
      ctx.fillStyle='#9aa084';ctx.fillRect(x+w*.09,y+h*.775,w*.82,h*.06);
      ctx.fillStyle='#464939';ctx.fillRect(x+w*.09,y+h*.775,w*.82*(i+1)/s.entries.length,h*.06);
    }
  }
  function seek(s,x,y) {
    if(!s.seek || !s.view.open) return -1;
    const {left,width,cy,step}=s.seek;
    if(Math.abs(y-cy)>step*2 || x<left-step || x>left+width+step) return -1;
    return Math.round(clamp((x-left)/width)*(s.entries.length-1));
  }
  function hit(s,x,y) {
    const {x:left,y:top,w,h}=s.field;
    if(x<left || x>=left+w || y<top || y>=top+h) return -1;
    if(!s.view.open){
      if(s.pocket){
        if(x<left+w*.53){
          const start=Math.max(0,Math.min(s.playback.start-3,s.entries.length-6));
          const i=start+Math.floor((y-top)*6/h);
          return i<s.entries.length ? i : -1;
        }
        return s.playback.start-1;
      }
      return s.boxes.findIndex(b=>x>=b.x && x<b.x+b.w && y>=b.y && y<b.y+b.h);
    }
    const track=seek(s,x,y);
    if(track>=0) return track;
    if(s.table && y>=s.table.top){
      const row=Math.floor((y-s.table.top)/s.table.line);
      return row<s.table.rows && s.table.first+row<s.entries.length ? s.table.first+row : -1;
    }
    return s.view.poses.slice().reverse().find(p=>
      Math.abs(p.x-x)<=p.w/2 && Math.abs(y-p.y-p.skew*(x-p.x))<=p.h/2)?.i ?? -1;
  }

  return {layout,measure,draw,playback,hit,seek};
})();
