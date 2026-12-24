import unittest

from scripts.collect_card_previews import collect_links, collect_products, discover_cards, link_product_dates, parse_card, release_leads, review_candidates


def card(key, text='効果', **metadata):
    return {
        'cardNumber': 'hBP10-001',
        'translations': {'ja': {'name': 'English Name', 'originalSections': [['能力', text]]}},
        'preview': {'id': key, **metadata},
    }


class PreviewCollectionTests(unittest.TestCase):
    def test_discovers_and_deduplicates_only_product_card_links(self):
        html = '''
        <a href="/cards/sample-hbp10-001-c">First</a>
        <a href="/cards/sample-hbp10-001-c?from=list">Duplicate</a>
        <a href="/cards/sample-hbp10-001-sr">Parallel</a>
        <a href="/cards/sample-hbp09-001-c">Other set</a>
        <a href="https://example.org/cards/sample-hbp10-002-c">Other host</a>
        '''
        self.assertEqual(collect_links(html, 'hbp10'), [
            'https://hocg-preview.com/cards/sample-hbp10-001-c',
            'https://hocg-preview.com/cards/sample-hbp10-001-sr',
        ])

    def test_discovers_future_boosters_and_promo_details(self):
        html = """
        <a href="/products/hbp11">Next booster</a>
        <a href="/products/hpr">Promos</a>
        <a href="/cards/sample-hbp11-001-c">Booster card</a>
        <a href="/cards/sample-hpr-200-p">Promo card</a>
        """
        self.assertEqual(collect_products(html), [
            'https://hocg-preview.com/products/hbp11', 'https://hocg-preview.com/products/hpr',
        ])
        self.assertEqual(len(collect_links(html)), 2)

    def test_official_news_adds_promo_leads_without_inventing_card_data(self):
        html = """
        <a href="/news_detail/promo/"><time>2026.12.07</time><p class="text">PRカード配布</p></a>
        <a href="/news_detail/result/"><time>2026.12.07</time><p class="text">大会結果</p></a>
        """
        [lead] = release_leads(html)
        self.assertEqual(lead['kind'], 'distribution')
        self.assertNotIn('releaseDate', lead)

    def test_reads_official_booster_date_from_the_product_row(self):
        html = """
        <li><p class="ttl">ブースターパック 新弾</p>
        <dl><dt>発売日</dt><dd>2027年1月8日(金)</dd></dl>
        <a href="/products/post/new-booster/">MORE</a></li>
        """
        [lead] = release_leads('', html)
        self.assertEqual(lead['releaseDate'], '2027-01-08')
        self.assertEqual(lead['kind'], 'product')

    def test_links_only_an_unambiguous_official_booster_date(self):
        entry = card('next', product='hBP11（新弾）')
        lead = {'kind': 'product', 'title': 'ブースターパック 新弾',
                'releaseDate': '2027-01-08', 'url': 'https://example.test/official'}
        link_product_dates([entry], [lead, lead])
        self.assertNotIn('releaseDate', entry['preview'])
        link_product_dates([entry], [lead])
        self.assertEqual(entry['preview']['releaseDate'], '2027-01-08')

    def test_follows_next_product_link_and_creates_a_promo_candidate(self):
        home = 'https://hocg-preview.com/'
        promo = home + 'cards/sample-hpr-200-p'
        pages = {
            home: '<a href="/products/hbp11">Next booster</a><a href="' + promo + '">Promo</a>',
            home + 'products/hbp11': '<a href="/cards/sample-hbp11-001-c">New printing</a>',
        }
        links, _ = discover_cards(pages.__getitem__)
        self.assertEqual(links, [promo, home + 'cards/sample-hbp11-001-c'])
        html = f"""
        <link rel="canonical" href="{promo}">
        <a class="image-download-link" href="/proxy-cards/hPR/hPR-200_P.png">Image</a>
        <section class="detail-panel">
          <p class="eyebrow">hPR-200 · P</p><h1>Sample Promo</h1>
          <p class="detail-kind-label">イベント</p>
          <section class="detail-section" aria-label="カードの効果">
            <div class="detail-effect"><p>テスト効果。</p></div>
          </section>
          <div class="detail-footer">2027/01/01
            <a class="detail-source-link" href="https://x.com/hololive_OCG/status/123">Official</a>
          </div>
        </section>
        """
        card = parse_card(promo, html)
        self.assertEqual(card['preview']['releaseKind'], 'distribution')
        self.assertNotIn('releaseDate', card['preview'])
        self.assertEqual(card['preview']['id'], 'preview:hpr-200-p')

    def test_retains_printing_identity_and_reports_missing_english_name(self):
        existing = card('base', officialImageKey='official.png')
        incoming = [card('base', text='効果2'), card('parallel')]
        candidates, missing = review_candidates(incoming, [existing], {'効果': '효과'})
        self.assertEqual([entry['status'] for entry in candidates], ['changed', 'new'])
        self.assertEqual(candidates[0]['card']['preview']['officialImageKey'], 'official.png')
        self.assertEqual({entry['text'] for entry in missing}, {'English Name', '効果2'})

    def test_incomplete_result_cannot_be_reported_as_a_full_scan(self):
        with self.assertRaisesRegex(ValueError, 'missing'):
            review_candidates([card('base')], [card('base'), card('parallel')], {})


if __name__ == '__main__':
    unittest.main()


class MovedPreviewTests(unittest.TestCase):
    def test_only_unambiguous_moves_keep_approval(self):
        source = 'https://x.com/hololive_OCG/status/123'
        old = card('stable', sourceUrl=source, dataSourceUrl='old', releaseDate='2026-12-18')
        moved = card('new', sourceUrl=source, dataSourceUrl='new')
        other = card('other', sourceUrl=source, dataSourceUrl='other')
        with self.assertRaisesRegex(ValueError, 'missing'):
            review_candidates([moved, other], [old], {})
        changed, _ = review_candidates([moved], [old], {})
        self.assertEqual(changed[0]['status'], 'changed')
        self.assertEqual(changed[0]['card']['preview'], {**old['preview'], 'dataSourceUrl': 'new'})
