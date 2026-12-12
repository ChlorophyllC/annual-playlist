"""Run with local server and Playwright and Google Chrome installed."""
import base64,json,struct,zlib,zipfile
from playwright.sync_api import sync_playwright
from browser_config import browsers

def chunk(t,d):return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
cover=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',8,8,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([210,20,80])*8)*8))+chunk(b'IEND',b'')

# Settings live in tab panels, so activate the tab that owns a control first.
def reveal(page,selector):
 page.evaluate("s => { const panel = document.querySelector(s).closest('.panel-section'); if (panel) document.querySelector(`[aria-controls=\"${panel.id}\"]`).click(); }",selector)
 page.wait_for_timeout(60)
 return selector

def open_add(page,tab):
 page.evaluate("t => { document.querySelector('#open-add').click(); document.querySelector(`[data-add-tab=\"${t}\"]`).click(); }",tab)
 page.wait_for_timeout(60)

with sync_playwright() as p:
 for engine, b in browsers(p):
  page=b.new_page(viewport={'width':1400,'height':1100},accept_downloads=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  page.route('**/api/cover?*',lambda r:r.fulfill(content_type='image/png',body=cover))
  page.route('https://*.music.126.net/**',lambda r:r.fulfill(content_type='image/png',body=cover))
  page.goto('http://127.0.0.1:8000');page.wait_for_selector('.poster-item')
  page.evaluate("document.querySelector('#welcome').hidden = true")
  page.locator(reveal(page,'#export-art')).select_option('text');page.locator(reveal(page,'#export-quality')).select_option('1600');assert page.locator('.poster-item').count()==24
  assert page.locator('.poster img').count()==0
  with page.expect_download() as d:page.locator(reveal(page,'#export-button')).click()
  raw=open(d.value.path(),'rb').read();assert struct.unpack('>II',raw[16:24])== (1200,1600)
  if engine in ('chrome','chromium'):open('/tmp/text-poster.png','wb').write(raw)
  open_add(page,'new');page.locator('#new-title').fill('离线专辑');page.locator('#new-type').select_option('albums');page.locator('#new-chart').click();page.wait_for_function("document.querySelectorAll('.poster-item').length===0");page.wait_for_function("!document.querySelector('#add-dialog').open")
  open_add(page,'manual');page.locator('#manual-name').fill('独立专辑');page.locator('#manual-artist').fill('艺术家');page.locator('#manual-cover').set_input_files({'name':'cover.png','mimeType':'image/png','buffer':cover});page.locator('#manual-form button').click();page.wait_for_selector('.poster-item')
  assert page.locator('.poster-song').first.inner_text()=='独立专辑'
  page.locator(reveal(page,'[data-theme="editorial"]')).click();page.locator(reveal(page,'#editorial-palette')).select_option('coral')
  assert page.evaluate("getComputedStyle(document.querySelector('.poster')).backgroundColor")=='rgb(255, 96, 77)'
  page.locator(reveal(page,'#export-art')).select_option('covers')
  page.locator('.cover-file').first.set_input_files({'name':'replacement.png','mimeType':'image/png','buffer':cover})
  page.wait_for_function("Object.keys(window.getProjectState().playlist.coverOverrides||{}).length===1")
  with page.expect_download() as d:page.locator(reveal(page,'#project-export')).click()
  with zipfile.ZipFile(d.value.path()) as archive:
   project_bytes=archive.read('project.json');project=json.loads(project_bytes);asset_names=[name for name in archive.namelist() if name.startswith('assets/')]
  override=list(project['playlist']['coverOverrides'].values())[0]['data']
  assert override.startswith('assets/') and override in asset_names
  assert len(asset_names)==2  # uploaded manual cover plus the replacement
  page.reload();page.wait_for_selector('.poster-item');assert page.locator('.poster-song').first.inner_text()=='独立专辑'
  page.evaluate("document.querySelector('#welcome').hidden = true")
  # Reopen the saved project in a fresh tab after blocking all image/API access.
  fresh=b.new_page(accept_downloads=True);fresh.route('**/api/**',lambda r:r.abort());fresh.route('https://**',lambda r:r.abort());fresh.goto('http://127.0.0.1:8000');fresh.wait_for_selector('.poster-item')
  fresh.evaluate("document.querySelector('#welcome').hidden = true")
  fresh.locator('#project-import').set_input_files({'name':'test.annual.zip','mimeType':'application/zip','buffer':open(d.value.path(),'rb').read()});fresh.wait_for_function("document.querySelector('.poster-song').textContent==='独立专辑'")
  assert fresh.locator('.poster-cover img').get_attribute('src').startswith('data:image/')
  with fresh.expect_download() as out:fresh.locator(reveal(fresh,'#export-button')).click()
  assert len(open(out.value.path(),'rb').read())>1000
  with fresh.expect_download() as out:fresh.locator(reveal(fresh,'#text-export-button')).click()
  assert '独立专辑' in open(out.value.path(),encoding='utf8').read()
  # Image exports require an explicit choice to keep a failed remote cover blank.
  fresh.evaluate("window.addChartItem({id:'missing',kind:'album',matched:true,name:'无封面',artists:[],album:{id:'missing',name:'无封面',cover:'https://p1.music.126.net/missing.jpg'}})")
  fresh.wait_for_function("document.querySelectorAll('.poster-item').length===2")
  fresh.locator(reveal(fresh,'#export-button')).click()
  fresh.wait_for_selector('#cover-warning[open]')
  assert '无封面' in fresh.locator('#cover-warning-items').inner_text()
  with fresh.expect_download() as out:fresh.click('#cover-warning button[value=skip]')
  assert '未取得' in fresh.locator('#status-text').inner_text()
  with fresh.expect_download() as out:fresh.locator(reveal(fresh,'#project-export')).click()
  with zipfile.ZipFile(out.value.path()) as archive:
   missing=json.loads(archive.read('project.json'));assert missing['playlist']['items'][-1]['album']['cover']=='https://p1.music.126.net/missing.jpg'
  assert not [e for e in errors if 'cloudflareinsights' not in e],errors
  print('PASS',engine,'compact image, manual album, upload override, palette, IndexedDB reload, offline project, TXT, incomplete cover export',flush=True)
