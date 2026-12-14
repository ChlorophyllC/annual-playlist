"""Cover Flow wall, read-only preview, interactive room and real silent playback export."""
import math
from base64 import b64encode
from io import BytesIO

from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers


def art(i):
    out = BytesIO()
    Image.new('RGB', (80, 80), (i+20, 110, 180)).save(out, 'PNG')
    return 'data:image/png;base64,' + b64encode(out.getvalue()).decode()


def wall(p, n, ratio):
    p.evaluate("""async ([covers, ratio])=>{
      const project=getProjectState();
      project.design.ratio=ratio;
      project.design.theme='studio';
      project.design.issueChoices={studio:{family:'flow'}};
      const sample=project.playlist.items[0];
      project.playlist.items=covers.map((cover,i)=>({...sample,id:i+1,position:i+1,
         name:'Track '+(i+1),album:{...sample.album,id:i+1,cover}}));
      await loadProjectState(project);
    }""",[[art(i) for i in range(n)],ratio])
    p.wait_for_selector('[data-cover=flow].issue-front')
    assert p.evaluate("""n=>{
      const node=document.querySelector('.flow-field');
      const f=node.getBoundingClientRect();
      const rects=Array.from(node.querySelectorAll('.poster-cover'),el=>el.getBoundingClientRect());
      return rects.length===n && rects.every((r,i)=>r.width>1 && Math.abs(r.width-r.height)<.1 &&
        r.left>=f.left-.1 && r.top>=f.top-.1 && r.right<=f.right+.1 && r.bottom<=f.bottom+.1 &&
        rects.slice(0,i).every(b=>b.right<=r.left || b.bottom<=r.top));
    }""",n), (n,ratio)


def transition(p):
    # Exercise the actual player renderer at fixed timestamps, independent
    # of the test machine's frame rate. Keep the live preview paused.
    assert p.evaluate("""()=>{
      const s={...window.flowTestScene};
      const canvas=s.frame.canvas.cloneNode();
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const sample=t=>{
        PlaybackFlow.draw(ctx,s,t/s.duration);
        return s.view.poses;
      };
      const early=sample(1.36),late=sample(1.76),full=sample(2.15);
      if (early.length!==1 || early[0].i!==0 || late.length<3) return false;
      for (const pose of late.filter(p=>p.i!==early[0].i)) {
        const end=full.find(p=>p.i===pose.i);
        if (!end || pose.x!==end.x || pose.y!==end.y || pose.w!==end.w) return false;
      }
      for (const t of [7.32,7.45,7.60]) {
        const focus=sample(t).find(p=>p.i===6);
        for (const dx of [-.35,0,.35]) {
          const [r,g,b]=ctx.getImageData(focus.x+dx*focus.w,focus.y,1,1).data;
          if (r!==26 || g!==110 || b!==180) return false;
        }
      }
      const closing=sample(s.duration-.77);
      return closing.length===1 && closing[0].i===9;
    }""")


def interact(p,n):
    p.click('#tab-theme')
    assert p.input_value('#flow-start')=='1'
    assert p.input_value('#flow-end')==str(min(10,n))
    assert p.input_value('#flow-order')=='forward'
    p.click('#motion-preview')
    p.wait_for_selector('#motion-dialog[open] canvas')
    p.click('#motion-pause')
    assert p.inner_text('#motion-pause')=='继续'
    if n==64:
        transition(p)
    assert p.locator('#motion-dialog input, #flow-controls').count()==0
    assert p.is_hidden('#room-frame')
    assert p.evaluate("""()=>{
      const el=document.querySelector('#motion-dialog');
      const r=el.getBoundingClientRect();
      return r.width<=innerWidth && r.height<=innerHeight && el.scrollWidth<=el.clientWidth;
    }""")
    before=p.evaluate('flowTestScene.view')
    p.click('#motion-dialog canvas')
    p.keyboard.press('ArrowRight')
    assert p.evaluate('flowTestScene.view')==before
    p.click('#motion-pause')
    assert p.inner_text('#motion-pause')=='暂停'
    p.click('#motion-dialog .dialog__close')
    p.wait_for_function("document.querySelector('#motion-dialog canvas').width===0")
    assert p.locator('#flow-controls').is_hidden()


