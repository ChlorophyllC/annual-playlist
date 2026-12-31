"""Direct drawing, type matching, inspector layout and full-quality slider release."""
import os
from PIL import Image
from browser_config import browsers
from creation_browser import cover, png
from playwright.sync_api import sync_playwright


def check(browser,engine,mobile):
    p=browser.new_page(viewport=dict(width=390,height=844) if mobile else dict(width=1440,height=950),has_touch=mobile)
    errors=[]
    p.on('pageerror',lambda e:(print(e),errors.append(str(e))))
    p.set_default_timeout(6000)
    p.route('https://**',lambda r:r.abort())
    p.route('**/analytics.js',lambda r:r.fulfill(body='',content_type='application/javascript'))
    for route in ['https://*.music.126.net/**','**/api/cover?*']:
        p.route(route,lambda r:r.fulfill(body=cover,content_type='image/png'))
    p.goto('http://127.0.0.1:8000/')
    click=p.tap if mobile else p.click
    click('#welcome-demo')
    p.wait_for_selector('.poster-item')
    click('#mode-create')
    click('#custom-text-add')
    message='X'*120
    p.fill('#custom-text',message)
    p.locator('#custom-text').blur()
    assert p.locator('#layer-font optgroup').first.get_attribute('label')=='本页正在使用'
    assert p.locator('#layer-font option').count()>=13
    p.select_option('#layer-font','times')
    click('#layer-italic')
    assert p.evaluate('Creation.snapshot(1)[0].font==="times"&&Creation.snapshot(1)[0].italic')
    for width in ([320,390] if mobile else [910,1024,1440]):
        p.set_viewport_size(dict(width=width,height=844 if mobile else 950))
        p.wait_for_timeout(90)
        for target in ['#creation-properties','#layer-settings','#text-properties','#layer-panel','body']:
            overflow=p.locator(target).evaluate('el=>el.scrollWidth-el.clientWidth')
            assert overflow<=1,(target,width,overflow)
    click('#layer-delete')
    click('#add-paint')
    p.wait_for_selector('#poster-mount #paint-preview')
    p.fill('#paint-color','#fe3300')
    p.wait_for_function('''()=>{
        const stage=document.querySelector('.stage__canvas'),r=document.querySelector('#paint-preview').getBoundingClientRect();
        return Math.abs(r.width-Math.min(stage.clientWidth-20,(stage.clientHeight-20)*.75))<1;
    }''')
    r=p.locator('#paint-preview').bounding_box()
    x,y=r['x']+r['width']*.25,r['y']+r['height']*.4
    if mobile:
        p.touchscreen.tap(x,y)
    else:
        p.mouse.move(x-28,y-7)
        p.mouse.down()
        p.mouse.move(x+28,y+7,steps=9)
        p.mouse.up()
    assert p.evaluate('Creation.snapshot(1).length')==0
    click('#move-tool')
    p.wait_for_selector('.creative-item img')
    item=p.evaluate('Creation.snapshot(1)[0]')
    assert abs(item['x']-25)<1 and abs(item['y']-40)<1,(item['x'],item['y'])
    assert item['width']<20
    click('#layer-delete')
    p.set_input_files('#custom-image',dict(name='X'*90+'.png',mimeType='image/png',
                        buffer=png(Image.new('RGB',(2300,1700),'#606060'))))
    p.wait_for_selector('.creative-item img')
    click('#tone-panel summary')
    p.fill('#layer-warmth','39')
    assert p.inner_text('#warmth-output')=='+39'
    p.wait_for_function("document.querySelector('.creative-item canvas')?.width===2300")
    tracks=[p.locator('#layer-'+key).bounding_box() for key in ['brightness','contrast','saturation','warmth']]
    assert all(abs(t['x']-tracks[0]['x'])<.1 and abs(t['width']-tracks[0]['width'])<.1 for t in tracks)
    out=os.getenv('CREATION_OUTPUT')
    if out:p.screenshot(path=f'{out}/tone-{engine}-{mobile}.png')
    if mobile:click('#warmth-output')
    else:p.dblclick('#layer-warmth')
    assert p.evaluate('Creation.snapshot(1)[0].warmth')==0
    p.evaluate("""()=>{
      const el=document.querySelector('#layer-brightness');
      el.value=25;el.dispatchEvent(new Event('input'));
    }""")
    p.wait_for_function("document.querySelector('.creative-item canvas')?.width<=560")
    p.dispatch_event('#layer-brightness','change')
    p.wait_for_function("document.querySelector('.creative-item canvas')?.width===2300")
    click('#reset-tone')
    p.fill('#layer-rotation','90')
    click('#flip-x')
    click('#add-paint')
    p.wait_for_selector('#paint-preview')
    p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
    b=p.locator('#paint-preview').bounding_box()
    # A stroke at screen top should land on the source's right after rotation and mirroring.
    p.mouse.click(b['x']+b['width']/2,b['y']+b['height']*.25)
    assert p.evaluate("""()=>{
      const c=document.querySelector('#paint-preview');
      return c.getContext('2d').getImageData(1725,850,1,1).data[0]>180;
    }"""),b
    if out:p.screenshot(path=f'{out}/ink-{engine}-{mobile}.png')
    click('#paint-cancel')
    assert p.evaluate('Creation.snapshot(1)[0].rotation')==90
    assert not errors,errors
    print(engine,mobile,'toolbar, drawing, fonts, layout, sliders OK')
    p.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        for engine,browser in browsers(pw):
            for mobile in (False,True):
                check(browser,engine,mobile)
