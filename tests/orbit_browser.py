"""Orbit masks, reading order, short lists and all three poster shapes."""
from io import BytesIO
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers

geometry = """() => {
  const mount = document.querySelector('#poster-mount').cloneNode(false);
  mount.removeAttribute('id');
  Object.assign(mount.style,{containerType:'inline-size',position:'absolute',transform:'none',left:'-5000px'});
  document.body.append(mount);
  const errors=[];
  const rect = el => el.getBoundingClientRect();
  let next=0;
  for(const {poster,layout,page} of captureChartPages(true).snapshots){
    mount.replaceChildren(poster);
    const stage=rect(poster.querySelector('.orbit-stage'));
    const covers=[...poster.querySelectorAll('.round-cover')].map(rect);
    const list=poster.querySelector('.orbit-list');
    const fail = why => errors.push([page,why]);
    if(next!==layout.start || covers.length!==layout.count || list.childElementCount!==layout.count) fail('coverage');
    next+=layout.count;
    if([...poster.querySelectorAll('.orbit-rank')].map(n=>n.textContent).join('/') !==
       [...list.querySelectorAll('.poster-rank')].map(n=>n.textContent).join('/')) fail('label order');
    for(const node of poster.querySelectorAll('.orbit-title,.orbit-rank,.poster-song,.poster-artist,.issue-range,.poster-cover')){
      const a=rect(node);
      if(a.left<stage.left-1 || a.right>stage.right+1 || a.top<stage.top-1 || a.bottom>stage.bottom+1 ||
          a.width<1 || a.height<1) fail('outside '+node.className);
      if(node.scrollWidth>node.clientWidth+1 || node.scrollHeight>node.clientHeight+1) fail('clip '+node.textContent);
      const circle=node.classList.contains('poster-cover');
      if(circle && Math.abs(a.width-a.height)>1) fail('distortion');
      for(const b of covers){
        const x=b.left+b.width/2, y=b.top+b.height/2;
        if(circle){
          const distance=Math.hypot(x-a.left-a.width/2,y-a.top-a.height/2);
          if(distance>1 && distance<(a.width+b.width)/2-1) fail('art overlap');
        } else if(Math.hypot(Math.max(a.left-x,x-a.right,0),Math.max(a.top-y,y-a.bottom,0))<b.width/2-1) {
          fail('overlap '+node.className);
        }
      }
    }
  }
  mount.remove();
  return errors;
}"""

raw = BytesIO()
paint=(225,30,109)
Image.new('RGB',(200,150),paint).save(raw,'PNG')
with sync_playwright() as pw:
    for engine,browser in browsers(pw):
        p=browser.new_page(viewport={'width':1440,'height':960})
        p.set_default_timeout(9000)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.route('https://**',lambda r:r.abort())
        for route in ['https://*.music.126.net/**','**/api/cover?*']:
            p.route(route,lambda r:r.fulfill(body=raw.getvalue(),content_type='image/png'))
        p.goto('http://127.0.0.1:8000/dist/')
        p.click('#welcome-demo')
        p.wait_for_selector('.poster-item')
        p.click('#tab-theme')
        p.click('[data-theme=studio]')
        p.click('[data-family=orbit]')
        assert p.input_value('#issue-mode')=='continuous'
        assert p.locator('.orbit-dial .round-cover').count()==12
        assert p.locator('.orbit-list .poster-song').count()==12
        for ratio in ['portrait','square','wide']:
            p.click('#tab-layout')
            p.select_option('#poster-ratio',ratio)
            p.click('#tab-theme')
            for variant in ['01','02','03']:
                p.click(f'[data-issue-theme="{variant}"]')
                issues=p.evaluate(geometry)
                assert not issues,(ratio,variant,issues[:5])
        p.click('#issue-headline-edit')
        p.fill('#headline-text','私人星图 {时间}')
        p.click('#headline-dialog .primary')
        p.click('[data-family=gallery]')
        assert p.locator('.studio-headline').count()==1
        p.click('[data-family=orbit]')
        assert p.get_attribute('.orbit-title svg','aria-label').startswith('私人星图')
        p.click('#tab-layout')
        p.select_option('#poster-ratio','portrait')
        p.uncheck('#poster-ranks')
        assert not p.locator('.orbit-rank,.poster-rank').count()
        assert not p.evaluate(geometry)
        p.check('#poster-ranks')
        p.click('#tab-theme')
        p.click('[data-issue-theme="01"]')
        # Inspect the physical corners of a downloaded disc in addition to
        # the average preview vs export error checked by visual_browser.
        disc=p.locator('.round-cover').first.evaluate("""el=>{
          const a=el.closest('.poster').getBoundingClientRect(), b=el.getBoundingClientRect();
          return [(b.left-a.left)/a.width,(b.top-a.top)/a.height,b.width/a.width,b.height/a.height];
        }""")
        p.click('#tab-export')
        p.select_option('#export-scope','all')
        p.select_option('#export-quality','1600')
        with p.expect_download(timeout=45000) as download:
            p.click('#export-button')
        with ZipFile(download.value.path()) as archive:
            assert len(archive.namelist())==4
            img=Image.open(BytesIO(archive.read(archive.namelist()[0]))).convert('RGB')
            x,y,w,h=disc
            def pixel(t):
                return img.getpixel((round((x+t*w)*img.width),round((y+t*h)*img.height)))
            assert pixel(.5)==paint and pixel(.08)!=paint
        p.click('#tab-theme')
        result=p.evaluate("""async () => {
          const project=getProjectState(), check="""+geometry+""";
          const errors=[];
          for(let n=12;n>0;n--){
            project.playlist.items=project.playlist.items.slice(0,n);
            await loadProjectState(project);
            for(const btn of document.querySelectorAll('[data-issue-theme]')){
              btn.click();
              const problems=check();
              if(problems.length) errors.push([n,btn.dataset.cover,problems]);
            }
          }
          return errors;
        }""")
        assert not result,result[:5]
        assert not errors,errors
        print('PASS',engine,'Orbit short lists, pagination, export clipping and three aspect ratios')