def playback(p):
    p.click('#tab-theme')
    def rank(which, value):
        field=p.locator('#flow-'+which)
        field.fill(str(value))
        field.blur()
    def check(start,end,seconds):
        assert p.input_value('#flow-start')==str(start)
        assert p.input_value('#flow-end')==str(end)
        actual=p.evaluate("captureChartPages(false,true).playback")
        assert [actual['start'],actual['end'],actual['duration']]==[start,end,seconds],actual
    check(1,10,12)
    p.select_option('#flow-order','reverse')
    check(10,1,12)
    rank('start',64)
    check(64,1,53)
    rank('end',64)
    check(64,64,5)
    rank('start',0)
    check(64,64,5)
    rank('start',11)
    assert p.input_value('#flow-order')=='forward'
    rank('end',14)
    check(11,14,8)
    p.select_option('#flow-order','reverse')
    check(14,11,8)
    p.evaluate("loadProjectState(getProjectState())")
    check(14,11,8)
    p.click('#motion-preview')
    p.wait_for_selector('#motion-dialog[open] canvas')
    p.wait_for_function('flowTestScene.view.open===1 && Math.round(flowTestScene.view.index)===13')
    p.click('#motion-dialog .dialog__close')
    p.wait_for_function("document.querySelector('#motion-dialog canvas').width===0")
    check(14,11,8)


def video(p,reverse=False):
    p.click('#tab-export')
    with p.expect_download(timeout=35000) as file:
        p.click('#motion-export')
    assert file.value.suggested_filename.endswith(('.mp4','.webm'))
    p.wait_for_function("document.querySelector('#export-downloads video')?.readyState>=2")
    result=p.locator('#export-downloads video').evaluate("""async v=>{
      const canvas=document.createElement('canvas');
      canvas.width=v.videoWidth; canvas.height=v.videoHeight;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const f=document.querySelector('.flow-field').getBoundingClientRect();
      const b=document.querySelector('.poster').getBoundingClientRect();
      const y=(f.y+f.height*.409-b.y)*canvas.height/b.height;
      const samples=[];
      for (const t of [.1,2.25,v.duration<10 ? 3.55 : 4.85,v.duration-1.85,v.duration-.08]){
        const seek=new Promise(resolve=>v.onseeked=resolve);
        v.currentTime=t;
        await seek;
        ctx.drawImage(v,0,0);
        samples.push(ctx.getImageData(canvas.width/2,y,1,1).data[0]);
      }
      return [v.duration,samples];
    }""")
    seconds,colors=result
    print('Cover Flow duration and center pixels',result,flush=True)
    assert abs(seconds-(8 if reverse else 12))<.35
    assert abs(colors[0]-colors[-1])<4
    expected=[33,32,30] if reverse else [20,23,29]
    assert all(abs(a-b)<4 for a,b in zip(colors[1:-1],expected))
    p.click('#status-close')


def spin_wheel(p,touch):
    # A mouse in a mobile viewport doesn't trigger implicit touch capture.
    session=p.context.new_cdp_session(p) if touch else None
    p.click('#room-frame .pb-hub')
    p.wait_for_function('flowTestScene.manual.open===1')
    p.evaluate("""()=>{
      window.spinSamples=[];
      window.drawBeforeSpin=PlaybackFlow.draw;
      PlaybackFlow.draw=(ctx,s,t)=>{
        drawBeforeSpin(ctx,s,t);
        spinSamples.push(s.view.index);
      };
    }""")
    try:
        wheel=p.locator('#room-frame .pb-wheel').bounding_box()
        for start,direction,expected in [(0,1,29),(-math.pi/2,-1,2)]:
            p.evaluate('window.spinSamples=[flowTestScene.manual.index]')
            # Keep one finger down across two revolutions, starting on a key.
            for j in range(97):
                a=start+direction*j*math.pi/24
                point={'x':wheel['x']+wheel['width']*(.5+.4*math.cos(a)),
                       'y':wheel['y']+wheel['height']*(.5+.4*math.sin(a))}
                if touch:
                    session.send('Input.dispatchTouchEvent', {
                        'type':'touchMove' if j else 'touchStart','touchPoints':[point]})
                else:
                    p.mouse.move(**point)
                    if not j:p.mouse.down()
            if touch:session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
            else:p.mouse.up()
            assert p.inner_text('#room-position')==f'{expected} / 64'
            p.wait_for_function('i=>flowTestScene.manual.index===i',arg=expected-1)
            samples=p.evaluate('spinSamples')
            assert all(0<=direction*(b-a)<1 for a,b in zip(samples,samples[1:])),samples
        press=p.tap if touch else p.click
        press('#room-frame .pb-right')
        assert p.inner_text('#room-position')=='3 / 64'
        press('#room-frame .pb-left')
        assert p.inner_text('#room-position')=='2 / 64'
    finally:
        if session:session.detach()
        p.evaluate('()=>{PlaybackFlow.draw=drawBeforeSpin}')
    p.click('#room-frame .pb-menu')
    p.wait_for_function('flowTestScene.manual.open===0')


