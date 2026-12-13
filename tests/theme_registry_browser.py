"""Exercise old issue keys, independent publications, local JSON, and ZIP persistence."""
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers

buf = BytesIO()
Image.new('RGB',(128,128),'#358487').save(buf,'PNG')
example = json.loads(Path('themes/community/example.json').read_text())

def upload(p, obj):
    p.set_input_files('#local-file', {
        'name':'sample.json','mimeType':'application/json','buffer':json.dumps(obj).encode()
    })
    p.wait_for_function("!document.querySelector('#local-file').disabled")

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        p = browser.new_page(viewport={'width':1400,'height':980})
        p.set_default_timeout(9000)
        errors = []
        p.on('pageerror',lambda exc:errors.append(str(exc)))
        p.route('https://**',lambda route:route.abort())
        p.route('**/api/cover?*',lambda route:route.fulfill(body=buf.getvalue(),content_type='image/png'))
        p.route('https://*.music.126.net/**',lambda route:route.fulfill(body=buf.getvalue(),content_type='image/png'))
        p.goto('http://127.0.0.1:8000/dist/')
        p.click('#welcome-demo')
        p.wait_for_selector('.poster-item')
        p.evaluate("""async () => {
            const project=getProjectState(), design=project.design;
            design.theme='annual';
            design.issueTheme='01';
            design.issueName='Archive';
            design.issueColors={'01':'olive'};
            design.textEdits={[project.playlist.playlist.id]:{'issue:headline:01':'LEGACY'}};
            delete design.issueChoices;
            delete design.publications;
            await loadProjectState(project);
        }""")
        p.click('#tab-theme')
        assert p.get_attribute('.issue-panel svg','aria-label')=='LEGACY'
        assert p.get_attribute('[data-palette=olive]','aria-pressed')=='true'
        p.click('[data-theme=studio]')
        assert p.inner_text('.issue-brand strong')=='Studio'
        assert p.locator('.studio-stage .poster-item').count()==8
        assert not p.locator('#motion-options').evaluate('e=>e.hidden')
        p.fill('#issue-name','Other Press')
        p.click('[data-palette=night]')
        p.click('#issue-headline-edit')
        p.fill('#headline-text','选集 {数量}')
        p.click('#headline-dialog .primary')
        p.set_input_files('#issue-logo',{'name':'logo.png','mimeType':'image/png','buffer':buf.getvalue()})
        p.wait_for_selector('.issue-brand img')
        p.click('[data-issue-theme="02"]')
        assert p.locator('.studio-stage .poster-item').count()==12
        assert p.get_attribute('[data-palette=vermillion]','aria-pressed')=='true'
        p.click('[data-theme=annual]')
        assert not p.locator('.issue-brand img').count()
        assert p.inner_text('.issue-brand strong')=='Archive'
        assert p.get_attribute('.issue-panel svg','aria-label')=='LEGACY'
        assert p.get_attribute('[data-palette=olive]','aria-pressed')=='true'
        p.click('[data-theme=studio]')
        assert p.get_attribute('[data-issue-theme="02"]','aria-pressed')=='true'
        p.click('[data-issue-theme="01"]')
        assert p.get_attribute('.studio-headline svg','aria-label')=='选集 39'
        assert p.get_attribute('[data-palette=night]','aria-pressed')=='true'
        assert p.input_value('#issue-mode')=='continuous'
        p.click('#page-next')
        assert p.locator('.issue-sheet .poster-cover').count()==7
        p.select_option('#issue-mode','auto')
        p.click('#page-next')
        assert p.locator('.issue-lead').count()==1
        p.click('#local-import summary')
        for base in ('vinyl','editorial','swiss'):
            upload(p,{**example,'base':base})
            assert p.locator('.poster--local.poster--'+base).count()==1
            assert p.inner_text('.poster-kicker')==example['kicker']
            assert p.locator('.vinyl-disc').count()==(12 if base=='vinyl' else 0)
        assert example['author'] in p.inner_text('#local-choice')
        for invalid in [{'version':2},{'extra':True},{'base':'annual'},{'paper':'bad'}, {'font':'x'}, {'author':''}]:
            upload(p,{**example,**invalid})
            assert '已应用' not in p.inner_text('#local-message')
            assert p.evaluate("getProjectState().design.localTheme") == example
        p.click('#tab-export')
        with p.expect_download() as saved:
            p.click('#export-button')
        with Image.open(saved.value.path()) as img:
            assert img.size==(2400,3200)
            assert img.getpixel((8,8))[:3]==(21,37,57)
        with p.expect_download() as backup:
            p.click('#project-export')
        raw=backup.value.path().read_bytes()
        with ZipFile(BytesIO(raw)) as archive:
            design=json.loads(archive.read('project.json'))['design']
            assert design['publications']['studio']['issueLogo'].startswith('assets/')
            assert design['localTheme']==example
        p.click('#tab-theme')
        p.click('[data-theme=studio]')
        p.click('#issue-clear')
        p.fill('#issue-name','New')
        p.click('#tab-export')
        p.set_input_files('#project-import',{'name':'a.annual.zip','mimeType':'application/zip','buffer':raw})
        p.wait_for_selector('.poster--local')
        p.click('#tab-theme')
        p.click('[data-theme=studio]')
        p.wait_for_selector('.issue-brand img')
        assert p.inner_text('.issue-brand strong')=='Other Press'
        assert p.input_value('#issue-mode')=='auto'
        assert p.get_attribute('.studio-headline svg','aria-label')=='选集 39'
        p.click('#tab-chart')
        p.select_option('#chart-type','albums')
        assert 'Albums' in p.get_attribute('.studio-headline svg','aria-label')
        p.click('#tab-theme')
        p.select_option('#issue-mode','fixed')
        p.click('[data-theme=annual]')
        assert p.locator('.issue-front').count()==1
        p.click('[data-theme=studio]')
        assert p.input_value('#issue-mode')=='fixed'
        p.select_option('#issue-mode','auto')
        p.click('[data-issue-theme="03"]')
        p.click('[data-family=orbit]')
        assert p.get_attribute('[data-issue-theme="01"]','aria-pressed')=='true'
        assert p.get_attribute('[data-family=orbit]','aria-pressed')=='true'
        assert p.get_attribute('[data-palette=night]','aria-pressed')=='true'
        assert 'Albums' in p.get_attribute('.orbit-title svg','aria-label')
        p.click('[data-family=gallery]')
        assert p.get_attribute('[data-issue-theme="03"]','aria-pressed')=='true'
        # Short lists change the cover geometry but must not fabricate items.
        for count in [3, 1]:
            p.evaluate('''async n => {
              const project=getProjectState();
              project.design.chartType='songs';
              project.playlist.items=project.playlist.items.slice(0,n);
              await loadProjectState(project);
            }''',count)
            for ratio in ['wide','square','portrait']:
                p.click('#tab-layout')
                p.select_option('#poster-ratio',ratio)
                p.click('#tab-theme')
                for variant in ['01','02','03']:
                    p.click(f'[data-issue-theme="{variant}"]')
                    assert p.locator('.studio-stage .poster-cover').count()==count
                    assert p.evaluate('''() => {
                      const r=document.querySelector('.studio-headline').getBoundingClientRect();
                      return [...document.querySelectorAll('.poster-cover')].every(e=>{
                        const b=e.getBoundingClientRect();
                        return b.width>0 && (r.left>=b.right-.1 || r.right<=b.left+.1 || r.bottom<=b.top+.1);
                      })
                    }'''),(count,ratio,variant)
        assert not errors,errors
        print('PASS',engine,'legacy migration, independent editions, local recipes, ZIP and album mode')
