// Use the same layout and decoded sleeves as the still export. A scene may
// override the four-second loop without changing the shared playback clock.
const IssueMotion = (() => {
  const tau = 2*Math.PI;
  const duration = 4;
  const mime = window.MediaRecorder && HTMLCanvasElement.prototype.captureStream &&
    ['video/mp4;codecs=avc1.420028','video/mp4;codecs=avc1.640028','video/webm;codecs=vp9','video/webm']
      .find(type=>MediaRecorder.isTypeSupported(type));
  const extension = mime && mime.startsWith('video/mp4') ? 'mp4' : 'webm';
  const button = document.getElementById('motion-export');
  const previewButton = document.getElementById('motion-preview');
  if (!mime) {
    button.disabled = true;
    document.getElementById('motion-hint').textContent = '当前浏览器无法录制视频，仍可正常导出图片。';
  } else button.textContent = '导出封面短视频 · ' + extension.toUpperCase() + ' ↓';

  function measure(root, origin, paintCover) {
    const poster = root.querySelector('.issue-front');
    if (poster.dataset.cover==='flow') return PlaybackFlow.measure(poster,origin);
    if (poster.classList.contains('poster--studio')) return StudioMotion.measure(poster,origin);
    const css = getComputedStyle(poster);
    const color = name=>css.getPropertyValue('--issue-'+name).trim();
    if (poster.classList.contains('issue-tape')) {
      const stage = poster.querySelector('.tape-stage').getBoundingClientRect();
      const boxes = selector => [...poster.querySelectorAll(selector)].map(node=>{
        const r = node.getBoundingClientRect();
        const x = Math.round(r.left-origin.left), y = Math.round(r.top-origin.top);
        return {x,y,w:Math.round(r.right-origin.left)-x,h:Math.round(r.bottom-origin.top)-y};
      });
      return {
        tape:true, top:Math.round(stage.top-origin.top), height:Math.round(stage.height),
        bg:color('bg'), columns:Number(css.getPropertyValue('--columns')),
        sleeves:boxes('.poster-cover'), letters:boxes('.tape-headline rect')
      };
    }
    const grid = poster.querySelector('.poster-grid').getBoundingClientRect();
    const circle = poster.querySelector('.issue-disc').getBoundingClientRect();
    const panel = poster.querySelector('.issue-panel').getBoundingClientRect();
    // Replace only the static instruments. The printed dot / groove texture
    // and the page header and footer still come from the shared rasterizer.
    poster.querySelector('.issue-art').style.visibility = 'hidden';
    return {
      paintCover, waveWidth:origin.right-circle.left, waveBottom:panel.top-origin.top,
      margin:Math.min(grid.left-origin.left,origin.right-grid.right),
      bg:color('bg'), line:color('line'), ink:color('ink'),
      disc:{x:circle.left-origin.left+circle.width/2, y:circle.top-origin.top+circle.height/2, radius:circle.width/2}
    };
  }

  function instruments(ctx, scene, time) {
    const {top,height,margin,bg,line,ink} = scene;
    const phase = tau*time/duration;
    const unit = Math.max(2,Math.round(ctx.canvas.width/420));
    const step = unit*4;
    const radius = Math.min(margin*.81, height*.17);
    // Mirror the instruments about the centre. Stay inside measured margins
    // even with a partial grid or a custom logo.
    for (let side=0; side<2; side++) {
      ctx.save();
      ctx.translate(side ? ctx.canvas.width : 0, side ? top+height : top);
      if (side) ctx.rotate(Math.PI);
      const t = phase + side*1.1;
      ctx.beginPath();
      ctx.rect(0,0,Math.floor(margin),height);
      // The open column above the headline gives the right wave more room.
      const extent = side ? scene.waveWidth : margin;
      if (side) ctx.rect(0,top+height-scene.waveBottom,extent,scene.waveBottom-top);
      ctx.clip();
      // A stepped amplitude envelope travelling along the edge of the sheet.
      for (let i=0; i*step<height*.52; i++) {
        const pulse = Math.sin(i*.44-3*t)*.23 + Math.cos(i*.22+2*t)*.18
          + Math.sin(i*1.31-t*4)*.10;
        const level = (.54+pulse) * (1-(i*step/(height*.52))**3);
        const width = Math.round(extent*level/unit)*unit;
        const y = height-(i+1)*step;
        ctx.fillStyle = line;
        ctx.fillRect(0,y,width,step);
        ctx.fillStyle = bg;
        for (let x=unit; x<width-unit; x+=step) ctx.fillRect(x,y+unit,unit,unit);
      }
      ctx.fillStyle=ink;
      ctx.fillRect(0,height*.48,margin,1);
      for (let x=0; x<margin; x+=unit*2) ctx.fillRect(x,height*.48-unit,1,unit*2);

      // A stereo phase scope. Vary the phase lag and a small third harmonic
      // smoothly, with integer cycles so the final frame leads into the first.
      ctx.translate(margin*.69,height*.23);
      ctx.lineWidth=unit*.65;
      ctx.strokeStyle=line;
      ctx.fillStyle=bg;
      ctx.beginPath();
      ctx.arc(0,0,radius,0,tau);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-radius,0); ctx.lineTo(radius,0);
      ctx.moveTo(0,-radius); ctx.lineTo(0,radius);
      ctx.lineWidth=1;
      ctx.stroke();
      for (let i=0; i<48; i++) {
        const a = i*tau/48 + t;
        const r = radius*(1.06 + .06*Math.sin(3*a-2*t) + .04*Math.cos(7*a+t));
        ctx.fillStyle=line;
        ctx.fillRect(Math.cos(a)*r-unit/2,Math.sin(a)*r-unit/2,unit,unit);
      }
      ctx.beginPath();
      const lag = Math.PI/2 + 1.22*Math.sin(2*t);
      for (let i=0; i<=96; i++) {
        const a = tau*i/96;
        const x = Math.sin(a)+.18*Math.sin(3*a+t);
        const y = Math.sin(a+lag)+.18*Math.cos(3*a-t);
        ctx.lineTo(x*radius*.61,y*radius*.61);
      }
      ctx.closePath();
      ctx.fillStyle=line;
      ctx.fill();
      ctx.strokeStyle=ink;
      ctx.lineWidth=unit*.85;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawTape(ctx, still, scene, time) {
    const {width} = ctx.canvas;
    const phase = tau*time/duration;
    // One complete turn per lane. Ease in and out of the join.
    const progress = (phase - Math.sin(phase))/tau;
    ctx.fillStyle = scene.bg;
    ctx.fillRect(0,scene.top,width,scene.height);
    scene.sleeves.forEach(({x,y,w,h},i)=>{
      const row = Math.floor(i/scene.columns);
      const travel = progress + Math.sin(progress*tau*2 + row)*.035 - Math.sin(row)*.035;
      const left = Math.round(x + width * travel * (row%2 ? -1 : 1));
      const start = (left%width + width)%width;
      ctx.drawImage(still,x,y,w,h,start,y,w,h);
      if (start+w>width) ctx.drawImage(still,x,y,w,h,start-width,y,w,h);
    });
    const pulse = phase*2 - .75*Math.sin(phase*2);
    scene.letters.forEach(({x,y,w,h},i)=>{
      const beat = Math.sin(pulse - i*1.4) - Math.sin(-i*1.4);
      const offset = Math.round(h*.095*beat);
      ctx.drawImage(scene.typeLayer,x,y,w,h,x,y+offset,w,h);
    });
  }

  function draw(ctx, still, tiles, scene, overlay, time) {
    // Publish a complete player frame with one blit. The preview and the
    // capture stream never see intermediate wall, mask or sleeve draws.
    if (scene.kind==='flow') {
      const frame=scene.frame;
      frame.drawImage(still,0,0);
      PlaybackFlow.draw(frame,scene,time/scene.duration);
      if (overlay) frame.drawImage(overlay,0,0);
      ctx.drawImage(frame.canvas,0,0);
      return;
    }
    ctx.drawImage(still,0,0);
    if (scene.studio) {
      StudioMotion.draw(ctx,scene,time/(scene.duration || duration));
      if (overlay) ctx.drawImage(overlay,0,0);
      return;
    }
    if (scene.tape) {
      drawTape(ctx,still,scene,time);
      ctx.drawImage(overlay,0,0);
      return;
    }
    instruments(ctx,scene,time);
    const {disc,top,height:stageHeight} = scene;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,top,ctx.canvas.width,stageHeight);
    ctx.clip();
    const step = Math.floor(time);
    const offset = [0,1,2,1,0];
    if (tiles.length>1) tiles.forEach(({x,y,width,height},i)=>{
      const phase = Math.min(1, Math.max(0,(time-step-.065-(i%5)*.066)/.51));
      const ease = phase*phase*(3-2*phase);
      const a = tiles[(i+offset[step])%tiles.length];
      const b = tiles[(i+offset[step+1])%tiles.length];
      const sign = i%2 ? -1 : 1;
      ctx.save();
      ctx.translate(x-width/2,y-height/2);
      ctx.beginPath(); ctx.rect(0,0,width,height); ctx.clip();
      function slide(tile, distance) {
        // The still has cropped sleeves at both edges. Slide the decoded
        // original so no fragment of the masthead travels with the artwork.
        scene.paintCover(ctx,{...tile,width,height,x:width/2,y:height/2+Math.round(distance*height*sign)});
      }
      slide(a,-ease);
      if (ease) slide(b,1-ease);
      ctx.restore();
    });
    if (disc) {
      ctx.save();
      ctx.translate(disc.x,disc.y);
      ctx.beginPath(); ctx.arc(0,0,disc.radius,0,Math.PI*2); ctx.clip();
      ctx.rotate(time*Math.PI);
      ctx.drawImage(still,-disc.x,-disc.y);
      ctx.restore();
    }
    ctx.restore();
    if (overlay) ctx.drawImage(overlay,0,0);
  }

  // The preview uses the same clock and compositing code without recording.
  async function preview(still,tiles,scene,overlay) {
    const dialog=document.getElementById('motion-dialog');
    const pause=document.getElementById('motion-pause');
    const canvas=dialog.querySelector('canvas');
    canvas.width=still.width; canvas.height=still.height;
    const ctx=canvas.getContext('2d',{alpha:false});
    const seconds=scene.duration || duration;
    canvas.setAttribute('aria-label',seconds+' 秒循环封面预览');
    let frame, start=performance.now(), pausedAt=null;
    pause.textContent='暂停';
    try {
      await new Promise((resolve,reject)=>{
        function paint() {
          draw(ctx,still,tiles,scene,overlay,((performance.now()-start)/1000)%seconds);
        }
        function tick() {
          try {
            paint();
            frame=requestAnimationFrame(tick);
          } catch (error) { reject(error); }
        }
        pause.onclick=()=>{
          if (pausedAt===null) {
            pausedAt=performance.now();
            cancelAnimationFrame(frame);
            pause.textContent='继续';
          } else {
            start+=performance.now()-pausedAt;
            pausedAt=null;
            pause.textContent='暂停';
            tick();
          }
        };
        dialog.onclose=resolve;
        dialog.showModal();
        tick();
      });
    } finally {
      cancelAnimationFrame(frame);
      dialog.onclose=pause.onclick=null;
      if (dialog.open) dialog.close();
      canvas.width=canvas.height=0;
    }
  }

  async function record(still, tiles, scene, overlay) {
    if (!mime) throw new Error('浏览器不支持视频录制');
    const seconds=scene.duration || duration;
    const video = document.createElement('canvas');
    video.width=still.width; video.height=still.height;
    const ctx=video.getContext('2d',{alpha:false});
    const stream=video.captureStream(30);
    let recorder, frame, onVisibility;
    try {
      recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:12000000});
      return await new Promise((resolve,reject)=>{
        const chunks=[];
        recorder.ondataavailable = e=>{ if (e.data.size) chunks.push(e.data); };
        recorder.onerror = e=>reject(e.error || new Error('视频编码失败'));
        recorder.onstop = ()=>chunks.length ? resolve(new Blob(chunks,{type:mime})) : reject(new Error('未录制到画面'));
        onVisibility = ()=>{
          if (document.hidden) reject(new Error('录制已中断，请保持页面可见后重试'));
        };
        document.addEventListener('visibilitychange',onVisibility);
        if (document.hidden) return onVisibility();
        const start=performance.now();
        function tick() {
          try {
            const t=(performance.now()-start)/1000;
            if (t>=seconds) { recorder.stop(); return; }
            draw(ctx,still,tiles,scene,overlay,t);
            setBusy(button,`正在录制 · ${Math.floor(t*100/seconds)}%`);
            frame=requestAnimationFrame(tick);
          } catch(error) { reject(error); }
        }
        recorder.start();
        tick();
      });
    } finally {
      document.removeEventListener('visibilitychange',onVisibility);
      cancelAnimationFrame(frame);
      if (recorder && recorder.state!=='inactive') recorder.stop();
      stream.getTracks().forEach(track=>track.stop());
      video.width=video.height=0;
    }
  }
  return {measure, record, preview, extension, button, previewButton};
})();