def room(p,mobile):
    # Opening a player from a regular poster is a local, temporary view.
    p.click('#tab-theme')
    p.click('[data-theme=basic]')
    original=p.evaluate("getProjectState().design")
    def enter():
        p.click('#tab-chart')
        p.click('[data-enter-playback]:visible')
        p.wait_for_selector('#playback-room:not([hidden])')
        assert p.url.endswith('#playback')
        assert p.evaluate("""()=>{
          const el=document.getElementById('playback-room'),r=document.getElementById('room-frame').getBoundingClientRect();
          return el.scrollWidth<=el.clientWidth && r.bottom<=innerHeight && r.width>200;
        }""")
    def at(n):
        p.wait_for_function("n=>document.getElementById('room-position').value===n+' / 64'",arg=n,timeout=3400)
    def wall_selection(n):
        # The ring belongs on the overlay. Updating borders on the library
        # tiles themselves forced Safari to repaint the whole wall.
        p.wait_for_function("""i=>{
          const scene=window.flowTestScene;
          if(scene.manual?.open!==0)return false;
          const card=document.querySelector('#room-frame .poster-item.chosen');
          if(Number(card.dataset.index)!==i || getComputedStyle(card).outlineStyle!=='none')return false;
          const ctx=document.querySelector('#room-frame canvas').getContext('2d');
          const {x,y,w,h}=scene.boxes[i];
          const pixel=(dx,dy)=>ctx.getImageData(dx,dy,1,1).data;
          const ring=pixel(x-1,y+h/2);
          return ring[2]>ring[0] && ring[3]>0 && pixel(x+w/2,y+h/2)[3]===0;
        }""",arg=n-1,timeout=3400)
    enter()
    at(1)
    wall_selection(1)
    p.click('#room-frame .poster-item[data-index="7"]')
    at(8)
    p.keyboard.press('ArrowRight')
    at(9)
    p.wait_for_function('flowTestScene.manual.open===1')
    # Run past the texture cache and back. Check every image sent to the
    # visible canvas, including frames interrupted by the next selection.
    assert p.evaluate("""async()=>{
      const canvas=document.querySelector('#room-frame canvas');
      const ctx=canvas.getContext('2d'),draw=ctx.drawImage;
      let frames=0,partial=0;
      ctx.drawImage=function(source,...args){
        draw.call(this,source,...args);
        frames++;
        if(source.width!==canvas.width || source.height!==canvas.height)partial++;
      };
      try {
        const step=()=>new Promise(ok=>requestAnimationFrame(ok));
        const path=Array.from({length:20},(_,i)=>9+i);
        for(const i of [...path,...path.reverse(),8]){
          document.querySelector('[data-track="'+i+'"]').click();
          await step();
          await step();
          const {index,poses}=flowTestScene.view;
          const {x,y}=poses.find(p=>p.i===Math.round(index));
          const [r,g,b,a]=ctx.getImageData(x,y,1,1).data;
          if(a!==255 || b<r+50)return false;
        }
        return frames>0 && partial===0;
      } finally {ctx.drawImage=draw}
    }""")
    p.wait_for_function('flowTestScene.manual.index===8')
    field=p.locator('#room-frame .flow-field').bounding_box()
    y=field['y']+field['height']*.925
    p.mouse.move(field['x']+field['width']*.25,y)
    p.mouse.down()
    p.mouse.move(field['x']+field['width']*.86,y,steps=5)
    p.mouse.up()
    at(64)
    p.fill('#room-search','Track 63')
    assert p.locator('#room-tracks button:visible').count()==1
    p.click('#room-tracks button:visible')
    at(63)
    p.click('[data-player-id="02"]')
    at(63)
    p.click('#room-frame [data-skip="-1"]')
    at(62)
    assert p.inner_text('#room-frame .pb-song')=='Track 62'
    p.click('#room-frame [data-view=grid]')
    wall_selection(62)
    p.click('#room-frame .poster-item[data-index="3"]')
    at(4)
    p.wait_for_timeout(590)
    box=p.locator('#room-frame .flow-field').bounding_box()
    p.mouse.click(box['x']+.6*box['width'],box['y']+.575*box['height'])
    at(1)
    p.click('[data-player-id="03"]')
    p.click('#room-frame .pb-menu')
    p.wait_for_timeout(590)
    p.click('#room-frame .pb-right')
    at(2)
    spin_wheel(p,mobile and p.context.browser.browser_type.name=='chromium')
    # Circular gesture starts on a button and passes another one.
    wheel=p.locator('#room-frame .pb-wheel').bounding_box()
    for j in range(17):
        a=math.pi*j/32
        p.mouse.move(wheel['x']+wheel['width']*(.5+.4*math.cos(a)),
                     wheel['y']+wheel['height']*(.5+.4*math.sin(a)))
        if not j:p.mouse.down()
    p.mouse.up()
    at(5)
    p.click('#room-frame .pb-hub')
    p.click('#room-auto')
    at(6)
    p.click('#room-auto')
    p.click('[data-metal=pink]')
    p.keyboard.press('Escape')
    p.wait_for_selector('#playback-room',state='hidden')
    assert p.evaluate("getProjectState().design")==original
    assert not p.locator('#room-frame canvas').count()
    enter()
    p.click('[data-player-id="03"]')
    p.click('[data-metal=green]')
    p.click('#room-apply')
    p.wait_for_selector('#playback-room',state='hidden')
    p.wait_for_selector('#poster-mount [data-player=pocket]')
    assert p.get_attribute('[data-palette=green]','aria-pressed')=='true'
    assert p.input_value('#flow-start')=='1'
    assert p.input_value('#flow-end')=='10'


