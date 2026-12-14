"""Compare Studio video frames against the real print, including mobile preview."""
from base64 import b64encode, b64decode
from io import BytesIO
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from browser_config import browsers


def sleeve(color):
    raw = BytesIO()
    Image.new('RGB', (80, 80), color).save(raw, 'PNG')
    return 'data:image/png;base64,' + b64encode(raw.getvalue()).decode()


def difference(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


# Decode the downloaded recording inside Chrome. Sample several moments since
# the calendar, the clock and the staircase have different peak motion times.
frames = """async video=>{
  const canvas=document.createElement('canvas');
  canvas.width=video.videoWidth/4; canvas.height=video.videoHeight/4;
  const ctx=canvas.getContext('2d');
  let first;
  const result=[];
  for(const t of [.01,.84,1.57,2.12,2.86,video.duration-.05]){
    const ready=new Promise(resolve=>video.onseeked=resolve);
    video.currentTime=t;
    await ready;
    if (!first) {
      // Resample both sharp type and cover edges with the same filter as
      // the reference print. Canvas video downsampling varies by GPU.
      const native=document.createElement('canvas');
      native.width=video.videoWidth;
      native.height=video.videoHeight;
      native.getContext('2d').drawImage(video,0,0);
      first=native.toDataURL().split(',')[1];
    }
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    result.push(canvas.toDataURL().split(',')[1]);
  }
  return [video.duration,first,result];
}"""


def setup(page, errors):
    page.set_default_timeout(10000)
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    page.route('https://**',lambda r:r.abort())
    page.route('**/api/cover?*',lambda r:r.abort())
    page.goto('http://127.0.0.1:8000/dist/')
    page.click('#welcome-demo')
    page.wait_for_selector('.poster-item')
    page.evaluate("""async covers=>{
      const project=getProjectState();
      project.playlist.items=project.playlist.items.map((t,i)=>({
        ...t, album:{...t.album, cover:covers[i%covers.length]}
      }));
      await loadProjectState(project);
    }""",[sleeve(c) for c in ['#ef8333','#27253f','#327478','#99003e']])
    page.click('#tab-theme')
    page.click('[data-theme=studio]')


def check_timing(page):
    # Exercise exact instants between recorder frames. A deliberately opaque
    # sprite sheet makes leaked corners visible even with a solid test cover.
    page.evaluate("""()=>{
      const surface=()=>Object.assign(document.createElement('canvas'),{width:1000,height:1000});
      const sheet=surface(), ctx=surface().getContext('2d',{willReadFrequently:true});
      const source=sheet.getContext('2d');
      source.fillStyle='#ff0000';
      source.fillRect(0,0,1000,1000);
      const scene={sheet,bg:'#ffffff',spot:'#00ff00',dial:{x:0,y:0,w:1000},ranks:[]};
      const pixel=(x,y)=>ctx.getImageData(x,y,1,1).data;
      const draw=t=>{
        ctx.clearRect(0,0,1000,1000);
        StudioMotion.draw(ctx,scene,t);
      };
      scene.kind='clock';
      scene.boxes=Array.from({length:12},(_,i)=>({x:180+(i%4)*160,y:220+Math.floor(i/4)*180,w:120,h:120}));
      for(let i=0;i<12;i++){
        draw((i+.5)/12);
        scene.boxes.forEach(({x,y},j)=>{
          if(pixel(x+8,y+8)[3]) throw Error('square corner in clock');
          const green=pixel(x+60,y+2)[1];
          if((green>100)!==(i===j)) throw Error('clock highlight '+i+' / '+j);
        });
      }
      scene.kind='wall';
      scene.boxes=[{x:0,y:0,w:100,h:100}];
      draw(.265);
      if(pixel(50,20)[1]>5 || pixel(50,80)[1]<100) throw Error('scan left no exposure change');
      // During the return turn the lower leaf still carries grooves, but
      // none should cross the hinge onto the exposed red sleeve (Safari).
      scene.kind='calendar';
      scene.boxes=[{x:42,y:378,w:223,h:223}];
      draw(.045+.36*.75);
      const top=ctx.getImageData(42,378,223,110).data;
      const bottom=ctx.getImageData(42,492,223,109).data;
      const white=(value,i)=>i%4===2 && value>128;
      if (top.some(white) || !bottom.some(white))
        throw Error('calendar grooves not confined to lower leaf');
      draw(.045+.36*.25);
      if (!ctx.getImageData(42,378,223,110).data.some(white) ||
          ctx.getImageData(42,492,223,109).data.some(white))
        throw Error('calendar grooves not confined to upper leaf');
      scene.kind='ellipse';
      const widths=[];
      const paint=ctx.drawImage.bind(ctx);
      ctx.drawImage=(...args)=>{widths.push(args[7]);paint(...args)};
      for(let n=2;n<=9;n++){
        scene.boxes=Array.from({length:n},()=>({x:0,y:0,w:200,h:200}));
        widths.length=0;
        for(const t of [.11,.21,.33,.49,.6,.82,.89]) draw(t);
        if(widths.length!==7*n || Math.max(...widths)-Math.min(...widths)>.01)
          throw Error('unstable transit diameter '+n);
      }
    }""")


def check_preview(page):
    page.click('#tab-theme')
    assert page.locator('#panel-export #motion-preview').count()==0
    page.click('#motion-preview')
    canvas=page.locator('#motion-dialog[open] canvas')
    canvas.wait_for()
    assert canvas.evaluate("""c=>{
      const b=c.getBoundingClientRect();
      return b.left>=0 && b.right<=innerWidth && b.top>=0 && b.bottom<=innerHeight &&
        Math.abs(b.width/b.height-c.width/c.height)<.005;
    }""")
    page.click('#motion-pause')
    assert page.inner_text('#motion-pause')=='继续'
    page.click('#motion-pause')
    page.click('#motion-dialog .dialog__close')
    page.wait_for_function("document.querySelector('#motion-dialog canvas').width===0")


with sync_playwright() as pw:
    for engine,browser in browsers(pw):
        errors=[]
        p=browser.new_page(viewport={'width':1450,'height':960})
        setup(p,errors)
        check_timing(p)
        check_preview(p)
        assert not p.locator('#export-downloads a').count()
        for family in ['gallery','orbit','typography']:
            p.click('#tab-theme')
            p.click(f'[data-family={family}]')
            for i,ratio in enumerate(['portrait','square','wide'],1):
                p.click('#tab-layout')
                p.select_option('#poster-ratio',ratio)
                p.click('#tab-theme')
                p.click(f'[data-issue-theme="0{i}"]')
                kind=p.get_attribute('.poster','data-cover')
                p.click('#tab-export')
                p.select_option('#export-quality','1600')
                with p.expect_download(timeout=30000) as still:
                    p.click('#export-button')
                original=Image.open(still.value.path()).convert('RGB')
                size=tuple(d//4 for d in original.size)
                original=original.resize(size,Image.Resampling.LANCZOS)
                p.click('#status-close')
                if not p.is_disabled('#page-next'):
                    p.click('#page-next')
                current=p.get_attribute('.poster','class')
                with p.expect_download(timeout=30000) as result:
                    p.click('#motion-export')
                assert result.value.suggested_filename.endswith(('.mp4','.webm'))
                assert p.get_attribute('.poster','class')==current
                p.wait_for_function("document.querySelector('#export-downloads video')?.readyState>=2")
                duration,first,encoded=p.locator('#export-downloads video').evaluate(frames)
                shots=[Image.open(BytesIO(b64decode(x))).convert('RGB') for x in encoded]
                assert shots[0].size==size and 3.7<duration<4.35
                decoded=Image.open(BytesIO(b64decode(first))).convert('RGB')
                start=difference(original,decoded.resize(size,Image.Resampling.LANCZOS))
                change=max(difference(shots[0],f) for f in shots[1:-1])
                seam=difference(shots[0],shots[-1])
                print(engine,kind,ratio,'start, motion, loop',*(round(n,3) for n in (start,change,seam)),flush=True)
                assert start<4 and change>.3 and seam<2.5
                p.click('#status-close')
        p.close()
        mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=3)
        setup(mobile,errors)
        for ratio in ['portrait','square','wide']:
            mobile.click('#tab-layout')
            mobile.select_option('#poster-ratio',ratio)
            check_preview(mobile)
        assert not errors,errors
        print('PASS',engine,'Studio motion export, loop, playback controls and phone viewport')
