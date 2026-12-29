"""Check regular wallpaper modes, actual preview/export pixels and project isolation."""
from io import BytesIO
import json
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers


def png(image):
    buf = BytesIO()
    image.save(buf, 'PNG')
    return buf.getvalue()


colors = [(205, 45, 70), (175, 220, 97), (30, 70, 200), (235, 160, 25)]
stripes = Image.new('RGB', (800, 400))
for i, color in enumerate(colors):
    stripes.paste(color, (200*i, 0, 200*i+200, 400))
upload = {'name':'stripes.png', 'mimeType':'image/png', 'buffer':png(stripes)}
cover = png(Image.new('RGB', (50, 50), '#114466'))


def check_pixels(image, expected):
    for x, index in zip([.03, .18, .43, .68, .93], expected):
        actual = image.getpixel((round(x*image.width), round(.009*image.height)))[:3]
        assert max(abs(a-b) for a, b in zip(actual, colors[index])) < 5, (image.size, x, actual, index)


with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        p = browser.new_page(viewport={'width':1440, 'height':960})
        p.set_default_timeout(10000)
        errors = []
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.route('https://**', lambda r: r.abort())
        p.route('**/analytics.js', lambda r: r.fulfill(body='', content_type='application/javascript'))
        for route in ['https://*.music.126.net/**', '**/api/cover?*']:
            p.route(route, lambda r: r.fulfill(body=cover, content_type='image/png'))
        p.goto('http://127.0.0.1:8000/')
        p.click('#welcome-demo')
        p.wait_for_selector('.poster-item')
        p.click('#tab-theme')
        for theme in ['basic', 'chroma', 'editorial', 'vinyl', 'swiss', 'gallery', 'seasonal']:
            p.click(f'[data-theme="{theme}"]')
            assert p.is_visible('#basic-upload') and not p.is_visible('#wallpaper-options')
            assert p.is_visible('#basic-color') == (theme == 'basic')
        for season in ['spring', 'summer', 'autumn', 'winter']:
            p.click(f'[data-season="{season}"]')
            assert not p.locator('.poster-wallpaper').count()
            p.set_input_files('#basic-upload', upload)
            p.wait_for_selector(f'.poster--{season} .poster-wallpaper')
            assert p.locator('.poster .theme-decoration').count()
            p.fill('#basic-opacity', '33')
        p.click('[data-theme=annual]')
        assert not p.is_visible('#basic-upload') and not p.locator('.poster-wallpaper').count()
        p.click('[data-theme=gallery]')
        p.set_input_files('#basic-upload', upload)
        p.wait_for_selector('.poster--gallery .poster-wallpaper')
        p.fill('#basic-opacity', '100')
        assert p.input_value('#wallpaper-mode') == 'cover'
        for mode, expected in [('cover',[1,1,1,2,2]), ('fill',[0,0,1,2,3]), ('tile',[0,2,2,2,2])]:
            p.select_option('#wallpaper-mode', mode)
            assert p.is_visible('#wallpaper-size') == (mode == 'tile')
            check_pixels(Image.open(BytesIO(p.locator('#poster-mount .poster').screenshot())), expected)
            p.click('#tab-export')
            with p.expect_download() as download:
                p.click('#export-button')
            with Image.open(download.value.path()) as image:
                assert image.size == (2400,3200)
                check_pixels(image, expected)
            p.click('#tab-theme')
        p.fill('#wallpaper-size', '40')
        p.click('[data-variant=simple]')
        assert p.evaluate("captureChartPages(true).snapshots.every(s => s.poster.querySelector('.poster-wallpaper').style.backgroundSize.startsWith('40%'))")
        p.click('#tab-export')
        with p.expect_download() as download:
            p.click('#project-export')
        archive = download.value.path().read_bytes()
        with ZipFile(BytesIO(archive)) as z:
            project = json.loads(z.read('project.json'))
            for theme in ['gallery','spring','summer','autumn','winter']:
                assert project['playlist'][theme+'Background'] in z.namelist()
        p.click('#tab-theme')
        p.click('#basic-clear')
        assert not p.locator('.poster-wallpaper').count()
        p.click('#tab-export')
        p.set_input_files('#project-import', {'name':'bg.zip','mimeType':'application/zip','buffer':archive})
        p.wait_for_selector('.poster--gallery .poster-wallpaper')
        p.click('#tab-theme')
        assert p.input_value('#wallpaper-mode') == 'tile' and p.input_value('#wallpaper-size') == '40'
        p.click('[data-theme=seasonal]')
        assert p.input_value('#basic-opacity') == '33' and p.input_value('#wallpaper-mode') == 'cover'
        p.click('#basic-clear')
        p.click('[data-season=spring]')
        assert p.locator('.poster--spring .poster-wallpaper').count() == 1
        assert not errors, errors
        print('PASS', engine, 'regular wallpapers, layout modes, 3200px PNGs and project ZIP', flush=True)
