"""Run with Playwright and Chrome. Serve only repository assets inside an isolated context."""
from collections import Counter
import json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ORIGIN = 'http://127.0.0.1:8123'
ROOT = Path.cwd()
DECK = 'holoca.builder.deck.v1.regression'


def exercise(browser, width, failures):
    context = browser.new_context(viewport={'width': width, 'height': 900}, service_workers='block')
    page = context.new_page()
    page.clock.set_fixed_time('2026-12-12T03:00:00Z')
    page.set_default_timeout(6000)
    stats = Counter()
    errors = []
    mode = {'db': 'ok'}
    page.on('console', lambda msg: print(msg.text[:400]) if '카드 목록 로드 실패' in msg.text else None)
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def route(request):
        url = request.request.url
        parts = urlsplit(url)
        if not url.startswith(ORIGIN + '/'):
            if 'wiki' in url.lower() or 'lichingchester' in url.lower():
                stats['wiki'] += 1
            elif request.request.resource_type in ('image', 'font'):
                stats['media'] += 1
            else:
                stats['external'] += 1
                if '/cardlist/' in parts.path or parts.path.endswith('.json'):
                    stats['external_data'] += 1
            return request.abort()
        path = ROOT / (parts.path.lstrip('/') or 'index.html')
        if path.name == 'official-cards.json':
            stats['db'] += 1
            if mode['db'] != 'ok':
                return request.fulfill(content_type='application/json', body=mode['db'])
        if path.name == 'local-ko-translations.json' and mode.get('translation'):
            return request.abort()
        if not path.resolve().is_relative_to(ROOT) or not path.is_file():
            return request.fulfill(status=404)
        request.fulfill(path=path, content_type='application/javascript' if path.suffix == '.mjs' else None)

    context.route('**/*', route)
    loc = page.locator
    try:
        page.goto(ORIGIN)
        expect(loc('#search')).to_be_enabled()
        assert stats['wiki'] == 0, stats
        for value in ['컴퓨터', 'hBP01-001', 'hBP08-079', 'hBP07-091', 'hBP09-001']:
            loc('#search').fill(value)
            if value == '컴퓨터':
                expect(loc('#cards .card').first).to_be_visible()
            else:
                expect(loc('#cards .card').first).to_contain_text(value)
            if value == 'hBP08-079':
                expect(loc('#cards [data-card-id="2715"]')).to_be_visible()
            if value == 'hBP07-091':
                expect(loc('#cards .card')).to_have_count(2)
                expect(loc('#cards')).to_contain_text('라이브 스태프')
        loc('[data-card-id="2718"]').click()
        expect(loc('#detail-title')).to_contain_text('오오조라')
        loc('.card-qa summary').first.click()
        expect(loc('.card-qa').first).to_contain_text('Q765')
        loc('.detail-printing-compare summary').click()
        expect(loc('.printing-compare-controls select')).to_have_count(2)
        loc('.detail-printing-option').nth(1).click()
        expect(loc('.detail-printing-option').nth(1)).to_have_attribute('aria-pressed', 'true')
        page.keyboard.press('Escape')
        loc('[data-translation-toggle]').first.uncheck()
        loc('[data-card-id="2718"]').click()
        expect(loc('#detail-title')).to_contain_text('大空スバル')
        expect(loc('#detail-content')).to_contain_text('秩序を守る署長')
        page.keyboard.press('Escape')
        loc('[data-translation-toggle]').first.check()
        loc('#search').fill('')
        loc('#library-advanced summary').click()
        loc('#type').select_option('character')
        loc('#bloom-level').select_option('debut')
        loc('#product-type').select_option('booster')
        loc('#product').select_option(index=1)
        expect(loc('#cards .card').first).to_be_visible()
        loc('#product-type').select_option('')
        loc('#product').select_option('')
        loc('#type').select_option('')
        loc('#tag-search').fill('노래')
        for scope in ['owned', 'referenced']:
            loc('#tag-scope').select_option(scope)
            expect(loc('#cards .card').first.locator('.' + scope)).to_be_visible()
        loc('#tag-search').fill('')
        loc('#library-include-previews').check()
        loc('#search').fill('hBP10-098')
        expect(loc('#cards .library-preview-label').first).to_be_visible()
        for invalid in ['{', '[]', '[{"id":"1"}]']:
            mode['db'] = invalid
            loc('#refresh').click()
            expect(loc('#status')).to_contain_text('갱신 실패')
            expect(loc('#search')).to_have_value('hBP10-098')
            expect(loc('#cards .library-preview-label').first).to_be_visible()
        page.reload()
        expect(loc('#status')).to_contain_text('다시 시도')
        mode.update(db='ok', translation=True)
        loc('#refresh').click()
        expect(loc('#search')).to_be_enabled()
        loc('#search').fill('hBP09-001')
        loc('[data-card-id="2718"]').click()
        expect(loc('#detail-content')).to_contain_text('번역 파일')
        mode.clear()
        mode['db'] = 'ok'
        page.goto(ORIGIN + '/deck.html?code=ZUA9A')
        loc('.deck-card').first.click()
        expect(loc('#detail-content .detail-card-number')).to_be_visible()
        page.keyboard.press('Escape')
        loc('#deck-build').click()
        expect(loc('#builder-source')).to_have_attribute('href', __import__('re').compile('ZUA9A'))
        deck = dict(id='regression', name='보존', sourceCode='ZUA9A', oshi_cards={}, cheer_deck={},
                    main_deck={'hBP07-091': 1, 'hBP06-059': 1},
                    printings={'main_deck': {'hBP07-091': {'hBP07-091_C.png': 1},
                                             'hBP06-059': {'hCO03/hBP06-059_SR.png': 1}}})
        saved = json.dumps(deck)
        page.evaluate('([k,v])=>{localStorage.setItem(k,v); localStorage.setItem("holoca.builder.last","regression")}', [DECK, saved])
        page.goto(ORIGIN + '/deck-builder.html')
        expect(loc('#builder-search')).to_be_enabled()
        read = lambda: page.evaluate('k=>localStorage.getItem(k)', DECK)
        assert read() == saved
        expect(loc('#builder-name')).to_have_value('보존')
        loc('#builder-color').select_option('white')
        loc('#builder-search').fill('hBP09-001')
        expect(loc('.builder-add').first).to_be_visible()
        loc('#builder-color').select_option('')
        loc('#builder-type').select_option('support')
        loc('#builder-search').fill('hBP07-091')
        expect(loc('.builder-add')).to_have_count(2)
        loc('.builder-add[data-printing="hBP07-091_S.png"]').click()
        loc('#builder-include-previews').check()
        loc('#builder-search').fill('hBP10-098')
        loc('.builder-add').first.click()
        if loc('button[data-pane="deck"]').is_visible():
            loc('button[data-pane="deck"]').click()
        loc('#builder-analyze').click()
        expect(loc('#analysis-content')).to_contain_text('서포트')
        page.keyboard.press('Escape')
        loc('#save-deck').click()
        page.wait_for_function('k=>JSON.parse(localStorage.getItem(k)).main_deck["hBP07-091"]===2', arg=DECK)
        after = json.loads(read())
        assert after['sourceCode'] == 'ZUA9A' and after['name'] == '보존'
        assert after['printings']['main_deck']['hBP06-059'] == {'hCO03/hBP06-059_SR.png': 1}
        page.reload()
        expect(loc('#builder-search')).to_be_enabled()
        expect(loc('.builder-line[data-number="hBP07-091"]')).to_have_count(2)
        expect(loc('.builder-line[data-number="hBP10-098"]')).to_have_count(1)
        assert json.loads(read()) == after
        expect(loc('.builder-line[data-number="hBP10-098"]')).to_have_attribute('data-printing', next(iter(after['printings']['main_deck']['hBP10-098'])))
        assert 'glory-echo' in next(iter(after['printings']['main_deck']['hBP10-098']))
        assert not errors and not stats['wiki'] and not stats['external_data'], (errors, stats)
    except Exception as error:
        print(page.url, loc('#catalog-status').all_text_contents(), str(error)[:135])
        failures.append(error)
    finally:
        print(width, 'wiki', stats['wiki'], 'blocked', dict(stats), 'errors', errors)
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        failures = []
        for width in [1440, 390]:
            exercise(chrome, width, failures)
        chrome.close()
        if failures:
            raise failures[0]
