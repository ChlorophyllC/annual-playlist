// A single square coordinate system for the linework, covers and type.
// Place the images themselves without rotating their ancestors: the PNG
// exporter measures their CSS boxes and clips each decoded bitmap separately.
const StudioOrbit = (() => {
  const family = {id:'orbit',label:'Orbit',variants:[
    {id:'01',label:'钟面',cover:'clock',palette:'night',orbit:true,frontRatings:true,motion:true,sequence:{size:12,includeFront:true}},
    {id:'02',label:'椭圆轨道',cover:'ellipse',palette:'paper',orbit:true,frontRatings:true,motion:true,sequence:{size:9,includeFront:true}},
    {id:'03',label:'星座',cover:'stars',palette:'azure',orbit:true,frontRatings:true,motion:true,sequence:{size:8,includeFront:true}}
  ]};
  const rad = Math.PI / 180;
  const polar = (x,y,r,a) => [x+r*Math.cos(a*rad),y+r*Math.sin(a*rad)];
  function shape(parent,tag,attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    if (parent) parent.append(el);
    return el;
  }
  function star(svg,x,y,r) {
    shape(svg,'path',{d:'M-1 0 Q0 0 0 -1 Q0 0 1 0 Q0 0 0 1 Q0 0 -1 0',
      transform:`translate(${x} ${y}) scale(${r})`,stroke:'none',fill:'currentColor'});
  }
  function tickArc(svg,x,y,r,start,sweep) {
    const p = a => polar(x,y,r,a);
    const segments = sweep === 360 ? 180 : 90;
    let d = '';
    for (let i=0; i<segments; i++) {
      const a = start + sweep*i/segments;
      const length = i%15===0 ? 26 : i%5===0 ? 16 : 9;
      d += 'M'+p(a)+'L'+polar(x,y,r-length,a);
    }
    shape(svg,'path',{d,opacity:.72,'stroke-width':1.6});
    if (sweep===360) shape(svg,'circle',{cx:x,cy:y,r:r+12});
    else shape(svg,'path',{d:'M'+p(start)+'A'+r+' '+r+' 0 0 1 '+p(start+sweep)});
  }
  // Each dot is [cx, cy, diameter, labelX, labelY].
  function clock(svg,n) {
    const arc = n <= 5;
    const [x,y,r] = arc ? [151,849,691] : [500,500,376];
    tickArc(svg,x,y,arc?836:481,-90,arc?90:360);
    for (const [u,v] of [[42,42],[958,958],[958,42],[42,958]]) {
      if (arc && u===42 && v===958) continue;
      for (const angle of [0,45,90,135]) {
        shape(svg,'path',{d:'M'+polar(u,v,22,angle)+'L'+polar(u,v,22,angle+180),'stroke-width':3});
      }
    }
    const size = arc ? 234 : Math.min(183, 2170/n-5);
    const dots = Array.from({length:n},(_,i) => {
      const a = -90 + (arc ? 90*i/(n-1) : 360*i/n);
      return [...polar(x,y,r,a),size,...polar(x,y,r-size/2-35,a)];
    });
    return {dots,title:arc ? [18,527,472,397] : [306,321,388,358]};
  }

  function ellipsePoint(t) {
    const turn = -30;
    const u=440*Math.cos(t*rad), v=206*Math.sin(t*rad);
    return [500+u*Math.cos(turn*rad)-v*Math.sin(turn*rad),
            510+u*Math.sin(turn*rad)+v*Math.cos(turn*rad)];
  }

  function ellipseDots(n) {
    const points=Array.from({length:n},(_,i)=>ellipsePoint(-90+i*360/n));
    return points.map(([x,y],i)=>{
      const near = Math.min(...points.map(([u,v],j)=>i===j?Infinity:Math.hypot(x-u,y-v)));
      // Leave the upper left open for type. Offset inward labels on the
      // minor axis so neither the sun nor its dotted halo obscures a rank.
      const target = i && n<6 ? 300 : 216;
      const diameter = Math.min(near-20, 2*Math.min(x,1000-x,y,1000-y)-12, target-i%3*32);
      const a = Math.atan2(510-y,500-x)/rad;
      const offset = Math.hypot(x-500,y-510)-diameter/2 < 130 ? 34 : 0;
      return [x,y,diameter,...polar(x,y,diameter/2+39,a+offset)];
    });
  }

  function ellipse(svg,n) {
    for (const [rx,ry,angle,dash] of [[440,206,-30,'none'],[487,230,-30,'3 7'],[456,111,-43,'none']]) {
      shape(svg,'ellipse',{cx:500,cy:510,rx,ry,transform:'rotate('+angle+' 500 510)',
        'stroke-dasharray':dash,opacity:dash==='none' ? .67 : .95,'stroke-width':1.5});
    }
    star(svg,500,510,35);
    shape(svg,'circle',{cx:500,cy:510,r:52,'stroke-dasharray':'1 6','stroke-width':2});
    for (let i=0; i<4; i++) star(svg,764+62*i,903,32-6*i);
    const dots = ellipseDots(n);
    return {dots,title:[5,8,456,205]};
  }

  function stars(svg,n) {
    // Select the largest points first on a short chart, then restore reading order.
    const map = [[775,150,270],[131,405,171],[439,344,134],[618,531,224],
      [912,463,132],[105,744,144],[385,807,286],[798,845,192]];
    const chosen = [0,6,1,3,7,2,4,5].slice(0,n).sort((a,b)=>a-b);
    const dots = chosen.map(i=>{
      const [x,y,size] = map[i];
      return [x,y,size,x,y+size/2+27];
    });
    const line = (a,b) => shape(svg,'path',{d:'M'+a.slice(0,2)+'L'+b.slice(0,2),opacity:.62,'stroke-width':1.65});
    for (let i=1;i<n;i++) {
      const point=dots[i];
      const distance = p => Math.hypot(p[0]-point[0],p[1]-point[1]);
      line(point,dots.slice(0,i).reduce((a,b)=>distance(a)<distance(b)?a:b));
    }
    for (const [x,y,r] of [[960,65,22],[302,575,34],[688,732,15],[72,927,23],[901,661,23],[563,245,14]]) {
      const nearest = dots.reduce((a,b)=>Math.hypot(a[0]-x,a[1]-y)<Math.hypot(b[0]-x,b[1]-y)?a:b);
      line([x,y],nearest);
      star(svg,x,y,r);
    }
    // Fixed sky so thumbnails, poster edits and downloads keep the same pinpoints.
    for (let i=1; i<=96; i++) {
      const x = (i*839)%983+8, y = (i*i*31)%979+10;
      if (x<565 && y<257) continue;
      shape(svg,'circle',{cx:x,cy:y,r:i%3+1,stroke:'none',fill:'currentColor',opacity:.46});
    }
    return {dots,title:[4,20,555,212]};
  }

  function solo(svg) {
    tickArc(svg,500,340,313,-90,360);
    star(svg,114,340,35);
    star(svg,886,340,35);
    return {dots:[[500,340,510,500,620]],title:[242,697,516,295]};
  }

  function place(node,x,y,w,h) {
    Object.assign(node.style,{left:x/10+'%',top:y/10+'%',width:w/10+'%',height:h/10+'%'});
  }

  function compose({poster,grid,range,variant,text,state}) {
    const cards=[...grid.children], n=cards.length;
    const stage=text('div','orbit-stage','');
    const field=text('div','orbit-field','');
    const dial=text('div','orbit-dial','');
    const list=text('div','orbit-list','');
    const title=text('div','orbit-title','');
    const svg=shape(null,'svg',{viewBox:'0 0 1000 1000',fill:'none',stroke:'currentColor','aria-hidden':'true'});
    const layout=n===1 ? solo(svg) : ({clock,ellipse,stars})[variant.cover](svg,n);
    poster.classList.add('studio-orbit');
    if (n<=5) stage.classList.add('orbit-short');
    if (n===1) stage.classList.add('orbit-solo');
    grid.replaceWith(stage);
    stage.append(field,list);
    field.append(dial);
    dial.append(svg,grid,title);
    place(title,...layout.title);
    if (range) {
      const fit = () => {
        const width=Array.from(range.textContent).reduce((v,c)=>v+(/[0-9 ]/.test(c) ? .56 : 1),0);
        range.style.setProperty('--units', Math.max(1,width));
      };
      fit();
      range.addEventListener('input',fit);
      title.append(range);
    }
    const columns = state.ratio==='wide' || n<=5 ? 1 : 2;
    list.style.setProperty('--lines',Math.ceil(n/columns));
    list.style.setProperty('--cols',columns);
    cards.forEach((card,i)=>{
      const [x,y,size,u,v] = layout.dots[i];
      place(card,x-size/2,y-size/2,size,size);
      card.querySelector('.poster-cover').classList.add('round-cover');
      const caption = card.querySelector('.poster-caption');
      const rank = caption.querySelector('.poster-rank');
      if (rank) {
        const label=text('span','orbit-rank',rank.textContent);
        label.setAttribute('aria-hidden','true');
        rank.addEventListener('input',()=>{ label.textContent=rank.textContent; });
        place(label,u-31,v-16,62,32);
        dial.append(label);
      }
      list.append(caption);
    });
    return title;
  }
  return {family,compose,ellipsePoint};
})();
