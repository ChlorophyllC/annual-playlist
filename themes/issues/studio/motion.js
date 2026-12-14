// Studio: one cycle, sampled by both the preview and the video recorder.
// All rectangles refer to the actual fitted front page at the recording size.
const StudioMotion = (() => {
  const tau=2*Math.PI;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>clamp(x)**2*(3-2*clamp(x));
  function measure(poster,origin) {
    const all=selector=>[...poster.querySelectorAll(selector)];
    const box=node=>{
      const b=node.getBoundingClientRect();
      const x=Math.round(b.left-origin.left), y=Math.round(b.top-origin.top);
      return {x,y,w:Math.round(b.right-origin.left)-x,h:Math.round(b.bottom-origin.top)-y};
    };
    const css=getComputedStyle(poster);
    const kind=poster.dataset.cover;
    const nodes=all('.poster-cover');
    const scene={
      studio:true,kind,parts:nodes,boxes:nodes.map(box),
      bg:css.getPropertyValue('--issue-bg').trim(),
      spot:css.getPropertyValue('--custom-accent').trim() || css.getPropertyValue('--issue-line').trim()
    };
    if (kind==='verse') {
      scene.parts=all('.poster-item');
      scene.boxes=scene.parts.map(box);
    }
    if (kind==='brackets') {
      scene.parts=all('.type-group');
      scene.groups=scene.parts.map(group=>{
        const bounds=box(group);
        const items=[...group.querySelectorAll('.poster-item')].map(box);
        const start=items[0].x, end=items.at(-1).x+items.at(-1).w;
        const refs=[...group.querySelectorAll('.type-ref')].map(box);
        const bottom=Math.max(bounds.y+bounds.h,...refs.map(r=>r.y+r.h));
        return {x:bounds.x,y:bounds.y,h:bottom-bounds.y,right:bounds.x+bounds.w,start,end};
      });
    }
    const dial=poster.querySelector('.orbit-dial');
    if (dial) {
      scene.dial=box(dial);
      if (nodes.length===1) scene.kind='clock';
      if (scene.kind==='ellipse') {
        const ranks=all('.orbit-rank');
        scene.ranks=ranks.map(box);
        scene.parts=nodes.concat(ranks);
      }
      if (scene.kind==='stars') {
        scene.lines=all('.orbit-dial>svg path[opacity]').map(path=>[
          path.getPointAtLength(0),path.getPointAtLength(path.getTotalLength())
        ]);
      }
    }
    return scene;
  }

  function stamp(ctx,sheet,b,dx=0,dy=0,scale=1) {
    if (scale<=0) return;
    ctx.drawImage(sheet,b.x,b.y,b.w,b.h,b.x+dx+b.w*(1-scale)/2,b.y+dy+b.h*(1-scale)/2,b.w*scale,b.h*scale);
  }
  // Adjacent circles can overlap in their rectangular sprite bounds.
  // Clip every moving crop, so the corners never pick up other covers.
  function disc(ctx,s,b,cx,cy,d) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx,cy,d/2,0,tau);
    ctx.clip();
    ctx.drawImage(s.sheet,b.x,b.y,b.w,b.h,cx-d/2,cy-d/2,d,d);
    ctx.restore();
  }
  function clip(ctx,b) {
    ctx.beginPath();
    ctx.rect(b.x,b.y,b.w,b.h);
    ctx.clip();
  }
  function arc(ctx,x,y,r,a=0,b=tau) {
    ctx.beginPath();
    ctx.arc(x,y,r,a,b);
    ctx.stroke();
  }
  function dot(ctx,x,y,r) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    ctx.fill();
  }

  // Flip to a printed disc, then back. Each turn exposes the new top
  // half before the hinged leaf falls over the old lower half.
  function flip(ctx,s,b,a) {
    const {x,y,w,h}=b;
    if (!a || a===1) return stamp(ctx,s.sheet,b);
    const back=a>=.5;
    const turn=Math.cos(Math.PI*ease(a*2%1));
    const mid=y+h/2;
    function half(disc,upper,scale=1) {
      ctx.save();
      ctx.translate(0,mid);
      ctx.scale(1,scale);
      ctx.translate(0,-mid);
      clip(ctx,{x,y:upper ? y : mid,w,h:h/2});
      if (disc) {
        ctx.fillStyle=s.spot;
        ctx.fillRect(x,y,w,h);
        ctx.fillStyle=s.bg;
        dot(ctx,x+w/2,mid,h*.115);
        // Safari can paint stroked circles outside the transformed half-page
        // clip. Fill annuli with the same centreline and stroke width instead.
        const halfWidth=w*.009/2;
        for (const r of [.30,.34,.38]) {
          ctx.beginPath();
          ctx.arc(x+w/2,mid,h*r+halfWidth,0,tau);
          ctx.arc(x+w/2,mid,h*r-halfWidth,0,tau,true);
          ctx.fill('evenodd');
        }
        ctx.fillStyle=s.spot;
        dot(ctx,x+w/2,mid,h*.025);
      } else stamp(ctx,s.sheet,b);
      ctx.globalAlpha=.36*(1-scale);
      ctx.fillStyle='#000';
      ctx.fillRect(x,y,w,h);
      ctx.restore();
    }
    half(!back,true);
    half(back,false);
    if (Math.abs(turn)>.002) half(turn>0 ? back : !back,turn>0,Math.abs(turn));
    ctx.globalAlpha=.32*(1-Math.abs(turn));
    ctx.fillStyle='#000';
    ctx.fillRect(x,mid,w,h*.008);
  }

  // A travelling exposure, a split-flap calendar and a staircase of shutters.
  function gallery(ctx,s,t) {
    s.boxes.forEach((b,i)=>{
      const {x,y,w,h}=b;
      const delay=i/Math.max(1,s.boxes.length-1);
      const a=clamp((t-.045-.55*delay)/.36);
      const sign=i%2 ? -1 : 1;
      ctx.save();
      clip(ctx,b);
      if (s.kind==='wall') {
        // Start on the print. Fade to a pale proof, then develop the
        // colour behind the scan and leave each finished exposure intact.
        stamp(ctx,s.sheet,b);
        const scan=clamp((t-.13-.54*delay)/.27);
        const pos=y+h*scan;
        if (scan<1) {
          clip(ctx,{x,y:pos,w,h:y+h-pos});
          const proof=ease(t/.12);
          ctx.globalCompositeOperation='saturation';
          ctx.globalAlpha=proof;
          ctx.fillStyle='#888';
          ctx.fillRect(x,y,w,h);
          ctx.globalCompositeOperation='source-over';
          ctx.globalAlpha=proof*.54;
          ctx.fillStyle=s.bg;
          ctx.fillRect(x,y,w,h);
          ctx.globalAlpha=Math.min(1,scan*12,(1-scan)*12);
          ctx.fillStyle=s.spot;
          ctx.fillRect(x,pos,w,Math.max(1,h*.012));
        }
      } else if (s.kind==='calendar') {
        flip(ctx,s,b,a);
      } else {
        ctx.fillStyle=s.spot;
        ctx.fillRect(x,y,w,h);
        const shift=(ease(a)*(1.18))*sign;
        const move=d=>stamp(ctx,s.sheet,b,i%2 ? d*w : 0,i%2 ? 0 : d*h);
        move(shift);
        move(shift-1.18*sign);
      }
      ctx.restore();
    });
  }

  function clock(ctx,s,t) {
    const n=s.boxes.length;
    const quarter=n>1 && n<=5;
    const cx=quarter ? 151 : 500, cy=n===1 ? 340 : quarter ? 849 : 500;
    const radius=n===1 ? 313 : quarter ? 836 : 481;
    // Centre each beat on its tick, with half a beat of lead-in and
    // run-out. A short arc sweeps once and resets while invisible.
    const step=quarter ? (tau/4)/(n-1) : tau/n;
    const cursor=t*n-.5;
    const angle=cursor*step-tau/4;
    const fade=ease(Math.min(t,1-t)*n*3);
    ctx.save();
    ctx.translate(s.dial.x,s.dial.y);
    ctx.scale(s.dial.w/1000,s.dial.w/1000);
    ctx.strokeStyle=ctx.fillStyle=s.spot;
    ctx.lineWidth=9;
    ctx.globalAlpha=fade;
    const end=quarter ? Math.max(-tau/4,Math.min(0,angle)) : angle;
    arc(ctx,cx,cy,radius-4,quarter ? Math.max(-tau/4,end-.22) : end-.22,end);
    ctx.translate(cx,cy);
    ctx.rotate(end);
    ctx.fillRect(radius-42,-4,48,8);
    dot(ctx,radius-45,0,9);
    ctx.restore();
    s.boxes.forEach((b,i)=>{
      const cx=b.x+b.w/2, cy=b.y+b.h/2;
      const beat=ease(1-2*Math.abs(cursor-i));
      if (beat>0) {
        ctx.save();
        ctx.strokeStyle=s.spot;
        ctx.lineWidth=Math.max(1,b.w*.022);
        ctx.globalAlpha=beat;
        arc(ctx,cx,cy,b.w*.486);
        ctx.restore();
      }
      disc(ctx,s,b,cx,cy,b.w*(1-.105*beat));
    });
  }

  function ellipse(ctx,s,t) {
    const dial=s.dial, unit=dial.w/1000;
    // Settle into a single safe diameter before departure. The smallest
    // chord occurs across the minor axis. 140 also clears the title.
    const n=s.boxes.length;
    const travel=Math.min(140,412*Math.sin(Math.PI/n)-20);
    const moving=ease(Math.min(t,1-t)/.105);
    const run=clamp((t-.105)/.79);
    // Ease only the first and last sixth to keep the middle readable.
    const progress=run<1/6 ? 3.6*run*run : run>5/6 ? 1-3.6*(1-run)**2 : 1.2*run-.1;
    s.boxes.forEach((b,i)=>{
      const [x,y]=StudioOrbit.ellipsePoint(-90+360*(i/n+progress));
      const cx=dial.x+x*unit, cy=dial.y+y*unit;
      const d=b.w+(travel*unit-b.w)*moving;
      disc(ctx,s,b,cx,cy,d);
      const label=s.ranks[i];
      if (!label) return;
      const a=Math.atan2(510-y,500-x);
      const u=cx+Math.cos(a)*d*.34, v=cy+Math.sin(a)*d*.34;
      stamp(ctx,s.sheet,label,(u-label.x-label.w/2)*moving,(v-label.y-label.h/2)*moving);
    });
  }

  function stars(ctx,s,t) {
    ctx.save();
    ctx.translate(s.dial.x,s.dial.y);
    ctx.scale(s.dial.w/1000,s.dial.w/1000);
    ctx.strokeStyle=ctx.fillStyle=s.spot;
    s.lines.forEach(([a,b],i)=>{
      const f=(2*t+i*.381966)%1;
      const dx=b.x-a.x, dy=b.y-a.y;
      ctx.globalAlpha=Math.sin(Math.PI*f)**2*Math.min(1,15*Math.sin(Math.PI*t)**2);
      ctx.lineWidth=3;
      ctx.beginPath();
      ctx.moveTo(a.x+dx*Math.max(0,f-.22),a.y+dy*Math.max(0,f-.22));
      ctx.lineTo(a.x+dx*f,a.y+dy*f);
      ctx.stroke();
      dot(ctx,a.x+dx*f,a.y+dy*f,6);
    });
    ctx.restore();
    s.boxes.forEach((b,i)=>{
      const a=clamp((t-.04-i*.54/s.boxes.length)/.35);
      const flash=Math.sin(Math.PI*a)**2;
      ctx.strokeStyle=s.spot;
      ctx.lineWidth=2;
      if (flash>.005) {
        ctx.globalAlpha=flash;
        arc(ctx,b.x+b.w/2,b.y+b.h/2,b.w*(.37+.15*a));
        ctx.globalAlpha=1;
      }
      disc(ctx,s,b,b.x+b.w/2,b.y+b.h/2,b.w*(1-.24*flash));
    });
  }

  function brackets(ctx,s,t) {
    for (const [i,g] of s.groups.entries()) {
      const {x,y,h,right,start,end}=g;
      const a=clamp((t-.06-i*.19)/.52);
      const close=Math.sin(Math.PI*a)**4;
      const shift=Math.round(close*(end-start)*.415);
      ctx.drawImage(s.sheet,x,y,start-x,h,x+shift,y,start-x,h);
      ctx.drawImage(s.sheet,end,y,right-end,h,end-shift,y,right-end,h);
      ctx.save();
      const run={x:start,y,w:end-start,h};
      clip(ctx,{...run,x:start+shift,w:end-start-2*shift});
      stamp(ctx,s.sheet,run,0,0,1-.83*close);
      ctx.restore();
    }
  }

  function type(ctx,s,t) {
    if (s.kind==='brackets') return brackets(ctx,s,t);
    s.boxes.forEach((b,i)=>{
      const f=i/Math.max(1,s.boxes.length-1);
      if (s.kind==='digits') {
        const a=clamp((t-.04-f*.47)/.45);
        const open=1-ease(a*2.8)+ease((a-.48)*1.93);
        stamp(ctx,s.sheet,b,0,0,open);
      } else {
        const a=clamp((t-.05-f*.48)/.42);
        const move=ease(a)*b.w*(i%2 ? -1 : 1);
        ctx.save();
        clip(ctx,b);
        stamp(ctx,s.sheet,b,move);
        stamp(ctx,s.sheet,b,move-b.w*(i%2 ? -1 : 1));
        ctx.restore();
      }
    });
  }

  function draw(ctx,scene,t) {
    ctx.save();
    if (t<=.001 || t>=.999) ctx.drawImage(scene.sheet,0,0);
    else if (scene.kind==='clock') clock(ctx,scene,t);
    else if (scene.kind==='ellipse') ellipse(ctx,scene,t);
    else if (scene.kind==='stars') stars(ctx,scene,t);
    else if (scene.groups || scene.kind==='digits' || scene.kind==='verse') type(ctx,scene,t);
    else gallery(ctx,scene,t);
    ctx.restore();
  }
  return {measure,draw};
})();
