"""Round-trip a local share file independently of a recipient's editor draft."""
from base64 import b64encode
from io import BytesIO
import json
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright
from browser_config import browsers


def chart(page):
    image = BytesIO()
    Image.new('RGB', (960, 720), '#825bd5').save(image, 'PNG')
    cover = 'data:image/png;base64,'+b64encode(image.getvalue()).decode()
    page.evaluate("""async cover=>{
      const p=getProjectState();
      p.playlist.playlist={name:'Shared collection',id:'my-draft'};
      p.playlist.items=[1,2,3].map(id=>({
        id, position:id, name:'Song '+id, matched:true, duration:65000, artists:[{name:'Artist'}],
        album:{id,name:'Album '+id,cover}
      }));
      Object.assign(p.design,{
        theme:'playback',issueChoices:{playback:{family:'flow',variants:{flow:'03'}}},
        issueColors:{'playback.flow.03':'pink'},
        orders:{'my-draft:albums':['album:3','album:1','album:2']},
        textEdits:{'my-draft:albums':{'album:3:name':'Revised title'},secret:{title:'PRIVATE'}},
        chartType:'albums',flowPlayback:{'my-draft:albums':{start:3,end:1}}
      });
      await loadProjectState(p);
    }""",cover)


def file_arg(raw):
    return {'name':'example.annual.zip','mimeType':'application/zip','buffer':raw}


with sync_playwright() as pw:
    for engine,browser in browsers(pw):
        errors=[]
        src=browser.new_page()
        src.on('pageerror',lambda error:errors.append(str(error)))
        src.route('https://**',lambda r:r.abort())
        src.goto('http://127.0.0.1:8000/dist/')
        src.click('#welcome-demo')
        src.wait_for_selector('.poster-item')
        chart(src)
        src.click('#tab-export')
        with src.expect_download() as result:
            src.click('#project-share')
        raw=result.value.path().read_bytes()
        with ZipFile(BytesIO(raw)) as z:
            data=z.read('project.json')
            assert b'PRIVATE' not in data and b'my-draft' not in data and b'data:image' not in data
            assert len(z.namelist())==2
            item=json.loads(data)['playlist']['items'][0]
            assert item['name']=='Revised title'
            assert Image.open(BytesIO(z.read(item['album']['cover']))).size==(480,360)
        with src.expect_download() as result:
            src.click('#project-export')
        full=result.value.path().read_bytes()
        src.close()
        p=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        p.set_default_timeout(6500)
        p.on('pageerror',lambda error:errors.append(str(error)))
        p.route('https://**',lambda r:r.abort())
        p.goto('http://127.0.0.1:8000/dist/')
        p.click('#welcome-demo')
        p.wait_for_selector('.poster-item')
        p.fill('#poster-title','Recipient')
        p.click('.app-bar [data-enter-playback]')
        p.wait_for_selector('#room-frame .poster')
        initial=p.evaluate('getProjectState()')
        for data in [raw,full]:
            p.set_input_files('#room-file',file_arg(data))
            p.wait_for_selector('#playback-room.immersive #room-frame .pocket')
            assert p.inner_text('#room-title')=='Shared collection'
            assert p.inner_text('#room-position')=='3 / 3'
            assert p.locator('[data-metal=pink]').get_attribute('aria-pressed')=='true'
            assert p.locator('#room-tracks strong').first.text_content()=='Revised title'
            p.wait_for_function("document.getElementById('room-position').value==='2 / 3'")
            p.tap('#room-exit')
            p.tap('[data-player-id="02"]')
            assert p.is_visible('#room-frame .desktop')
            assert p.is_hidden('#room-apply')
            assert p.evaluate('getProjectState()')==initial
            p.tap('#room-reset')
            assert p.inner_text('#room-title')=='Recipient'
        p.set_input_files('#room-file',file_arg(b'invalid'))
        p.wait_for_selector('#status.error')
        assert p.inner_text('#room-title')=='Recipient'
        p.tap('#room-back')
        p.wait_for_selector('.workspace')
        assert p.input_value('#poster-title')=='Recipient'
        assert not errors,errors
        print('PASS',engine,'offline share, full project, immersive mode, isolated draft')
