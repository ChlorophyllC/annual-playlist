"""Check actual 3200px mobile files against desktop output, including zoom and DPR."""
from io import BytesIO
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from browser_config import browsers

raw = BytesIO()
pattern = Image.new('RGB',(512,512),'#508f91')
for i in range(0,512,8):
    pattern.paste('#f1bc63',(i,0,i+4,512))
pattern.save(raw,'PNG')

def cover(route):
    route.fulfill(body=raw.getvalue(),content_type='image/png')

def export(page):
    page.locator('#tab-export').click()
    assert page.locator('#export-quality').input_value() == '3200'
    with page.expect_download() as download:
        page.locator('#export-button').click()
    img = Image.open(download.value.path()).convert('RGB')
    assert img.size == (2400,3200)
    return img

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        desktop={}
        for mobile in [False,True]:
            page=browser.new_page(viewport={'width':390,'height':844} if mobile else {'width':1440,'height':900},
                                  is_mobile=mobile,has_touch=mobile,device_scale_factor=3 if mobile else 1)
            page.route('https://static.cloudflareinsights.com/**',lambda route:route.abort())
            page.route('**/api/cover?*',cover)
            page.route('https://*.music.126.net/**',cover)
            page.goto('http://127.0.0.1:8000')
            page.locator('#welcome-demo').click()
            page.wait_for_selector('.poster-item')
            page.locator('#poster-title').fill('年度最佳单曲 · 那些一起走过的日子')
            page.locator('#poster-title').blur()
            if mobile:
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                page.locator('#tab-library').tap()
                page.locator('#list-sort-toggle').tap()
                assert not page.locator('.poster').is_visible()
                page.locator('#list-browse').tap()
                assert page.locator('.poster').is_visible()
                page.locator('#zoom-in').tap()
            seasons = ['spring', 'summer', 'autumn', 'winter']
            for theme in ['basic','chroma','vinyl','editorial','gallery','annual','annual-tape','studio','studio-calendar','studio-steps','orbit-01','orbit-02','orbit-03','typography-01','typography-02','typography-03', *seasons]:
                page.locator('#tab-theme').click()
                if theme.startswith(('orbit-','typography-')):
                    if theme.endswith('-01'): page.click(f'[data-family={theme[:-3]}]')
                    page.click(f'[data-issue-theme="{theme[-2:]}"]')
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                elif theme in ('annual-tape','studio-calendar','studio-steps'):
                    variant = '03' if theme == 'studio-steps' else '02'
                    page.click(f'[data-issue-theme="{variant}"]')
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                else:
                    page.locator('[data-theme=%s]' % ('seasonal' if theme in seasons else theme)).click()
                if theme=='chroma': page.wait_for_function('!CoverColors.busy')
                if theme in seasons:
                    page.locator(f'[data-season="{theme}"]').click()
                img=export(page)
                if not mobile:
                    desktop[theme]=img
                    continue
                delta=ImageChops.difference(img,desktop[theme])
                error=sum(ImageStat.Stat(delta).mean)/3
                print(engine, theme, img.size, 'mobile vs desktop RGB error',round(error,3),flush=True)
                assert error < 2
                assert page.locator('#zoom-fit').inner_text() == '125%'
                # Both top and bottom rows must contain full-resolution stripes.
                for cover_box in [page.locator('.poster-cover').first,page.locator('.poster-cover').last]:
                    x,y=cover_box.evaluate("""node=>{
                      const p=document.querySelector('.poster').getBoundingClientRect(), b=node.getBoundingClientRect();
                      return [Math.round((b.x+b.width/2-p.x)/p.width*2400),Math.round((b.y+b.height/2-p.y)/p.height*3200)]
                    }""")
                    row=[img.getpixel((i,y))[0] for i in range(x-100,x+100)]
                    assert sum(abs(a-b)>45 for a,b in zip(row,row[1:])) > 25, (x,y,row[:15])
            page.locator('#tab-layout').click()
            page.select_option('#poster-info','list')
            page.select_option('#poster-per-page','all')
            page.select_option('#poster-gap','0')
            page.locator('#poster-ranks').uncheck()
            assert page.locator('.directory-line').count()==39
            assert page.locator('.directory-rank').count()==0
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            img=export(page)
            if mobile:
                error=sum(ImageStat.Stat(ImageChops.difference(img,desktop['list'])).mean)/3
                print(engine, 'list', img.size, 'mobile vs desktop RGB error', round(error,3),flush=True)
                assert error<2
            else:
                desktop['list']=img
            page.close()
