"""Cross-control regressions: sample, imports, list edits, undo and the viewport."""
from playwright.sync_api import sync_playwright
from browser_config import browsers

def feed(route):
    start = route.request.post_data_json['start']
    route.fulfill(json={
        'playlist':{'id':'demo','name':'云歌单','count':3},
        'items':[{'id':i,'name':'曲目'+str(i),'position':i-1,'matched':True,'artists':[],'album':{}}
                 for i in ([1,2] if start==1 else [3])],
        'rangeStart':start,'rangeEnd':2 if start==1 else 3,'sourceCount':3,'hasMore':start==1
    })

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        page=browser.new_page(viewport={'width':1440,'height':900})
        page.set_default_timeout(6000)
        dialogs=[]
        def confirm(dialog):
            dialogs.append(dialog.message)
            dialog.accept()
        page.on('dialog',confirm)
        page.route('**/api/import',feed)
        page.route('https://*.music.126.net/**', lambda r:r.abort())
        page.goto('http://127.0.0.1:8000')
        l=page.locator
        page.wait_for_selector('.poster-item')
        l('#welcome-new').click()
        l('#new-title').fill('年末')
        l('#new-chart').click()
        l('#add-dialog').wait_for(state='hidden')
        assert not dialogs and l('#workspace-name').inner_text()=='年末'
        l('#open-add').click()
        l('#playlist-end').fill('2')
        l('#import').click()
        page.wait_for_function("!document.querySelector('#import-next').disabled")
        l('#add-close').click()
        l('.cover-file').first.set_input_files('materials/spring-head-1.png')
        page.wait_for_function("!!getProjectState().playlist.coverOverrides")
        l('#open-add').click()
        l('#add-tab-manual').click()
        l('#manual-name').fill('手动加入')
        l('#manual-form button').click()
        l('#add-dialog').wait_for(state='hidden')
        l('#open-add').click()
        l('#import-next').click()
        page.wait_for_function("!document.querySelector('#import').disabled")
        l('#add-close').click()
        assert l('.song-name').all_inner_texts()==['曲目1','曲目2','曲目3','手动加入']
        assert '4 项' in l('#workspace-meta').inner_text()
        assert page.evaluate("async()=>Object.keys((await ChartAssets.restore()).coverOverrides)")==['song:1:0']
        l('#history-undo').click()
        page.wait_for_function("document.querySelectorAll('.song').length===3")
        assert l('.song-name').last.inner_text()=='手动加入'
        l('#history-redo').click()
        page.wait_for_function("document.querySelectorAll('.song').length===4")
        song=l('.poster-song').first
        song.fill('改过的名字')
        song.press('Enter')
        assert l('.song-name').first.inner_text()=='改过的名字'
        l('#list-filter').fill('改过')
        assert l('.song:visible').count()==1
        l('#list-filter').fill('')
        l('.song').last.hover()
        l('.delete-action').last.click()
        l('#undo-delete').wait_for()
        assert not l('#status').is_visible()
        l('#poster-title').fill('编辑后的标题')
        l('#poster-title').blur()
        assert not l('#undo-bar').is_visible()
        assert '3 项' in l('#workspace-meta').inner_text()
        assert l('#workspace-name').inner_text()=='编辑后的标题'
        l('#tab-theme').click()
        l('[data-theme=gallery]').click()
        l('#gallery-gap').focus()
        page.keyboard.press('ArrowRight')
        assert l('#gap-value').inner_text()=='1.8%'
        l('#gallery-reset').click()
        assert l('#gap-value').inner_text()=='1.6%'
        l('#zoom-in').click()
        page.mouse.move(680,420)
        before=l('.poster').bounding_box()
        page.keyboard.down('Space')
        page.mouse.down()
        page.mouse.move(680,350,steps=6)
        page.mouse.up()
        page.keyboard.up('Space')
        assert l('.poster').bounding_box()['y'] < before['y'] - 50
        l('#zoom-fit').click()
        l('#fullscreen').click()
        assert l('.is-full').count()==1
        l('#fullscreen').click()
        page.wait_for_selector('.is-full',state='detached')
        print('PASS',engine,'merge, edit sync, delete history, header, spacing, pan and fullscreen',flush=True)
