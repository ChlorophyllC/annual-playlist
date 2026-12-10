"""Undo/redo, keyboard sorting, list filter and per-page count."""
import json
from playwright.sync_api import sync_playwright

# Settings live in tab panels, so activate the tab that owns a control first.
def reveal(page, selector):
    page.evaluate("s => { const panel = document.querySelector(s).closest('.panel-section'); if (panel) document.querySelector(`[aria-controls=\"${panel.id}\"]`).click(); }", selector)
    page.wait_for_timeout(60)
    return selector

def names(page):
    return page.evaluate("[...document.querySelectorAll('#songs .song .song-name')].map(n => n.textContent)")

with sync_playwright() as p:
    for engine in [p.chromium, p.webkit]:
        b = engine.launch(); page = b.new_page(viewport={'width': 1400, 'height': 1100})
        errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto('http://127.0.0.1:8000'); page.wait_for_selector('.poster-item')
        page.evaluate("document.querySelector('#welcome').hidden = true")

        # Per-page count drives the cover grid and is disabled for text pages.
        page.locator(reveal(page, '#poster-per-page')).select_option('20')
        page.wait_for_function("document.querySelectorAll('.poster-item').length === 20")
        page.locator(reveal(page, '#poster-per-page')).select_option('6')
        page.wait_for_function("document.querySelectorAll('.poster-item').length === 6")
        page.locator(reveal(page, '#export-art')).select_option('text')
        page.wait_for_function("document.querySelectorAll('.poster-item').length === 24")
        assert page.locator('#poster-per-page').is_disabled()
        page.locator(reveal(page, '#export-art')).select_option('covers')
        page.locator(reveal(page, '#poster-per-page')).select_option('12')
        page.wait_for_function("document.querySelectorAll('.poster-item').length === 12")

        # Title edit is undoable and redoable, and undo leaves settings alone.
        title = page.locator(reveal(page, '#poster-title'))
        original = title.input_value()
        title.fill('年度之选'); title.blur()
        page.wait_for_function("document.querySelector('.poster-title').textContent === '年度之选'")
        assert not page.locator('#history-undo').is_disabled()
        page.keyboard.press('Control+z')
        page.wait_for_function("document.querySelector('.poster-title').textContent === %s" % json.dumps(original))
        assert page.locator('#poster-per-page').input_value() == '12'
        page.keyboard.press('Control+Shift+z')
        page.wait_for_function("document.querySelector('.poster-title').textContent === '年度之选'")
        page.locator('#history-undo').click()
        page.wait_for_function("document.querySelector('.poster-title').textContent === %s" % json.dumps(original))

        # Ratings are undoable too.
        page.locator(reveal(page, '#rating-enabled')).check()
        box = page.locator('.song .star-slider').first.bounding_box()
        page.mouse.click(box['x'] + box['width'] * .9, box['y'] + box['height'] / 2)
        page.wait_for_function("Object.keys(window.getProjectState().design.ratings).length === 1")
        page.keyboard.press('Control+z')
        page.wait_for_function("Object.keys(window.getProjectState().design.ratings).length === 0")

        # Keyboard sorting moves the focused row and is undoable.
        page.locator('#list-sort-toggle').click()
        before = names(page)
        page.locator('#songs .song .drag-handle').first.focus()
        page.keyboard.press('ArrowDown')
        page.wait_for_function("document.querySelector('#songs .song .song-name').textContent === %s" % json.dumps(before[1]))
        assert names(page)[:2] == [before[1], before[0]]
        page.keyboard.press('Control+z')
        page.wait_for_function("document.querySelector('#songs .song .song-name').textContent === %s" % json.dumps(before[0]))
        page.locator('#songs .song .sort-step').nth(1).click()
        page.wait_for_function("document.querySelector('#songs .song .song-name').textContent === %s" % json.dumps(before[1]))

        # Dragging keeps a full-width mark on screen, the mark never sits on a
        # selection ring, and a drop that changes nothing is not recorded.
        rows = page.locator('#songs .song')
        def drag(x1, y1, x2, y2):
            page.mouse.move(x1, y1); page.mouse.down()
            page.mouse.move(x1 + 8, y1 + 8, steps=3)
            page.mouse.move(x2, y2, steps=6); page.wait_for_timeout(120)
        def mark():
            return page.evaluate("""() => {
              const line = document.querySelector('.drop-line');
              if (!line || line.hidden) return null;
              return {host: line.parentElement.className, width: Math.round(line.getBoundingClientRect().width), hostWidth: Math.round(line.parentElement.getBoundingClientRect().width)};
            }""")
        def rings_on_mark():
            return page.evaluate("""() => {
              const line = document.querySelector('.drop-line');
              if (!line || line.hidden) return [];
              const l = line.getBoundingClientRect();
              return [...document.querySelectorAll('.sort-selected')].flatMap(node => {
                const s = getComputedStyle(node);
                if (s.outlineStyle === 'none') return [];
                const w = parseFloat(s.outlineWidth) || 0, o = parseFloat(s.outlineOffset) || 0;
                const r = node.getBoundingClientRect();
                const hit = l.bottom > r.top - o - w && l.top < r.bottom + o + w && l.right > r.left - o - w && l.left < r.right + o + w;
                return hit ? [node.className] : [];
              });
            }""")
        third, fifth = rows.nth(2).bounding_box(), rows.nth(4).bounding_box()
        drag(third['x'] + 200, third['y'] + third['height'] / 2, fifth['x'] + 200, fifth['y'] + 4)
        single = mark()
        assert single and single['host'] == 'songs' and abs(single['width'] - single['hostWidth']) <= 1, single
        assert rings_on_mark() == []
        page.mouse.up(); page.wait_for_timeout(250)
        moved = names(page)
        assert moved[2] == before[3] and moved[3] == before[2], moved[:5]
        third, second = rows.nth(2).bounding_box(), rows.nth(1).bounding_box()
        drag(third['x'] + 200, third['y'] + third['height'] / 2, second['x'] + 200, second['y'] + second['height'] - 4)
        page.mouse.up(); page.wait_for_timeout(250)
        assert names(page) == moved
        rows.nth(0).locator('.sort-check').click(); rows.nth(1).locator('.sort-check').click()
        page.wait_for_timeout(120)
        first = rows.nth(0).bounding_box()
        drag(first['x'] + 200, first['y'] + first['height'] / 2, first['x'] + 200, first['y'] + first['height'] - 4)
        assert mark() is not None
        assert rings_on_mark() == []
        page.mouse.up(); page.wait_for_timeout(250)

        # The poster shows no insertion line, because a row-wide line means
        # nothing in a grid, but dropping there still reorders.
        cards = page.locator('.poster-item')
        def poster_keys():
            return page.evaluate("[...document.querySelectorAll('.poster-item')].map(n => n.dataset.sortKey)")
        poster_before = poster_keys()
        cards.nth(0).locator('.sort-check').click()
        page.wait_for_timeout(120)
        card, below = cards.nth(0).bounding_box(), cards.nth(4).bounding_box()
        drag(card['x'] + card['width'] / 2, card['y'] + card['height'] / 2, below['x'] + below['width'] / 2, below['y'] + 6)
        assert mark() is None
        page.mouse.up(); page.wait_for_timeout(250)
        poster_after = poster_keys()
        assert poster_after[3] == poster_before[0], (poster_before[:5], poster_after[:5])

        # The filter hides rows and Enter jumps to the first match.
        page.locator('#list-browse').click()
        target = names(page)[7]
        page.locator('#list-filter').fill(target)
        page.wait_for_function("document.querySelectorAll('#songs .song:not([hidden])').length >= 1")
        assert page.locator('#list-filter-info').inner_text().startswith('匹配')
        assert page.locator('#songs .song:not([hidden])').count() < page.locator('#songs .song').count()
        page.locator('#list-filter').press('Enter')
        page.wait_for_function("document.querySelector('#status-text').textContent.includes('已定位到')")
        page.locator('#list-filter').fill('不存在的作品')
        page.wait_for_function("document.querySelectorAll('#songs .song:not([hidden])').length === 0")
        assert '没有匹配' in page.locator('#list-filter-info').inner_text()
        page.locator('#list-filter').fill('')
        page.wait_for_function("document.querySelectorAll('#songs .song:not([hidden])').length === document.querySelectorAll('#songs .song').length")

        # Deleting still offers the undo bar, now backed by the shared history.
        total = page.locator('#songs .song').count()
        row = page.locator('#songs .song').first
        row.hover(); row.locator('.delete-action').click()
        page.wait_for_function("document.querySelectorAll('#songs .song').length === %d" % (total - 1))
        page.wait_for_selector('#undo-bar:not([hidden])')
        page.locator('#undo-delete').click()
        page.wait_for_function("document.querySelectorAll('#songs .song').length === %d" % total)
        page.wait_for_function("document.querySelector('#status-text').textContent.includes('已撤销')")

        assert not [e for e in errors if 'cloudflareinsights' not in e], errors
        print('PASS', engine.name, 'per-page, undo/redo, keyboard sort, filter, delete undo', flush=True)
        b.close()
