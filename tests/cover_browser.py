"""Failed cover requests must not silently become placeholders in downloads."""
from collections import Counter
from io import BytesIO
from urllib.parse import urlsplit, parse_qs
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers

buf = BytesIO()
Image.new('RGB', (48,48), '#cd2850').save(buf,'JPEG')
def valid(route):
    route.fulfill(body=buf.getvalue(), content_type='image/jpg',
                  headers={'Access-Control-Allow-Origin':'*'})

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page = browser.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        page.set_default_timeout(12500)
        page.route('https://static.cloudflareinsights.com/**', lambda r:r.abort())
        calls, downloads = Counter(), []
        page.on('download', lambda d: downloads.append(d))
        def proxy(route):
            url = parse_qs(urlsplit(route.request.url).query)['url'][0]
            calls['proxy'] += 1
            if '/1.jpg' in url:
                route.fulfill(content_type='image/jpeg',body=b'incomplete')
            elif '/2.jpg' in url:
                route.abort('timedout')
            elif '/3.jpg' in url:
                route.fulfill(status=503)
            else:
                valid(route)
        blocked = True
        def cdn(route):
            if route.request.resource_type == 'image':
                return valid(route)
            url = urlsplit(route.request.url)
            assert 'param=' in url.query
            calls[url.path] += 1
            if (url.path == '/2.jpg' and calls[url.path] == 1) or (blocked and url.path == '/3.jpg'):
                return route.abort()
            valid(route)
        page.route('**/api/cover?*',proxy)
        page.route('https://*.music.126.net/**',cdn)
        page.goto('http://127.0.0.1:8000')
        page.click('#welcome-demo')
        page.wait_for_selector('.poster-item')
        page.evaluate("""async () => {
          const state=getProjectState();
          state.playlist.items=state.playlist.items.slice(0,6).map((item,i)=>({
            ...item, name:'Song '+i, album:{...item.album, cover:'https://p1.music.126.net/'+(i===5?3:i)+'.jpg'}
          }));
          await loadProjectState(state);
        }""")
        page.click('#tab-export')
        page.select_option('#export-quality','1600')
        page.click('#export-button')
        page.wait_for_selector('#cover-warning[open]')
        assert not downloads
        assert page.locator('#cover-warning-items li').all_text_contents()==['4. Song 3','6. Song 5']
        assert calls == {'proxy':5,'/1.jpg':1,'/2.jpg':2,'/3.jpg':2}, calls
        blocked = False
        with page.expect_download() as saved:
            page.click('#cover-warning button[value=retry]')
        assert calls == {'proxy':6,'/1.jpg':1,'/2.jpg':2,'/3.jpg':3}, calls
        img = Image.open(saved.value.path()).convert('RGB')
        for x,y in page.evaluate("""() => {
          const p=document.querySelector('.poster').getBoundingClientRect();
          return [...document.querySelectorAll('.poster-cover')].map(el=>{
            const r=el.getBoundingClientRect();
            return [(r.x+r.width/2-p.x)/p.width,(r.y+r.height/2-p.y)/p.height];
          });
        }"""):
            red,green,blue = img.getpixel((round(x*img.width),round(y*img.height)))
            assert red>180 and green<70 and blue<110
        blocked = True
        page.click('#export-button')
        page.wait_for_selector('#cover-warning[open]')
        page.keyboard.press('Escape')
        page.wait_for_selector('#export-button:enabled')
        assert len(downloads)==1 and page.locator('#export-downloads a').count()==0
        print('PASS',engine,'bad image, timeout, fallback, retry, deduplication, saved pixels, cancel',flush=True)

        # A valid HTML preview may contain control characters that break the
        # exported XML, even in hidden title attributes. Keep the draft intact.
        page.evaluate(r"""async () => {
          const state = getProjectState();
          Object.assign(state.design, {theme:'chroma', chartType:'albums', infoMode:'list', perPage:'all'});
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 16;
          const cover = canvas.toDataURL();
          state.playlist.items = Array.from({length:36}, (_,i) => ({
            id:i+1, matched:true, name:'Song '+i, artists:[{name:'A & B'}],
            album:{id:100+i,name:i===4?'专辑\u000b🎧':'Album '+i,cover}
          }));
          await loadProjectState(state);
        }""")
        page.wait_for_function("!CoverColors.busy")
        with page.expect_download() as saved:
            page.click('#export-button')
        assert Image.open(saved.value.path()).size == (1200,1600)
        assert page.evaluate('getProjectState().playlist.items[4].album.name') == '专辑\x0b🎧'

        # Embedded data URLs do not pass through the network retry path.
        page.evaluate("""async () => {
          const state = getProjectState();
          state.playlist.items[2].album.cover='data:image/jpeg;base64,Zm9v';
          state.design.chromaSort='original';
          await loadProjectState(state);
        }""")
        page.wait_for_function("!CoverColors.busy")
        page.click('#export-button')
        page.wait_for_selector('#cover-warning[open]')
        assert page.locator('#cover-warning-items li').all_text_contents() == ['3. Album 2']
        page.click('#cover-warning button[value=cancel]')
        page.wait_for_selector('#export-button:enabled')
        assert len(downloads) == 2
        print('PASS', engine, '36-album XML export, preserved text, invalid embedded cover warning', flush=True)
