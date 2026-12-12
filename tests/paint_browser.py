"""Exercise WebKit's nested image decode race with distinct, large cover files."""
from io import BytesIO
from urllib.parse import parse_qs, urlsplit
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers

def make_cover(index):
    # Each distinct file has a unique solid center for checking the actual
    # saved pixels. Noise keeps the rest from compressing into a tiny fixture.
    img = Image.effect_noise((1200,1200), 60).convert('RGB')
    img.paste(colors[index], (300,300,900,900))
    buf = BytesIO()
    fmt = 'PNG' if index == 4 else 'JPEG'
    img.save(buf, fmt, quality=84)
    return buf.getvalue(), 'image/' + fmt.lower()

colors = [(16+i*18, 40, 230-i*17) for i in range(12)]
files = [make_cover(i) for i in range(12)]

def serve(route):
    source = parse_qs(urlsplit(route.request.url).query).get('url',[route.request.url])[0]
    body, mime = files[int(urlsplit(source).path[1:-4])]
    route.fulfill(body=body, content_type=mime)

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page = browser.new_page(viewport={'width':1440,'height':940})
        page.route('https://**', lambda r:r.abort())
        page.route('**/api/cover?*',serve)
        page.goto('http://127.0.0.1:8000')
        page.click('#welcome-demo')
        page.wait_for_selector('.poster-item')
        page.evaluate("""async () => {
          const state=getProjectState();
          state.playlist.items=state.playlist.items.slice(0,12).map((item,i)=>({
            ...item, album:{...item.album, cover:'https://p1.music.126.net/'+i+'.jpg'}
          }));
          await loadProjectState(state);
        }""")
        page.click('#tab-layout')
        page.select_option('#poster-ratio','square')
        page.click('#tab-theme')
        page.click('[data-theme=seasonal]')
        page.click('[data-season=spring]')
        centers = page.evaluate("""() => {
          const p=document.querySelector('.poster').getBoundingClientRect();
          return [...document.querySelectorAll('.poster-cover')].map(el=>{
            const r=el.getBoundingClientRect();
            return [Math.round((r.x+r.width/2-p.x)*3200/p.width),
                    Math.round((r.y+r.height/2-p.y)*3200/p.height)];
          });
        }""")
        assert len(centers)==12
        for attempt in range(2):
            with page.expect_download(timeout=45000) as saved:
                page.click('#export-primary')
            result=Image.open(saved.value.path()).convert('RGB')
            assert result.size == (3200,3200)
            for i,center in enumerate(centers):
                pixel=result.getpixel(tuple(center))
                assert max(abs(a-b) for a,b in zip(pixel,colors[i]))<6, (engine,attempt,i,pixel)
        print('PASS',engine,'two 3200px spring exports, all 12 large JPEG/PNG covers',flush=True)
