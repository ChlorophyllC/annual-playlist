"""Check actual downloaded pixels against a 1:1 browser preview. Requires Pillow."""
from io import BytesIO
from pathlib import Path
import os
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from browser_config import browsers

def error(a,b):
    return round(sum(ImageStat.Stat(ImageChops.difference(a,b)).mean) / 3, 3)

def compare(page, engine, name, quality, fmt="png"):
    page.locator('#tab-export').click()
    page.select_option('#export-quality', str(quality))
    page.select_option('#export-format', fmt)
    # Make the layout exactly 1:1 without changing any rules on poster elements.
    page.evaluate("""() => {
      const canvas = document.querySelector('.stage__canvas');
      Object.assign(canvas.style, {position:'fixed', zIndex:100, left:'0',top:'0',
        width:(document.querySelector('#poster-mount').offsetWidth+20)+'px',
        height:(document.querySelector('#poster-mount').offsetHeight+20)+'px'});
      window.dispatchEvent(new Event('resize'));
    }""")
    page.wait_for_function("document.querySelector('#poster-mount').getBoundingClientRect().left === 10")
    page.mouse.move(2,2)
    page.evaluate("Promise.all([...document.querySelectorAll('.poster img')].map(img => img.decode()))")
    expected=Image.open(BytesIO(page.locator('.poster').screenshot())).convert('RGB')
    rect=page.evaluate("""() => {
      const poster = document.querySelector('.poster').getBoundingClientRect();
      const cover = document.querySelector('.poster-cover').getBoundingClientRect();
      return [cover.x-poster.x,cover.y-poster.y,cover.right-poster.x,cover.bottom-poster.y].map(Math.round)
    }""")
    page.evaluate("document.querySelector('.stage__canvas').removeAttribute('style')")
    with page.expect_download() as download: page.locator('#export-primary').click()
    actual=Image.open(download.value.path()).convert('RGB')
    assert max(actual.size)==quality
    assert actual.size == tuple(dim * quality // 1600 for dim in expected.size)
    actual=actual.resize(expected.size,Image.Resampling.LANCZOS)
    diff=error(actual,expected)
    x,y,r,b=rect
    # Test outside each cover edge so a missing or darkened shadow can't hide
    # in the large areas of identical paper or artwork.
    edges=[(x-12,y,x,b),(r,y,r+12,b),(x,y-12,r,y),(x,b,r,b+12)]
    edge=[error(actual.crop(box),expected.crop(box)) for box in edges]
    print(engine,name,quality,fmt,'mean RGB error',diff,'edges',edge,flush=True)
    if folder:=os.getenv('POSTER_TEST_OUTPUT'):
        expected.save(Path(folder)/f'{engine}-{name}-preview.png')
        actual.save(Path(folder)/f'{engine}-{name}-{quality}-{fmt}-export.png')
    assert diff < 3.0
    if name in ('editorial','gallery'): assert max(edge)<3.5

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page=browser.new_page(viewport={'width':1850,'height':1680})
        raw=BytesIO()
        Image.new('RGB',(90,90),(67,85,92)).save(raw,'PNG')
        def cover(route):
            route.fulfill(body=raw.getvalue(),content_type='image/png')
        page.route('**/api/cover?*',cover)
        page.route('https://*.music.126.net/**',cover)
        page.route('https://static.cloudflareinsights.com/**',lambda route:route.abort())
        page.goto('http://127.0.0.1:8000')
        page.wait_for_selector('.poster-item')
        page.evaluate("document.getElementById('welcome').hidden=true")
        for name in ['basic','chroma','editorial','gallery','spring','summer','autumn','winter','vinyl','swiss','annual']:
            page.locator('#tab-theme').click()
            theme='seasonal' if name in ['spring','summer','autumn','winter'] else name
            page.locator(f'[data-theme="{theme}"]').click()
            if theme=='chroma': page.wait_for_function('!CoverColors.busy')
            if theme=='seasonal':page.locator(f'[data-season="{name}"]').click()
            compare(page,engine,name,1600)
            compare(page,engine,name,3200)
            if name in ('editorial','gallery'):
                compare(page,engine,name,3200,'jpeg')
        for ratio in ['square','wide']:
            page.click('#tab-layout')
            page.select_option('#poster-ratio',ratio)
            compare(page,engine,'annual-'+ratio,3200)
        page.click('#tab-theme')
        page.click('[data-issue-theme="02"]')
        for ratio in ['wide','square','portrait']:
            page.click('#tab-layout')
            page.select_option('#poster-ratio',ratio)
            compare(page,engine,'annual-tape-'+ratio,3200)
        page.click('#tab-theme')
        page.click('[data-theme=studio]')
        for ratio in ['portrait','square','wide']:
            page.click('#tab-layout')
            page.select_option('#poster-ratio',ratio)
            for variant in ['01','02','03']:
                page.click('#tab-theme')
                page.click(f'[data-issue-theme="{variant}"]')
                assert page.evaluate("""() => {
                    const rect = el => el.getBoundingClientRect();
                    const title = rect(document.querySelector('.studio-headline'));
                    const stage = rect(document.querySelector('.studio-stage'));
                    const covers = [...document.querySelectorAll('.poster-cover')].map(rect);
                    const separate = (a,b) => a.right<=b.left+.2 || a.left>=b.right-.2 ||
                        a.bottom<=b.top+.2 || a.top>=b.bottom-.2;
                    return covers.every((box,i) => box.width>8 && Math.abs(box.width-box.height)<.2 &&
                      box.left>=stage.left-.2 && box.top>=stage.top-.2 && box.right<=stage.right+.2 &&
                      box.bottom<=stage.bottom+.2 && separate(box,title) &&
                      covers.slice(i+1).every(other=>separate(box,other)));
                }"""), (ratio,variant)
                compare(page,engine,'studio-'+variant+'-'+ratio,3200)
                page.click('#page-next')
                compare(page,engine,'studio-inner-'+variant+'-'+ratio,3200)

        for family in ['orbit','typography']:
            page.click('#tab-theme')
            page.click(f'[data-family={family}]')
            for ratio in ['portrait','square','wide']:
                page.click('#tab-layout')
                page.select_option('#poster-ratio',ratio)
                for variant in ['01','02','03']:
                    page.click('#tab-theme')
                    page.click(f'[data-issue-theme="{variant}"]')
                    compare(page,engine,f'{family}-{variant}-{ratio}',3200)
                    if family=='typography' and variant=='01':
                        # The entire sample fits inside the numeric poster.
                        assert page.locator('#issue-jump option').count()==1
                        continue
                    page.click('#page-next')
                    compare(page,engine,f'{family}-inner-{variant}-{ratio}',3200)
