"""Gallery page coverage, physical bounds, search ownership and ZIP output."""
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
  const errors=[];
  const rect = el => el.getBoundingClientRect();
  for(const {poster,layout,page} of captureChartPages(true).snapshots) {
    if(layout.issue==='front' && !layout.includeFront) continue;
    mount.replaceChildren(poster);
    const stage = rect(poster.querySelector('.gallery-sheet,.studio-stage'));
    const nodes=[...poster.querySelectorAll('.poster-cover,.poster-song,.poster-artist,.issue-range,.gallery-end')];
    const parts=nodes.map(rect);
    for(const [i,b] of parts.entries()) {
      const el=nodes[i];
      const problem = why => errors.push([page,el.className,el.textContent,why]);
      if(b.width<1 || b.height<1 || b.top<stage.top-1 || b.left<stage.left-1 ||
          b.right>stage.right+1 || b.bottom>stage.bottom+1) problem('bounds');
      if(el.classList.contains('poster-cover') && Math.abs(b.width-b.height)>1) problem('square');
      if(el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1) problem('clipped');
      for(let j=0;j<i;j++){
        const a=parts[j];
        if(a.right>b.left+1 && b.right>a.left+1 && a.bottom>b.top+1 && b.bottom>a.top+1)
          problem('overlap '+nodes[j].textContent);
      }
    }
  }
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
        assert p.input_value('#issue-mode')=='continuous'
        assert not p.is_visible('#issue-sections')
        assert p.evaluate("""() => {
          const state = getProjectState().design;
          for (const id of ['01','02','03']) {
            ThemeRegistry.choose(state,'gallery',id);
            for(const n of [...Array.from({length:110},(_,i)=>i+1),5000]){
              const plan=issuePages(state,n);
              let next=0;
              for (const f of plan) {
                if(f.issue==='front' && id!=='02')continue;
                if(f.start!==next || f.count<1 || f.count>(f.issue==='front'?12:id==='01'?7:8)) return false;
                next+=f.count;
              }
              if(next!==n) return false;
            }
          }
          return true;
        }""")
        for ratio in ['square','wide','portrait']:
            p.click('#tab-layout')
            p.select_option('#poster-ratio',ratio)
            p.click('#tab-theme')
            for variant in ['01','02','03']:
                p.click(f'[data-issue-theme="{variant}"]')
                if variant=='02' and ratio=='portrait':
                    assert p.evaluate("""()=>{
                      const width=document.querySelector('.studio-stage').getBoundingClientRect().width;
                      const covers=[...document.querySelectorAll('.studio-stage .poster-cover')].map(c=>c.getBoundingClientRect());
                      return covers.length===12 && covers.every(c=>Math.abs(c.width-width/5)<1);
                    }""")
                for ranks in [False,True]:
                    p.evaluate("""r=>{const box=document.querySelector('#poster-ranks');if(box.checked!==r)box.click()}""",ranks)
                    result=p.evaluate(geometry)
                    assert not result,(ratio,variant,ranks,result[:5])
                p.click('#page-next')
                assert p.locator('.issue-sheet .poster-rank').first.inner_text()==('13' if variant=='02' else '01')
                assert not p.locator('.issue-review-input').count()
                p.fill('#list-filter',p.locator(".song .song-name").first.inner_text())
                p.press('#list-filter','Enter')
                assert p.input_value('#issue-jump')==('0' if variant=='02' else '1')
                p.fill('#list-filter','')
                p.click('#tab-theme')
        p.click('[data-issue-theme="01"]')
        p.click('#tab-export')
        p.select_option('#export-scope','all')
        p.select_option('#export-quality','1600')
        with p.expect_download(timeout=45000) as download:
            p.click('#export-button')
        with ZipFile(download.value.path()) as archive:
            assert len(archive.namelist())==7
            for entry in archive.namelist():
                with Image.open(BytesIO(archive.read(entry))) as image:
                    assert image.size==(1200,1600)
        assert not errors,errors
        print('PASS',engine,'continuous Gallery layout, search and ZIP')
