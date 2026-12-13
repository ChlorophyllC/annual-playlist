"""Dense grids, editable lists, rank visibility and 4800px saved pixels."""
from io import BytesIO
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from browser_config import browsers

buf = BytesIO()
Image.new('RGB', (32, 32), (185, 40, 55)).save(buf, 'PNG')

def cover(route):
    route.fulfill(body=buf.getvalue(), content_type='image/png')

def select(page, control, option):
    page.select_option('#' + control, option)

def check_geometry(page, n, below):
    assert page.locator('.directory-line').count() == n
    assert page.locator('.poster-cover').count() == n
    issue = page.evaluate("""below => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const poster=box('.poster'), grid=box('.poster-grid'), list=box('.poster-directory');
      if (below ? grid.bottom > list.top : grid.right > list.left) return 'overlap';
      for (const selector of ['.poster-cover','.directory-line']) {
        const parent = selector === '.poster-cover' ? grid : list;
        for (const el of document.querySelectorAll(selector)) {
          const rect=el.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1 || rect.left < parent.left-1 ||
              rect.right > parent.right+1 || rect.top < parent.top-1 ||
              rect.bottom > parent.bottom+1 || rect.bottom > poster.bottom+1)
            return [selector,rect.toJSON(),parent.toJSON()];
        }
      }
      return null;
    }""", below)
    assert not issue, issue

