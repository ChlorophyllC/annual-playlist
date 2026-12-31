"""Exercise native stacking with actual exported pixels, masks and per-page limits."""
import os
from io import BytesIO
from zipfile import ZipFile
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from browser_config import browsers
from creation_browser import png, cover


def check(browser, engine):
    p = browser.new_page(viewport=dict(width=1440, height=950))
    p.set_default_timeout(7000)
    errors = []
    p.on('pageerror', lambda e: (errors.append(str(e)),print(e)))
    p.route('https://**', lambda r: r.abort())
    p.route('**/analytics.js', lambda r: r.fulfill(body='', content_type='application/javascript'))
    for route in ['https://*.music.126.net/**','**/api/cover?*']:
        p.route(route, lambda r:r.fulfill(body=cover,content_type='image/png'))
    p.goto('http://127.0.0.1:8000/')
    p.click('#welcome-demo')
    p.wait_for_selector('.poster-item')
    p.evaluate("""async()=>{
      const s=getProjectState();
      s.playlist.items=s.playlist.items.slice(0,30);
      s.design.perPage=12;
      await loadProjectState(s);
    }""")
    p.click('#mode-create')
    p.set_input_files('#custom-image',dict(name='solid.png',mimeType='image/png',
                                        buffer=png(Image.new('RGB',(140,180),'#ed4b28'))))
    p.fill('#layer-width','100')
    p.locator('#layer-width').blur()
    key=p.locator('.poster-cover').nth(4).get_attribute('data-part-key')
    points=p.evaluate("""()=> {
      const b=document.querySelector('.creative-canvas').getBoundingClientRect();
      return [...document.querySelectorAll('.poster-cover')].slice(3,6).map(el=>{
        const r=el.getBoundingClientRect();
        return [(r.left+r.width/2-b.left)/b.width,(r.top+r.height/2-b.top)/b.height];
      });
    }""")
    p.select_option('#under-target',key)
    p.wait_for_selector('.print-plate')
    p.click('#deselect-layer')
    out=os.getenv('CREATION_OUTPUT')
    if out:
        p.screenshot(path=f'{out}/{engine}-ordered.png')
    def samples(img):
        return [img.getpixel((int(x*img.width),int(y*img.height))) for x,y in points]
    expected=[(237,75,40),(17,68,102),(17,68,102)]
    screen=Image.open(BytesIO(p.locator('#poster-mount').screenshot())).convert('RGB')
    assert samples(screen)==expected,(samples(screen),points)
    p.click('#create-export')
    p.select_option('#export-quality','1600')
    for fmt in ['png','psd']:
        p.select_option('#export-format',fmt)
        with p.expect_download(timeout=20000) as download:
            p.click('#export-button')
        im=Image.open(download.value.path()).convert('RGB')
        if out: im.save(f'{out}/{engine}-ordered-{fmt}.png')
        assert samples(im)==expected,(fmt,samples(im))
        if fmt=='png': flat=im
        else: assert not ImageChops.difference(flat,im).getbbox()
    print(engine,'ordered renders OK')
    p.click('#mode-create')
    p.click('.layer-row button:first-child')
    # Simulate clipboard events without changing the machine clipboard.
    p.evaluate('''()=>{
      window.localClipboard=new DataTransfer();
      document.body.dispatchEvent(new ClipboardEvent("copy",{bubbles:true,clipboardData:localClipboard}));
    }''')
    p.click('#page-next')
    p.evaluate('''()=>document.body.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,clipboardData:localClipboard}))''')
    assert p.evaluate('Creation.snapshot(2)[0].kind')=='image'
    p.click('#page-prev')
    p.click('.layer-row button:first-child')
    p.click('#edit-paint')
    p.click('[data-tool=wand]')
    p.click('#paint-preview')
    def alpha():
        return p.evaluate("document.querySelector('#paint-preview').getContext('2d').getImageData(70,90,1,1).data[3]")
    assert alpha()==0
    p.click('#paint-undo')
    assert alpha()==255
    p.click('[data-tool=pen]')
    box=p.locator('#paint-preview').bounding_box()
    for x,y in [(10,10),(box['width']*.7,10),(10,box['height']*.6)]:
        p.click('#paint-preview',position=dict(x=x,y=y))
    p.click('#pen-end')
    p.click('#paint-apply')
    p.wait_for_function("!!Creation.snapshot(1)[0].mask")
    p.click('.fx-panel:first-of-type summary')
    p.select_option('#layer-blend','multiply')
    p.fill('#layer-stroke','2')
    p.click('#tone-panel summary')
    p.fill('#layer-warmth','42')
    p.click('#new-drawing')
    p.click('[data-tool=fill]')
    p.click('#paint-preview')
    assert alpha()==255
    p.click('[data-tool=shape]')
    p.select_option('#paint-shape','star')
    p.fill('#paint-color','#ffff00')
    box=p.locator('#paint-preview').bounding_box()
    p.mouse.move(box['x']+20,box['y']+20)
    p.mouse.down()
    p.mouse.move(box['x']+box['width']-20,box['y']+box['height']-20,steps=5)
    p.mouse.up()
    if out: p.screenshot(path=f'{out}/{engine}-drawing.png')
    p.click('#paint-apply')
    p.click('#multi-toggle')
    p.locator('.layer-row button:first-child').nth(1).click()
    p.click('#group-link')
    state=p.evaluate("Creation.snapshot(1)")
    assert state[0]['group']==state[1]['group'] and state[0]['warmth']==42
    assert state[0]['blend']=='multiply'
    b=p.locator('.creative-item').last.bounding_box()
    x,y=b['x']+b['width']/2,b['y']+b['height']/2
    p.mouse.move(x,y)
    p.mouse.down()
    p.mouse.move(x+30,y+25,steps=5)
    p.mouse.up()
    state=p.evaluate('Creation.snapshot(1)')
    assert state[0]['x']==state[1]['x'] and state[1]['x']>51
    p.click('#create-export')
    for fmt in ['png','psd']:
        p.select_option('#export-format',fmt)
        with p.expect_download(timeout=20000) as image:
            p.click('#export-button')
        result=Image.open(image.value.path()).convert('RGB')
        if fmt=='png':
            flat=result
            assert result.getpixel((round(state[1]['x']*12),round(state[1]['y']*16)))==(255,255,0)
        else:
            assert not ImageChops.difference(flat,result).getbbox()
            assert b'8BIMmul ' in Path(image.value.path()).read_bytes()
    with p.expect_download() as download:
        p.click('#project-export')
    buf=Path(download.value.path()).read_bytes()
    with ZipFile(BytesIO(buf)) as z:
        assert b'data:image/png' not in z.read('project.json')
    p.set_input_files('#project-import',dict(name='layers.annual.zip',mimeType='application/zip',buffer=buf))
    p.wait_for_selector('.creative-item canvas')
    p.wait_for_function('!!document.querySelector(".print-plate")')
    assert p.evaluate('Creation.snapshot(1)')==state
    assert p.evaluate("""()=>{
        const items=Array.from({length:60},(_,n)=>({kind:'text',page:n<30?1:2,scope:'page'}));
        if (Creation.normalize(items).length!==60) return false;
        items[0].scope='all';
        try { Creation.normalize(items); } catch {return true;}
        return false;
    }""")
    if p.is_visible('#mode-edit:enabled'):
        p.click('#mode-edit')
    p.click('#tab-theme')
    p.click('[data-theme=annual]')
    p.click('#issue-headline-edit')
    p.fill('#headline-text','THIS YEAR\nIN MUSIC')
    p.click('#headline-dialog button[type=submit]')
    p.click('#mode-create')
    p.click('#print-layers summary')
    def snap():
        return Image.open(BytesIO(p.locator('#poster-mount').screenshot())).convert('RGB')
    p.wait_for_function('document.querySelector(".creative-item canvas")?.width>0')
    p.evaluate("Promise.all([...document.querySelectorAll('#poster-mount img')].map(img=>img.decode().catch(()=>{})))")
    before=snap()
    p.click('[data-group=titles]')
    assert ImageChops.difference(before,snap()).getbbox()
    p.click('[data-group=titles]')
    after=snap()
    if out:
        before.save(f'{out}/{engine}-initial.png')
        after.save(f'{out}/{engine}-restored.png')
    delta=ImageChops.difference(before,after)
    assert max(high for _,high in delta.getextrema()) <= 5,delta.getextrema()
    # Change the period directly on the canvas while the headline is hidden.
    p.click('[data-group=titles]')
    p.click('#mode-edit')
    p.locator('.issue-number').first.fill('Summer')
    assert not p.locator('.issue-panel svg[role=button]').first.is_visible()
    p.click('#mode-create')
    p.click('[data-group=titles]')
    assert p.locator('.issue-panel svg[role=button]').first.is_visible()
    assert not errors,errors
    print(engine,'mask, shape, grouping, archive, limits and headline OK')
    p.close()


with sync_playwright() as pw:
    for name,browser in browsers(pw):
        check(browser,name)