def players(p):
    for ratio in ('wide','square','portrait'):
        p.click('#tab-layout')
        p.select_option('#poster-ratio',ratio)
        p.click('#tab-theme')
        for variant in ('02','03'):
            p.click(f'[data-issue-theme="{variant}"]')
            assert p.evaluate("""()=>{
              const poster=document.querySelector('#poster-mount .poster');
              const box=selector=>poster.querySelector(selector).getBoundingClientRect();
              const f=box('.flow-field');
              const screen=box(poster.dataset.player==='pocket'?'.pb-lcd-body':'.pb-body');
              const within=(a,b)=>a.left>=b.left-.5 && a.right<=b.right+.5 && a.top>=b.top-.5 && a.bottom<=b.bottom+.5;
              const tiles=Array.from(poster.querySelectorAll('.poster-cover'),el=>el.getBoundingClientRect()).filter(r=>r.width);
              return within(f,screen) && tiles.length===(poster.dataset.player==='pocket'?1:64)
                && tiles.every(r=>within(r,f) && Math.abs(r.width-r.height)<.5);
            }"""), (ratio,variant)
            assert p.evaluate("""()=>{
              const {snapshots}=captureChartPages(true,false);
              const names=snapshots.slice(1).flatMap(({poster})=>[...poster.querySelectorAll('.poster-song')].map(el=>el.textContent));
              return names.length===64 && names.every((name,i)=>name==='Track '+(i+1));
            }""")
            if ratio=='square' and variant=='02':
                # Transforming the desktop splits WebKit's inset shadow at mid-width.
                p.click('#motion-preview')
                p.wait_for_selector('#motion-dialog[open] canvas')
                assert p.evaluate("""()=>{
                  const c=document.querySelector('#motion-dialog canvas');
                  const red=x=>c.getContext('2d').getImageData(x*c.width,.05*c.height,1,1).data[0];
                  return red(.5)>190 && Math.abs(red(.498)-red(.502))<12;
                }""")
                p.click('#motion-dialog .dialog__close')
            if ratio!='portrait': continue
            p.click('#motion-preview')
            p.wait_for_selector('#motion-dialog[open] canvas')
            p.wait_for_function('flowTestScene.view.open===1 && Math.round(flowTestScene.view.index)===0')
            if variant=='03':
                assert p.evaluate("""()=>{
                  const s={...flowTestScene};
                  const c=document.querySelector('#motion-dialog canvas');
                  const red=(ctx,x,y)=>ctx.getImageData(x,y,1,1).data[0];
                  const ctx=c.getContext('2d');
                  const above=red(ctx,c.width/2,c.height*.06);
                  const below=red(ctx,c.width/2,c.height*.93);
                  if(above<220 || above<below+12)return false;
                  const frame=c.cloneNode().getContext('2d');
                  const {x,y,w,h}=s.pane;
                  // The uncovered right edge must darken with the menu.
                  for(const t of [1.53,s.duration-.95]){
                    PlaybackFlow.draw(frame,s,t/s.duration);
                    if(red(frame,x+w*.92,y+h*.6)>100)return false;
                  }
                  PlaybackFlow.draw(frame,s,(s.duration-.5)/s.duration);
                  return Math.abs(red(frame,x+w/2,y+h/2)-20)<2;
                }""")
            assert p.evaluate("""()=>{
              const {screen:{x,y,w,h}}=window.flowTestScene;
              const c=document.querySelector('#motion-dialog canvas');
              return c.getContext('2d').getImageData(x+w*.5,y+h*.39,1,1).data[0]===20;
            }""")
            p.click('#motion-dialog .dialog__close')
        assert p.input_value('#flow-pages')=='list'
        for skin in ('desktop','pocket','list'):
            p.select_option('#flow-pages',skin)
            assert p.input_value('#issue-jump')=='1'
            assert p.evaluate("""skin=>{
              const {snapshots}=captureChartPages(true,false);
              const names=snapshots.slice(1).flatMap(({poster})=>[...poster.querySelectorAll('.poster-song')].map(el=>el.textContent));
              const sheet=document.querySelector('#poster-mount .issue-sheet');
              return snapshots[0].poster.dataset.player==='pocket' &&
                !!sheet.querySelector('.pb-shot.'+(skin==='list'?'pb-catalog':skin)) &&
                names.length===64 && names.every((name,i)=>name==='Track '+(i+1)) &&
                [...sheet.querySelectorAll('.poster-cover')].every(el=>{
                  const r=el.getBoundingClientRect(), box=el.closest('.pb-catalog').getBoundingClientRect();
                  return r.width>0 && Math.abs(r.width-r.height)<1 && r.top>=box.top && r.bottom<=box.bottom;
                });
            }""",skin), (ratio,skin)
        p.select_option('#issue-jump','0')
    p.select_option('#flow-pages','desktop')
    p.select_option('#flow-order','reverse')
    p.click('#tab-export')
    with p.expect_download() as backup:
        p.click('#project-export')
    p.click('#tab-theme')
    p.click('[data-theme=studio]')
    p.set_input_files('#project-import',{'name':'a.annual.zip','mimeType':'application/zip','buffer':backup.value.path().read_bytes()})
    p.wait_for_selector('#poster-mount [data-player=pocket]')
    assert p.input_value('#flow-pages')=='desktop'
    assert p.get_attribute('[data-palette=green]','aria-pressed')=='true'
    p.goto('http://127.0.0.1:8000/dist/#playback')
    p.reload()
    p.wait_for_selector('#room-frame [data-player=pocket]')
    assert p.locator('#room-tracks button').count()==64
    assert p.inner_text('#room-position')=='10 / 64'
    p.click('#room-auto')
    p.wait_for_function("document.getElementById('room-position').value==='9 / 64'")
    p.click('#room-back')
    p.wait_for_selector('#playback-room',state='hidden')
    assert p.is_hidden('#welcome')
    p.click('#tab-chart')
    p.select_option('#chart-type','albums')
    p.click('.app-bar [data-enter-playback]')
    assert '张专辑' in p.inner_text('#room-total')
    assert p.inner_text('#room-position')=='1 / 64'
    p.click('#room-back')
    p.wait_for_selector('#playback-room',state='hidden')


