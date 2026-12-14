"""Annual issue page ownership, inline reviews, artwork and project round trips."""
from colorsys import rgb_to_hls
from io import BytesIO
from zipfile import ZipFile
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers

def swatches(page):
    colors = page.locator('#issue-swatches button').evaluate_all("""buttons => buttons.map(b =>
      [b.dataset.palette, b.style.getPropertyValue('--sw-bg').trim()])""")
    hues = [rgb_to_hls(*bytes.fromhex(bg[1:]))[0] for _, bg in colors]
    assert hues == sorted(hues)
    return dict(colors)


raw = BytesIO()
Image.new('RGB', (64, 64), '#b72022').save(raw, 'PNG')

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page = browser.new_page(viewport={'width':1440, 'height':980})
        page.set_default_timeout(9000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('https://static.cloudflareinsights.com/**', lambda r: r.abort())
        for route in ['https://*.music.126.net/**', '**/api/cover?*']:
            page.route(route, lambda r: r.fulfill(body=raw.getvalue(), content_type='image/png'))
        page.goto('http://127.0.0.1:8000/', wait_until='domcontentloaded')
        page.click('#welcome-demo')
        page.wait_for_selector('.poster-item')
        page.click('#tab-theme')
        for theme in ('annual','studio','playback','annual'):
            card = page.locator(f'#issue-themes > [data-theme="{theme}"]')
            card.evaluate("el=>el.scrollIntoView({block:'center'})")
            card.click()
            assert page.locator('#issue-themes > [aria-expanded=true]').count()==1
            assert card.evaluate("""el=>{
              const panel=el.nextElementSibling, rect=el.getBoundingClientRect();
              return panel.id==='issue-options' && !panel.hidden &&
                rect.top>=document.querySelector('.panel__tabs').getBoundingClientRect().bottom-1 &&
                panel.getBoundingClientRect().top>=rect.bottom && panel.getBoundingClientRect().top<innerHeight;
            }"""), theme
        assert page.locator('.issue-front .issue-panel').count() == 1
        choice = page.locator('[data-theme=annual]')
        panel = page.locator('#issue-options')
        assert choice.get_attribute('aria-expanded') == 'true'
        assert '01' not in choice.inner_text()
        assert page.locator('#issue-variants button').all_text_contents() == ['01','02']
        assert page.inner_text('#issue-cover-type strong') == '声波拼贴'
        wave = swatches(page)
        year = page.input_value('#issue-year')
        assert page.inner_text('.issue-number') == year
        page.click('[data-issue-theme="02"]')
        assert page.inner_text('#issue-cover-type strong') == '错位字带'
        assert page.locator('.tape-headline').get_attribute('aria-label') == 'BEST SONGS ' + year
        assert page.get_attribute('[data-palette=signal]','aria-pressed')=='true'
        tape = swatches(page)
        assert tape.keys()==wave.keys() and tape['pop']=='#f4dc47' and wave['pop']!=tape['pop']
        page.click('[data-palette=moss]')
        page.click('#page-next')
        choice.click()
        assert not panel.is_visible() and choice.get_attribute('aria-expanded') == 'false'
        assert page.inner_text('.issue-lead.issue-tape .issue-number') == year
        page.click('#page-next')
        assert not panel.is_visible()
        choice.click()
        assert panel.is_visible() and page.locator('.issue-focus.issue-tape').count() == 1
        choice.click()
        page.click('[data-theme=basic]')
        choice.click()
        assert panel.is_visible() and page.locator('.issue-front.issue-tape').count() == 1
        page.click('[data-issue-theme="01"]')
        assert swatches(page)==wave
        assert page.get_attribute('[data-palette=pop]','aria-pressed')=='true'
        assert page.evaluate("""() => {
          return [{issueEdition:'orbit'},{issueStyle:'orbit'},{issueStyle:'wave'}].every(old=>{
            old.issuePalette='olive';
            normalizePosterLayout(old);
            return old.issueTheme==='01' && !('issueEdition' in old) && !('issueStyle' in old) &&
              issuePalette(old).id==='olive';
          });
        }""")
        assert page.evaluate("""() => {
          for (const ratio of ['portrait','square','wide']) {
            for (const total of [1,2,4,5,6,15,16,25,26,39,45,46,64,100,101,211]) {
              const plan = issuePages({theme:'annual',ratio},total);
              const ids = pages => pages.flatMap(p => Array.from({length:p.count},(_,i)=>p.start+i));
              for (const list of [plan.filter(p=>!['front','index'].includes(p.issue)),plan.filter(p=>p.issue==='index')]) {
                if (ids(list).length!==total || ids(list).some((item,i)=>item!==i)) return false;
              }
            }
          }
          return true;
        }""")
        # Check physical cells and the headline transform at each aspect ratio.
        for ratio in ['square','wide','portrait']:
            page.click('#tab-layout')
            page.select_option('#poster-ratio', ratio)
            page.click('#tab-theme')
            assert page.evaluate('''() => {
              const box = e => e.getBoundingClientRect();
              const panel = box(document.querySelector('.issue-panel'));
              const art = box(document.querySelector('.issue-art'));
              const head = box(document.querySelector('.poster-head'));
              const footer = box(document.querySelector('.poster-footer'));
              if (art.top < head.bottom - 1 || art.bottom > footer.top + 1) return false;
              const images = [...document.querySelectorAll('.issue-window .poster-cover img')];
              const cells = images.map(box);
              if (!cells.some(r=>r.top<art.top && r.bottom>art.top) ||
                  !cells.some(r=>r.top<art.bottom && r.bottom>art.bottom)) return false;
              if (cells.some(r=>r.bottom<=art.top || r.top>=art.bottom)) return false;
              const paper = box(document.querySelector('.issue-panel rect'));
              const neighbors = cells.filter(r=>r.bottom>paper.top && r.top<paper.bottom);
              const gap = paper.left - Math.max(...neighbors.map(r=>r.right));
              if (!neighbors.length || Math.abs(gap - .155*cells[0].width) > .5) return false;
              for (const image of images) {
                const {width,height} = box(image);
                if (width < 10 || Math.abs(width - height) > .1 || getComputedStyle(image).objectFit !== 'contain') return false;
              }
              const lines = [...document.querySelectorAll('.issue-panel text')];
              const widths = lines.map(el=>box(el).width);
              if (Math.min(...widths) > .9*Math.max(...widths)) return false;
              return lines.every(el => {
                const r = box(el), m = el.getScreenCTM();
                const b = el.getBBox();
                const left = m.a*b.x+m.e;
                return !el.hasAttribute('textLength') && Math.abs(m.a-m.d)<.0001 &&
                  m.a===lines[0].getScreenCTM().a && r.width>0 &&
                  left>=panel.left-2 && left+b.width*m.a <= panel.right+2;
              });
            }'''), ratio
        page.click('[data-palette=pulse]')
        page.click('#issue-sections summary')
        ends = page.locator('#issue-ranges input')
        layouts = page.locator('#issue-ranges select')
        ends.nth(0).fill('3')
        ends.nth(0).press('Enter')
        assert page.locator('.issue-lead .issue-section').inner_text()=='SPOTLIGHT'
        assert page.locator('.issue-lead .poster-rank').inner_text()=='03'
        layouts.nth(1).select_option('notes')
        assert page.locator('.issue-notes .poster-rank').all_text_contents()==['04','05']
        page.locator('.issue-band').last.locator('button').first.click()
        assert ends.count()==5 and not ends.last.is_editable()
        page.locator('.issue-band').last.locator('button').last.click()
        assert ends.count()==4
        assert page.evaluate('''() => {
          const {snapshots} = captureChartPages(true);
          const ranks = snapshots.slice(1,-1).flatMap(p =>
            [...p.poster.querySelectorAll('.poster-rank')].map(e=>Number(e.textContent)));
          return ranks.length===39 && ranks.every((value,i)=>value===i+1);
        }''')
        page.click('#issue-reset')
        assert [e.input_value() for e in ends.all()]==['1','5','25','39']
        ends.nth(2).fill('24')
        ends.nth(2).press('Enter')
        page.fill('#issue-name','Demo Press')
        page.fill('#issue-year','2026')
        page.locator('#issue-year').blur()
        page.locator('#issue-logo').set_input_files({'name':'mark.png','mimeType':'image/png','buffer':raw.getvalue()})
        page.wait_for_selector('.issue-brand img')
        note = page.locator('.issue-review-input').nth(25)
        note.fill('今夜最喜欢的旋律和风' * 4)
        note.blur()
        assert page.locator('.issue-chart .issue-review').count() == 1
        note_song = page.locator('.issue-chart .poster-song').nth(1).text_content()
        page.select_option('#issue-jump','0')
        page.fill('#list-filter',note_song)
        page.locator('#list-filter').press('Enter')
        assert page.locator('.issue-review').first.text_content() == '今夜最喜欢的旋律和风' * 4
        page.fill('#list-filter','')
        page.select_option('#issue-mode','fixed')
        assert page.locator('.poster-item').count() == 12
        page.select_option('#issue-mode','auto')

        def inline(selector, value):
            page.locator(selector).fill(value)
            page.locator(selector).blur()

        inline('.issue-number', '2000至今')
        assert page.input_value('#issue-year') == '2000至今'
        inline('.issue-section', '私人特刊')
        inline('.issue-brand strong','Demo Press')
        inline('.issue-front .poster-footer span:last-child','A / B')
        page.click('.issue-panel svg')
        page.fill('#headline-text','我的 {数量} 首\n{时间}')
        assert page.get_attribute('#headline-preview svg','aria-label') == '我的 39 首 2000至今'
        page.click('#headline-dialog .primary')
        assert page.get_attribute('.issue-panel svg','aria-label') == '我的 39 首 2000至今'
        page.click('[data-issue-theme="02"]')
        assert page.locator('.poster .tape-headline g:last-child text').all_text_contents() == ['2000','至今']
        inline('.tape-count','39 PICKS')
        page.click('.poster .tape-headline')
        page.fill('#headline-text','私藏单曲')
        page.fill('#headline-time','2026年7月')
        page.click('#headline-dialog .primary')
        assert page.locator('.poster .tape-headline g:last-child text').all_text_contents() == ['2026年','7月']
        page.click('#history-undo')
        page.wait_for_selector('.tape-headline[aria-label="BEST SONGS 2000至今"]')
        page.click('#history-redo')
        page.wait_for_selector('.tape-headline[aria-label="私藏单曲 2026年7月"]')
        page.click('#issue-headline-edit')
        page.click('#headline-default')
        page.click('#headline-cancel')
        assert page.get_attribute('.poster .tape-headline','aria-label') == '私藏单曲 2026年7月'
        page.click('[data-issue-theme="01"]')
        inline('#issue-year','近十年')
        assert page.get_attribute('.issue-panel svg','aria-label') == '我的 39 首 近十年'
        page.click('#page-next')
        inline('.issue-section','年度最爱')
        inline('.issue-range','最爱单曲')
        page.click('#page-prev')
        assert page.evaluate("""() => {
          const {snapshots} = captureChartPages(true);
          return snapshots[0].poster.querySelector('.issue-section').textContent==='私人特刊' &&
            snapshots[0].poster.querySelector('.poster-footer span:last-child').textContent==='A / B' &&
            snapshots[1].poster.querySelector('.issue-section').textContent==='年度最爱' &&
            snapshots[1].poster.querySelector('.issue-range').textContent==='最爱单曲';
        }""")
        inline('#issue-year','2026')
        page.click('#tab-export')
        with page.expect_download() as project:
            page.click('#project-export')
        backup = project.value.path().read_bytes()
        with ZipFile(BytesIO(backup)) as z:
            assert 'assets/image-0001.png' in z.namelist()
        page.click('#tab-theme')
        page.click('#issue-clear')
        assert not page.locator('.issue-brand img').count()
        page.click('#issue-reset')
        page.click('[data-palette=olive]')
        assert ends.nth(2).input_value()=='25'
        page.click('#tab-export')
        page.locator('#project-import').set_input_files({'name':'a.annual.zip','mimeType':'application/zip','buffer':backup})
        page.wait_for_selector('.issue-brand img')
        assert page.locator('.issue-brand strong').inner_text()=='Demo Press'
        assert page.get_attribute('.issue-panel svg','aria-label') == '我的 39 首 2026'
        assert page.inner_text('.issue-section')=='私人特刊'
        assert ends.nth(2).input_value()=='24'
        assert page.locator('[data-palette=pulse]').get_attribute('aria-pressed')=='true'
        assert page.locator('.issue-review-input').nth(25).input_value()=='今夜最喜欢的旋律和风'*4
        page.select_option('#export-scope','all')
        page.select_option('#export-quality','1600')
        with page.expect_download(timeout=45000) as export:
            page.click('#export-button')
        with ZipFile(export.value.path()) as z:
            assert len(z.namelist()) == 7
            for index, name in enumerate(z.namelist()):
                image = Image.open(BytesIO(z.read(name))).convert('RGB')
                assert image.size == (1200,1600)
                if index < 6:
                    assert image.tobytes().count(bytes([183,32,34])) > 20000
        page.click('#tab-chart')
        page.select_option('#chart-type','albums')
        assert 'ALBUMS OF' in page.locator('.issue-panel svg').get_attribute('aria-label')
        page.click('#tab-theme')
        page.click('[data-issue-theme="02"]')
        assert page.get_attribute('[data-palette=moss]','aria-pressed')=='true'
        assert page.get_attribute('.poster .tape-headline','aria-label')=='BEST ALBUMS 2026'
        assert ends.nth(2).input_value()=='25'
        # Re-open a short chart with 02 selected. Repeated artwork is confined
        # to the front page and must never create duplicate ranked entries.
        page.evaluate("""async () => {
          const p = getProjectState();
          p.design.chartType = 'songs';
          p.design.issueYear = 2025;
          p.playlist.items = p.playlist.items.slice(0,1);
          await loadProjectState(p);
        }""")
        assert page.get_attribute('.poster .tape-headline','aria-label') == '私藏单曲 2025'
        page.click('#issue-headline-edit')
        page.click('#headline-default')
        page.click('#headline-dialog .primary')
        assert page.get_attribute('.poster .tape-headline','aria-label') == 'BEST SONG 2025'
        assert page.locator('.tape-stage .poster-cover').count() == 12
        assert page.locator('.tape-stage .poster-item[aria-hidden=true]').count() == 11
        page.click('#page-next')
        assert page.locator('.poster-item').count() == 1
        page.click('[data-issue-theme="01"]')
        assert page.inner_text('.issue-number') == '2025'
        assert page.locator('.issue-window .poster-item:not([aria-hidden])').count()==1
        assert page.locator('.issue-window .poster-item[aria-hidden=true]').count()>0
        page.click('#page-next')
        assert page.locator('.poster-item').count()==1
        assert not errors, errors
        print('PASS',engine,'annual issue, search, reviews, logo, project, ZIP and album chart')
