"""Typography coverage, numeric stencils, editing and export."""
from io import BytesIO
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers

cover = BytesIO()
Image.new('RGB', (64,64), '#42867d').save(cover,'PNG')

# Use an unscaled mount to check all pages in the shared export plan.
geometry = """() => {
  const mount = document.querySelector('#poster-mount').cloneNode(false);
  mount.removeAttribute('id');
  Object.assign(mount.style,{containerType:'inline-size',position:'absolute',transform:'none',left:'-5000px'});
  document.body.append(mount);
  const errors=[]; let next=0;
  const rect = el => el.getBoundingClientRect();
  for(const {poster,layout,page} of captureChartPages(true).snapshots) {
    if (layout.start!==next || layout.count!==poster.querySelectorAll('.poster-song').length ||
        layout.count!==poster.querySelectorAll('.poster-cover').length) errors.push([page,'coverage']);
    next+=layout.count;
    mount.replaceChildren(poster);
    const stage = rect(poster.querySelector('.type-stage'));
    const nodes=[...poster.querySelectorAll('.poster-cover,.poster-song,.poster-artist,.issue-range,.type-title svg,.type-ref,.poster-rank')];
    const parts=nodes.map(rect);
    for(const [i,b] of parts.entries()) {
      const el=nodes[i];
      const problem = why => errors.push([page,el.className,el.textContent,why]);
      if(b.width<1 || b.height<1 || b.top<stage.top-1 || b.left<stage.left-1 ||
          b.right>stage.right+1 || b.bottom>stage.bottom+1) problem('bounds');
      if(el.classList.contains('poster-cover') && Math.abs(b.width-b.height)>1) problem('square');
      if(el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1) problem(['clipped',el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight]);
      for(let j=0;j<i;j++){
        const a=parts[j];
        if(a.right>b.left+1 && b.right>a.left+1 && a.bottom>b.top+1 && b.bottom>a.top+1)
          problem('overlap '+nodes[j].textContent);
      }
    }
  }
  if(next!==getProjectState().playlist.items.length) errors.push(['missing works',next]);
  mount.remove();
  return errors;
}"""

with sync_playwright() as pw:
    for engine,browser in browsers(pw):
        p=browser.new_page(viewport={'width':1450,'height':960})
        p.set_default_timeout(8000)
        errors=[]
        p.on('pageerror',lambda exc:errors.append(str(exc)))
        p.route('https://**',lambda r:r.abort())
        for route in ['https://*.music.126.net/**','**/api/cover?*']:
            p.route(route,lambda r:r.fulfill(body=cover.getvalue(),content_type='image/png'))
        p.goto('http://127.0.0.1:8000/dist/')
        p.click('#welcome-demo')
        p.wait_for_selector('.poster-item')
        p.click('#tab-theme')
        p.click('[data-theme=studio]')
        p.click('[data-family=typography]')
        assert p.input_value('#issue-mode')=='continuous'
        assert p.locator('.type-index .poster-song').count()==39
        p.click('#issue-headline-edit')
        p.fill('#headline-text','我的 {数量} 首\n2020—{时间}')
        p.click('#headline-dialog .primary')
        p.click('[data-family=orbit]')
        p.click('[data-family=typography]')
        assert '我的 39 首' in p.get_attribute('.type-title svg','aria-label')
        p.click('#tab-chart')
        p.select_option('#chart-type','albums')
        assert 'Albums' in p.get_attribute('.type-title svg','aria-label')
        p.select_option('#chart-type','songs')
        p.click('#tab-layout')
        p.uncheck('#poster-ranks')
        p.click('#tab-theme')
        for variant in ['01','02','03']:
            p.click(f'[data-issue-theme="{variant}"]')
            assert not p.locator('.poster-rank,.type-ref').count()
            errors_found=p.evaluate(geometry)
            assert not errors_found,(variant,errors_found[:3])
        p.click('#tab-layout')
        p.check('#poster-ranks')
        p.click('#tab-theme')
        result=p.evaluate("""async () => {
          const project=getProjectState(), check="""+geometry+""";
          const errors=[],items=project.playlist.items;
          for(const n of [1,2,3,4,5,6,7,8,10,13,39,64,65,72,73,77,99,101,136,100]){
            project.playlist.items=Array.from({length:n},(_,i)=>({...items[i%items.length],position:i,id:i+1}));
            if(n>=8) project.playlist.items[6].name='Candy Pink Magic Hole Flip Phone (나 어떡해) / 特别版';
            await loadProjectState(project);
            for(const ratio of ['portrait','square','wide']){
              const toggle=document.querySelector('#poster-ratio');
              toggle.value=ratio; toggle.dispatchEvent(new Event('change'));
              for(const btn of document.querySelectorAll('[data-issue-theme]')){
                btn.click();
                const problems=check();
                if(problems.length) errors.push([n,ratio,btn.dataset.cover,problems.slice(0,2)]);
                if(!document.querySelector('.type-field')) continue;
                const photos=document.querySelectorAll('.type-field .poster-cover');
                if(photos.length!==Math.min(n,100)) errors.push([n,'wrong front count']);
                if([64,100].includes(n) && document.querySelector('.type-ink')) errors.push([n,'unfilled cell']);
                if([10,64,100].includes(n)){
                  const span=n===10 ? 'span 4' : 'span 2';
                  if(![...photos].every(el=>el.closest('.poster-item').style.gridRowEnd===span))
                    errors.push([n,'uneven cover size']);
                }
              }
            }
          }
          return errors;
        }""")
        assert not result,(len(result),result[:8])
        p.click('[data-issue-theme="01"]')
        # A hundred songs fill one poster. Check the ZIP across that boundary.
        p.evaluate("""async () => {
          const project=getProjectState();
          project.playlist.items.push(...project.playlist.items.slice(0,36).map((t,i)=>({...t,id:101+i,position:100+i})));
          await loadProjectState(project);
        }""")
        centers=[]
        for page,count in enumerate([100,36]):
            p.select_option('#issue-jump',str(page))
            points=p.locator('.type-field .poster-cover').evaluate_all("""images=>{
              const r=document.querySelector('.poster').getBoundingClientRect();
              return images.map(image=>{
                const b=image.getBoundingClientRect();
                return [(b.left+b.width/2-r.left)/r.width,(b.top+b.height/2-r.top)/r.height];
              });
            }""")
            assert len(points)==count
            centers.append(points)
        p.click('#tab-export')
        p.select_option('#export-scope','all')
        p.select_option('#export-quality','1600')
        with p.expect_download(timeout=45000) as download:
            p.click('#export-button')
        with ZipFile(download.value.path()) as archive:
            assert len(archive.namelist())==2
            for path,points in zip(sorted(archive.namelist()),centers):
                img=Image.open(BytesIO(archive.read(path)))
                assert max(img.size)==1600
                for x,y in points:
                    assert img.getpixel((round(x*img.width),round(y*img.height)))[:3]==(66,134,125)
        assert not errors,errors
        print('PASS',engine,'Typography coverage, editing, dimensions, ZIP and album mode')
