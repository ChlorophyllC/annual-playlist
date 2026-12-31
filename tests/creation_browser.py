"""Local layers, page scopes, touch tools, layered PSD and project round trip."""
from io import BytesIO
import json
import os
from pathlib import Path
from zipfile import ZipFile
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from browser_config import browsers


def png(image):
    buf = BytesIO()
    image.save(buf, 'PNG')
    return buf.getvalue()


art = Image.new('RGBA', (160, 100))
art.paste('#ed4b28', (0, 0, 110, 100))
upload = dict(name='花.png', mimeType='image/png', buffer=png(art))
cover = png(Image.new('RGB', (50, 50), '#114466'))


def check(browser, engine, mobile):
    p = browser.new_page(viewport=dict(width=390, height=844) if mobile else dict(width=1440, height=950), has_touch=mobile)
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda e: (errors.append(str(e)), print(e)))
    p.route('https://**', lambda r: r.abort())
    p.route('**/analytics.js', lambda r: r.fulfill(body='', content_type='application/javascript'))
    for route in ['https://*.music.126.net/**', '**/api/cover?*']:
        p.route(route, lambda r: r.fulfill(body=cover, content_type='image/png'))
    p.goto('http://127.0.0.1:8000/')
    p.click('#welcome-demo')
    p.wait_for_selector('.poster-item')
    p.evaluate("""async()=>{
      const state=getProjectState();
      state.playlist.items=state.playlist.items.slice(0,30);
      state.design.perPage=12;
      await loadProjectState(state);
    }""")
    click = p.tap if mobile else p.click
    if mobile:
        click('#collapse-preview')
    click('#mode-create')
    if mobile:
        click('#show-layers')
    click('#print-layers summary')
    click('[data-group=artists]')
    artist = p.locator('.poster-artist').first
    assert not artist.is_visible()
    click('#history-undo')
    assert artist.is_visible()
    click('#history-redo')
    assert not artist.is_visible()
    click('#page-next')
    assert artist.is_visible()
    click('#page-prev')
    assert not artist.is_visible()
    click('[data-group=artists]')
    click('#print-layers summary')
    p.set_input_files('#custom-image', upload)
    p.wait_for_selector('.creative-item')
    for scope, counts in [('all',[1,1,1]), ('front',[1,0,0]), ('inner',[0,1,1]), ('page',[1,0,0])]:
        p.select_option('#custom-scope',scope)
        assert p.evaluate('[1,2,3].map(n=>Creation.snapshot(n).length)') == counts
    p.select_option('#custom-scope', 'custom')
    click('#scope-pages button:nth-child(3)')
    click('#page-next')
    assert p.locator('.creative-item').count() == 0
    click('#page-next')
    p.wait_for_selector('.creative-item')
    click('#page-prev')
    click('#page-prev')
    click('#flip-x')
    el = p.locator('.creative-item')
    for handle, key, initial in [('resize','width',25),('rotate','rotation',0)]:
        grip = p.locator(f'[data-handle={handle}]').bounding_box()
        gx, gy = grip['x']+grip['width']/2, grip['y']+grip['height']/2
        p.mouse.move(gx,gy)
        p.mouse.down()
        p.mouse.move(gx+24,gy+28,steps=5)
        p.mouse.up()
        assert p.evaluate(f'Creation.snapshot(1)[0].{key}') != initial
        click('#history-undo')
        assert p.evaluate(f'Creation.snapshot(1)[0].{key}') == initial
    box = el.bounding_box()
    p.keyboard.down("Alt")
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x+42, y-55, steps=5)
    p.mouse.up()
    p.keyboard.up("Alt")
    assert abs(el.bounding_box()['x'] - box['x'] - 42) < 1
    click('#custom-text-add')
    p.fill('#custom-text', '你好 🎧')
    p.locator('#custom-text').blur()
    p.fill('#layer-opacity', '70')
    p.fill('#layer-rotation', '-18')
    click('#layer-copy')
    click('#history-undo')
    assert p.locator('.creative-item').count() == 2
    click('#history-redo')
    click('#layer-down')
    click('#layer-up')
    if mobile:
        click('#show-layers')
    click('.layer-row:first-child button:nth-child(3)')
    assert p.is_disabled('#layer-delete')
    click('.layer-row:first-child button:nth-child(2)')
    assert p.locator('.creative-item').count() == 2
    click('.layer-row:nth-child(2) button:first-child')
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    out = os.environ.get('CREATION_OUTPUT')
    if out:
        p.screenshot(path=f'{out}/{engine}-{mobile}.png')
    assert p.locator('.creative-canvas').bounding_box()['width'] > 200
    layers = p.evaluate('getProjectState().playlist.customElements')
    assert layers[0]['pages'] == [1,3] and layers[0]['flipX']
    assert layers[1]['opacity'] == 70 and layers[1]['rotation'] == -18
    assert layers[2]['hidden'] and layers[2]['locked']
    click('#create-export')
    p.wait_for_selector('#export-format')
    if not mobile:
        p.select_option('#export-quality', '1600')
        images = {}
        for fmt in ['png','psd']:
            p.select_option('#export-format', fmt)
            with p.expect_download(timeout=20000) as download:
                p.click('#export-button')
            assert download.value.suggested_filename.endswith('.'+fmt)
            if out:
                download.value.save_as(f'{out}/{engine}.{fmt}')
            images[fmt] = Image.open(download.value.path()).convert('RGB')
        raw = Path(download.value.path()).read_bytes()
        for group in ['主标题','作品名与短评','音乐人','作品封面','创作图层']:
            assert group.encode('utf-16-be') in raw
        assert raw.count(b'8BIMlsct') >= 10
        # Optional independent check of the layers rather than the flat preview.
        try:
            from psd_tools import PSDImage
        except ImportError:
            pass
        else:
            doc = PSDImage.open(BytesIO(raw))
            groups = {layer.name:layer for layer in doc if layer.is_group()}
            assert all(len(groups[key]) == 12 for key in ('作品封面','作品名与短评','音乐人'))
            custom = groups['创作图层']
            assert [layer.name for layer in custom] == ['花.png','你好 🎧','你好 🎧']
            assert custom[1].opacity == 179 and not custom[2].visible
            delta = ImageChops.difference(doc.composite(force=True).convert('RGB'),images['png'])
            assert max(high for low, high in delta.getextrema()) <= 4
        assert images['png'].size == (1200,1600)
        assert ImageChops.difference(images['png'], images['psd']).getbbox() is None
        x,y = round(layers[0]['x']*12), round(layers[0]['y']*16)
        assert images['png'].getpixel((x+100,y)) == (237,75,40)
        assert images['png'].getpixel((x-100,y)) != (237,75,40)
        p.uncheck('#psd-detail')
        p.select_option('#export-scope','all')
        with p.expect_download(timeout=30000) as download:
            p.click('#export-button')
        with ZipFile(download.value.path()) as archive:
            assert len(archive.namelist()) == 3
            for filename, count in zip(archive.namelist(), [4,1,2]):
                assert filename.endswith('.psd')
                raw = archive.read(filename)
                assert raw[:4] == b'8BPS'
                # PSD v1 header, two empty sections, mask and layer lengths.
                assert int.from_bytes(raw[42:44], 'big') == count
        with p.expect_download() as download:
            p.click('#project-export')
        path = download.value.path()
        with ZipFile(path) as project:
            config = json.loads(project.read('project.json'))
            assert config['playlist']['customElements'][0]['data'] in project.namelist()
        p.click('#mode-create')
        p.click('.layer-row:has(img) button:first-child')
        p.click('#layer-delete')
        p.click('#create-export')
        p.set_input_files('#project-import', dict(name='test.annual.zip', mimeType='application/zip', buffer=Path(path).read_bytes()))
        p.wait_for_function('Creation.snapshot(1).length===3')
        assert p.evaluate('getProjectState().playlist.customElements') == layers
    p.reload()
    p.wait_for_selector('.creative-item')
    assert p.evaluate('getProjectState().playlist.customElements') == layers
    click('#welcome-enter')
    click('.app-bar [data-enter-playback]')
    click('#room-create')
    p.wait_for_selector('.creating #add-image')
    click('#mode-edit')
    click('#tab-layout')
    for ratio in ['wide','square','portrait']:
        p.select_option('#poster-ratio',ratio)
        w = p.locator('.creative-canvas').bounding_box()['width']
        assert abs(p.locator('.creative-item').first.bounding_box()['width'] - w/4) < 1
    click('#tab-theme')
    click('[data-theme=annual]')
    click('#motion-preview')
    p.wait_for_selector('#motion-dialog[open]', timeout=15000)
    p.wait_for_function("""() => {
        const c=document.querySelector('#motion-dialog canvas'), l=Creation.snapshot(1)[0];
        const [r,g,b]=c.getContext('2d').getImageData(c.width*l.x/100,c.height*l.y/100,1,1).data;
        return r===237 && g===75 && b===40;
    }""")
    p.keyboard.press('Escape')
    assert not errors, errors
    print(engine, 'mobile' if mobile else 'desktop', 'OK')
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        for name, browser in browsers(pw):
            for small in [False, True]:
                check(browser, name, small)
