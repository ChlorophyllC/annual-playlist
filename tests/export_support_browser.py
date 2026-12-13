"""Check the export invitation on desktop and above the mobile tab bar."""
from playwright.sync_api import sync_playwright
from browser_config import browsers

with sync_playwright() as pw:
    for engine, browser in browsers(pw):
        for mobile in (False, True):
            page = browser.new_page(
                viewport={'width': 360, 'height': 740} if mobile else {'width': 1440, 'height': 900},
                is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
            page.set_default_timeout(10000)
            page.route('https://**', lambda route: route.abort())
            page.route('**/api/cover?*', lambda route: route.abort())
            page.goto('http://127.0.0.1:8000/dist/')
            page.click('#welcome-demo')
            page.wait_for_selector('.poster-item')
            if mobile:
                page.tap('#tab-library')
                page.locator('.site-footer a').first.scroll_into_view_if_needed()
                assert page.is_visible('.site-footer .footer-support a')
            page.click('#tab-export')
            star = page.locator('#status a')
            assert not star.is_visible()
            page.select_option('#export-quality', '1600')
            page.select_option('#export-art', 'text')
            with page.expect_download():
                page.click('#export-button' if mobile else '#export-primary')
            star.wait_for()
            assert star.get_attribute('href') == 'https://github.com/ChlorophyllC/annual-playlist'
            assert star.get_attribute('target') == '_blank'
            assert star.evaluate("""el=>{
                const b=el.getBoundingClientRect();
                const tabs=document.querySelector('.panel__tabs').getBoundingClientRect();
                return b.x>=0 && b.right<=innerWidth && b.top>=0 && b.bottom<=innerHeight &&
                  (innerWidth>=900 || b.bottom<tabs.top) &&
                  document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===el;
            }""")
            page.click('#status-close')
            assert not star.is_visible()
            with page.expect_download():
                page.click('#text-export-button')
            assert page.is_visible('#status') and not star.is_visible()
            page.close()
        print('PASS', engine, 'export invitation on desktop and mobile, tap target and repeat export')