with sync_playwright() as pw:
    for engine,browser in browsers(pw):
        for mobile in [False,True]:
            p=browser.new_page(viewport={'width':360,'height':800} if mobile else {'width':1400,'height':980},
                               is_mobile=mobile,has_touch=mobile,device_scale_factor=3 if mobile else 1)
            errors=[]
            p.on('pageerror',lambda exc:errors.append(str(exc)))
            p.route('https://**',lambda r:r.abort())
            p.goto('http://127.0.0.1:8000/dist/')
            p.set_default_timeout(9000)
            p.click('#welcome-demo')
            p.wait_for_selector('.poster-item')
            p.evaluate("""()=>{
              const measure=PlaybackFlow.measure;
              PlaybackFlow.measure=(...args)=>window.flowTestScene=measure(...args);
            }""")
            for n in [1,2,3,10,39,64,100,101]:
                for ratio in ['portrait','wide','square']:
                    wall(p,n,ratio)
                assert p.locator('.pb-top .poster-title').inner_text()
                assert p.get_attribute('[data-cover=classic]','aria-pressed')=='true'
                assert p.evaluate("getProjectState().design.theme")=='playback'
                if n in (1,10,64): interact(p,n)
            wall(p,64,'portrait')
            if not mobile:
                video(p)
            playback(p)
            if not mobile:
                video(p,True)
            p.click('#tab-theme')
            p.click('#flow-reset')
            assert p.input_value('#flow-start')=='1' and p.input_value('#flow-end')=='10'
            room(p,mobile)
            if not mobile: players(p)
            assert not errors,errors
            p.close()
            print('PASS',engine,'Cover Flow', 'mobile' if mobile else 'desktop',flush=True)
