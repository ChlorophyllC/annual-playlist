"""Verify theme controls, background round trips, color order, typography and playable video."""
from base64 import b64encode
from io import BytesIO
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers


def solid(color):
    buf = BytesIO()
    Image.new('RGB', (80, 80), color).save(buf, 'PNG')
    return buf.getvalue()


with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page = browser.new_page(viewport={'width': 1440, 'height': 960})
        page.set_default_timeout(10000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.route('https://**', lambda r: r.abort())
        page.route('**/analytics.js', lambda r: r.fulfill(body='',content_type='application/javascript'))
        page.goto('http://127.0.0.1:8000/')
        page.click('#welcome-demo')
        page.wait_for_selector('.poster--basic')
        covers = ['data:image/png;base64,' + b64encode(solid(color)).decode()
                  for color in ['blue', 'lime', 'red', 'black']]
        page.evaluate("""async covers=>{
          const p=getProjectState();
          p.playlist.playlist.name='SOTY 2026';
          p.playlist.items=p.playlist.items.slice(0,12).map((t,i)=>({
            ...t, name:'Candy Pink gyp 早安 김마리 '+i, matched:true,
            album:{id:i+1, name:'album '+i, cover:covers[i%4]}
          }));
          await loadProjectState(p);
        }""", covers)
        page.click('#tab-chart')
        page.select_option('#chart-type', 'albums')
        for selector in ['#workspace-name', '#playlist-name', '.poster-title']:
            assert page.inner_text(selector) == 'SOTY 2026'
        page.select_option('#chart-type', 'songs')
        page.click('#tab-theme')
        assert {'Kitschfork','Studio'} <= set(page.locator('#issue-themes button strong').all_text_contents())
        assert page.locator('#theme-options button').count() >= 7
        page.set_input_files('#basic-upload', {'name':'bg.png','mimeType':'image/png','buffer':solid('#314151')})
        page.wait_for_selector('.basic-wallpaper')
        page.fill('#basic-opacity','100')
        page.click('#tab-export')
        with page.expect_download() as result:
            page.click('#export-button')
        with Image.open(result.value.path()) as image:
            assert image.getpixel((10,10))[:3] == (49,65,81)
        with page.expect_download() as result:
            page.click('#project-export')
        with ZipFile(result.value.path()) as archive:
            assert len([n for n in archive.namelist() if n.startswith('assets/')]) == 13
        page.click('#tab-theme')
        page.click('#basic-clear')
        assert not page.locator('.basic-wallpaper').count()
        page.click('#tab-export')
        page.set_input_files('#project-import', {'name':'test.zip','mimeType':'application/zip','buffer':result.value.path().read_bytes()})
        page.wait_for_selector('.basic-wallpaper')
        page.click('#tab-theme')
        page.click('[data-theme=chroma]')
        page.wait_for_selector('.color-key i')
        order = lambda: page.evaluate('getCurrentChartSnapshot().items.map(i=>Number(i.name.split(" ").at(-1)))')
        assert order() == [2,6,10,1,5,9,0,4,8,3,7,11], order()
        page.select_option('#chroma-sort', 'light')
        assert order()[:3] == [3,7,11]
        page.click('[data-theme=vinyl]')
        assert order() == list(range(12))
        page.click('#tab-layout')
        page.uncheck('#poster-ranks')
        for ratio in ['portrait','square','wide']:
            page.select_option('#poster-ratio',ratio)
            assert page.evaluate("""() => [...document.querySelectorAll('.poster-caption')].every(c=>{
              const [song,artist] = c.children;
              const st=getComputedStyle(song);
              return song.clientHeight>=parseFloat(st.lineHeight)-1 &&
                artist.getBoundingClientRect().bottom<=c.getBoundingClientRect().bottom+1;
            })"""), ratio
        page.click('#tab-theme')
        page.click('[data-theme=annual]')
        for theme in ['01','02']:
            page.click('#tab-theme')
            page.click(f'[data-issue-theme="{theme}"]')
            # The wave moves across the open margin, while its leftmost
            # pixels stay filled. Stop one sample before the first sleeve.
            edge_width = 4
            if theme == '01':
                poster = page.locator('#poster-mount .poster').bounding_box()
                grid = page.locator('#poster-mount .issue-stage .poster-grid').bounding_box()
                edge_width = int(160 * (grid['x'] - poster['x']) / poster['width']) - 1
                assert edge_width > 0
            page.click('#page-next')
            page.click('#tab-export')
            page.select_option('#export-scope','all')
            with page.expect_download(timeout=20000) as result:
                page.click('#motion-export')
            assert result.value.suggested_filename.endswith(('.mp4','.webm'))
            page.wait_for_function("document.querySelector('#export-downloads video')?.readyState>=2")
            assert page.locator('.issue-lead').count() == 1
            video = page.locator('#export-downloads video')
            stats = video.evaluate("""async (v,edgeWidth)=>{
              const ctx=document.createElement('canvas').getContext('2d');
              ctx.canvas.width=160;ctx.canvas.height=90;
              const frame=async t=>{
                const ready=new Promise(resolve=>v.onseeked=resolve);
                v.currentTime=t; await ready;
                ctx.drawImage(v,0,0,160,90);
                return ctx.getImageData(0,0,160,90).data;
              };
              const a=await frame(.02), b=await frame(1), c=await frame(3.92);
              function error(other){return a.reduce((sum,x,i)=>sum+Math.abs(other[i]-x),0)/a.length}
              const edge = data => data.filter((_,i)=>Math.floor(i/4)%160<edgeWidth);
              const start=edge(a), middle=edge(b);
              const background=start.reduce((sum,x,i)=>sum+Math.abs(middle[i]-x),0)/start.length;
              return [v.videoWidth,v.videoHeight,v.duration,error(b),error(c),background];
            }""",edge_width)
            print(engine,'video dimensions, duration, motion, loop error, edge motion',stats,flush=True)
            assert stats[:2] == [1600,900] and 3.75 < stats[2] < 4.25
            assert stats[3] > 8 and stats[4] < 3
            assert stats[5] > 5
            page.click('#status-close')
        assert not errors, errors
        print('PASS', engine, 'background, album title, colors, vinyl type and motion cover')