def save(page, quality):
    page.click('#tab-export')
    select(page, 'export-quality', str(quality))
    with page.expect_download(timeout=30000) as file:
        page.click('#export-button')
    image = Image.open(file.value.path()).convert('RGB')
    assert image.size == (quality*3//4,quality), image.size
    return image

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page=browser.new_page(viewport={'width':1440,'height':940})
        page.set_default_timeout(8000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('https://static.cloudflareinsights.com/**', lambda r:r.abort())
        page.route('https://*.music.126.net/**',cover)
        page.route('**/api/cover?*',cover)
        page.goto('http://127.0.0.1:8000')
        page.click('#welcome-demo')
        page.click('#tab-theme')
        page.click('[data-theme=gallery]')
        page.click('#tab-layout')
        select(page,'poster-info','list')
        select(page,'poster-per-page','all')
        check_geometry(page,39,True)
        assert page.input_value('#gallery-margin') == '2.5'
        assert page.evaluate("""() => {
          const grid=document.querySelector('.poster-grid');
          const step=grid.offsetWidth/8;
          return Math.abs(parseFloat(getComputedStyle(grid).columnGap)/step-.05)<.001;
        }""")
        select(page,'poster-info','caption')
        assert page.input_value('#gallery-margin') == '3.5'
        select(page,'poster-info','list')
        page.locator('.poster-item').nth(4).hover()
        assert page.locator('.directory-line').nth(4).evaluate("e=>e.classList.contains('is-linked')")
        page.mouse.move(1,1)
        page.locator('.directory-line .poster-song').first.fill('试听作品')
        page.keyboard.press('Enter')
        assert page.locator('.song-name').first.inner_text()=='试听作品'
        select(page,'list-order','artist')
        assert page.locator('.directory-line').first.locator('div').first.get_attribute('class')=='poster-artist'
        select(page,'list-order','name')
        assert page.locator('.poster .poster-artist').count()==0
        page.check('#cover-ranks')
        assert page.locator('.poster-cover .poster-rank').count()==39
        page.uncheck('#poster-ranks')
        assert page.locator('.directory-rank,.poster-rank').count()==0
        select(page,'poster-per-page','25')
        def sheet_geometry():
            return page.evaluate("""() => ['.poster-grid','.poster-cover','.directory-line'].map(s=>{
              const node=document.querySelector(s), b=node.getBoundingClientRect();
              return [b.x,b.y,b.width,b.height,getComputedStyle(node).fontSize];
            })""")
        first_sheet = sheet_geometry()
        page.click('#page-next')
        check_geometry(page,14,True)
        assert sheet_geometry() == first_sheet
        assert page.evaluate("""() => {
          for(const ratio of ['portrait','square','wide']) {
            for(const infoMode of ['list','none','caption']) {
              for(const gridMode of ['even','featured']) {
                const state = {theme:'basic', ratio, infoMode, gridMode, perPage:64, gridGap:'auto'};
                const layout = (n,p)=>JSON.stringify(posterLayout(state,n,p));
                if(layout(65,1)!==layout(65,0) || layout(65,1)!==layout(64,0)) return false;
                if(infoMode!=='caption' && posterLayout(state,1).columns!==1) return false;
              }
            }
          }
          const {snapshots} = captureChartPages(true);
          return snapshots.length===2 && snapshots[1].poster.querySelectorAll('.poster-item').length===14 &&
            ['columns','rows','gridShare','listRows','listColumns'].every(k=>snapshots[0].layout[k]===snapshots[1].layout[k]);
        }""")
        page.check('#poster-ranks')
        assert page.locator('.directory-rank').first.inner_text() == '26'
        page.click('#tab-chart')
        select(page,'chart-type','albums')
        assert page.locator('.directory-line .poster-song').first.inner_text()==page.locator('.song-name').first.inner_text()
        select(page,'chart-type','songs')
        page.check('#rating-enabled')
        page.locator('.star-slider').first.press('ArrowRight')
        assert page.locator('.directory-rating').count()==1
        page.click('#tab-layout')
        page.uncheck('#show-score')
        assert page.locator('.directory-rating').count()==0
        select(page,'poster-grid-mode','featured')
        select(page,'poster-gap','0')
        assert page.locator('.featured-cover').count() > 0
        assert page.evaluate("getComputedStyle(document.querySelector('.poster-grid')).columnGap")=='0px'
        select(page,'poster-info','none')
        assert page.locator('.poster-caption,.poster-directory').count()==0
        select(page,'poster-info','text')
        assert page.locator('.poster-item').count()==24
        select(page,'poster-info','list')
        select(page,'poster-grid-mode','even')
        select(page,'poster-gap','auto')
        select(page,'poster-per-page','100')
        select(page,'list-order','title')
        page.evaluate("""async () => {
          const state=getProjectState(), tracks=state.playlist.items;
          state.playlist.items=Array.from({length:100},(_,i)=>({...tracks[i%tracks.length], position:i}));
          await loadProjectState(state);
        }""")
        for name in ['vinyl','swiss','editorial','seasonal:spring','seasonal:summer','seasonal:autumn','seasonal:winter','gallery']:
            theme, _, season = name.partition(':')
            page.click('#tab-theme')
            page.click('[data-theme="'+theme+'"]')
            if season: page.click(f'[data-season="{season}"]')
            page.click('#tab-layout')
            for ratio in ['wide','square','portrait']:
                select(page,'poster-ratio',ratio)
                check_geometry(page,100,ratio=='portrait')
        assert page.locator('.directory-rank').last.inner_text()=='100'
        # Compare the saved file against a native-size preview of the same sheet.
        page.set_viewport_size({'width':2000,'height':1850})
        page.evaluate("""() => {
          const c=document.querySelector('.stage__canvas');
          Object.assign(c.style,{width:'1220px',height:'1620px',position:'fixed',top:0,left:0,zIndex:50});
        }""")
        page.wait_for_function("document.querySelector('.poster').getBoundingClientRect().width===1200")
        page.mouse.move(1,1)
        expected=Image.open(BytesIO(page.locator('.poster').screenshot())).convert('RGB')
        page.evaluate("document.querySelector('.stage__canvas').removeAttribute('style')")
        high=save(page,4800)
        small=high.resize(expected.size,Image.Resampling.LANCZOS)
        error=sum(ImageStat.Stat(ImageChops.difference(expected,small)).mean)/3
        print(engine,'100 covers, 4800px vs preview RGB error',round(error,3),flush=True)
        assert error<3
        assert not errors,errors
        # Importing the project restores its layout and density.
        with page.expect_download() as file: page.click('#project-export')
        page.click('#tab-layout')
        select(page,'poster-info','caption')
        page.click('#tab-export')
        page.locator('#project-import').set_input_files({'name':'layout.annual.zip','mimeType':'application/zip','buffer':file.value.path().read_bytes()})
        page.wait_for_selector('.poster-directory')
        assert page.input_value('#poster-per-page')=='100'
        assert page.input_value('#poster-info')=='list'
        check_geometry(page,100,True)
        print('PASS',engine,'layout, rank, list, album, pagination, rating, project',flush=True)
        page.click('#tab-layout')
        select(page,'poster-info','none')
        select(page,'poster-per-page','64')
        assert page.input_value('#gallery-margin')=='4.5'
        assert page.locator('.poster-cover').count()==64
        assert page.evaluate("""() => {
          const grid=document.querySelector('.poster-grid');
          const {width,height}=grid.getBoundingClientRect();
          const gap=parseFloat(getComputedStyle(grid).columnGap);
          return Math.abs(width-height)<1 && Math.abs(gap-8.19)<.1;
        }""")
        select(page,'poster-gap','0')
        assert page.locator('.poster-grid').evaluate("e=>getComputedStyle(e).gap")=='0px'
        page.evaluate("""() => {
          const field=document.querySelector('#gallery-margin');
          field.value=6;
          field.dispatchEvent(new Event('input'));
        }""")
        select(page,'poster-info','list')
        select(page,'poster-info','none')
        assert page.input_value('#gallery-margin')=='6'
        print('PASS',engine,'64-cover gutters, seamless grid, manual margins',flush=True)

        page.click('#tab-theme')
        page.click('[data-theme=seasonal]')
        page.click('[data-season=autumn]')
        page.click('#tab-layout')
        select(page,'poster-info','caption')
        select(page,'poster-per-page','16')
        assert page.locator('.film-grid').count()==0  # seamless
        select(page,'poster-gap','auto')
        for ratio in ['wide','square','portrait']:
            select(page,'poster-ratio',ratio)
            assert page.evaluate('''() => {
              const strips = [...document.querySelectorAll('.film-strip')];
              const grid = document.querySelector('.film-grid').getBoundingClientRect();
              const rows = new Set([...document.querySelectorAll('.poster-item')]
                .map(el => el.getBoundingClientRect().top));
              return strips.length === rows.size && strips.length >= 2 && strips.every((el,i) => {
                const box = el.getBoundingClientRect();
                return rows.has(box.top) && box.height > 0 && Math.abs(box.width - grid.width) < 0.1 &&
                  getComputedStyle(el).getPropertyValue('--edge').trim() === (i%2 ? '100%' : '0%') &&
                  (!i || strips[i-1].getBoundingClientRect().bottom < box.top);
              });
            }'''), ratio
        assert page.locator('.poster--autumn .theme-decoration').count()==4
        # With six columns the second row ends after its fourth frame.
        select(page,'poster-ratio','square')
        select(page,'poster-per-page','30')
        for _ in range(3):
            page.click('#page-next')
        assert page.locator('.film-grid .poster-item').count()==10
        assert page.locator('.film-strip').count()==2
        select(page,'poster-info','list')
        assert page.locator('.film-grid').count()==0
        print('PASS',engine,'seasonal lists and continuous film strips, including partial page',flush=True)
