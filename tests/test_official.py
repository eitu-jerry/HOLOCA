import unittest
from scripts.official_fetch import entries, check_page, image_path


class SearchTest(unittest.TestCase):
    def test_list(self):
        path = '/wp-content/images/cardlist/hBP07/a.png'
        row = f'<li class="object-fit-img"><a href="/cardlist/?id=7&view=image"><img src="{path}"></a></li>'
        self.assertEqual(entries(row), {'7': path})
        for bad in ['', row * 2, row.replace('/cardlist/?', 'https://wrong/cardlist/?')]:
            with self.assertRaises(ValueError):
                entries(bad)
        with self.assertRaises(ValueError):
            image_path('/wp-content/images/cardlist/../a.png')
        with self.assertRaises(ValueError):
            check_page({'7': path}, {}, 2)
        with self.assertRaises(ValueError):
            check_page({'7': path}, {'7': path}, 1)

class VerificationTest(unittest.TestCase):
    def test_incomplete_cache(self):
        from scripts.official_fetch import verify_lists
        sample = {'': {'1': 'a', '2': 'b'}, 'A': {'1': 'a'}, 'B': {'1': 'a', '2': 'b'}}
        self.assertEqual(verify_lists(sample, {'A', 'B'})['1'], ['A', 'B'])
        for bad in [{**sample, 'B': {}}, {**sample, 'B': {'2': 'wrong'}}, {**sample, 'B': {'1': 'a'}}]:
            with self.assertRaises(ValueError):
                verify_lists(bad, {'A', 'B'})

    def test_changed_detail(self):
        from scripts.official_fetch import detail
        with self.assertRaises(ValueError):
            detail('<html>maintenance</html>')

class DetailTest(unittest.TestCase):
    def test_structured_art(self):
        from scripts.official_cards import parse_art
        from scripts.collect_card_previews import Parser
        fragment = '<p><span><img alt="白"><img alt="◇">名　前　0+<span class="tokkou"><img alt="紫+50"></span></span>本文<br>続き</p>'
        stats, ja = parse_art(Parser(fragment).root.one('p'))
        self.assertEqual(ja['name'], '名　前')
        self.assertEqual(ja['effect'], '本文\n続き')
        self.assertEqual(stats['damage'], 0)
        self.assertEqual(stats['costTypes'], ['white', None])
        self.assertEqual(stats['specialTargets'], ['purple'])
        with self.assertRaises(ValueError):
            parse_art(Parser(fragment.replace('0+', '?')).root.one('p'))

    def test_skill(self):
        from scripts.official_cards import parse_skill
        from scripts.collect_card_previews import Parser
        fragment = '<p>[ホロパワー:-2]<span>技名</span>[ターンに1回]効果</p>'
        skill = parse_skill(Parser(fragment).root.one('p'), 'oshiSkill')
        self.assertEqual(skill['cost'], 2)
        self.assertEqual(skill['effect'], '[ターンに1回]効果')
        self.assertEqual(skill['name'], '技名')

    def test_staff_not_unknown(self):
        from scripts.official_cards import parse_card
        path = '/wp-content/images/cardlist/set/test.png'
        sample = f'''<div class="cardlist-Detail_Box"><div class="img"><img src="{path}"></div>
        <h1 class="name">テスト</h1><div class="txt-Inner"><div class="info"><dl>
        <dt>カードタイプ</dt><dd>サポート・スタッフ</dd><dt>レアリティ</dt><dd>C</dd>
        <dt>収録商品</dt><dd>商品</dd><dt>能力テキスト</dt><dd>効果</dd></dl></div>
        <div class="illustrator"><p class="number"><span>hBP07-091</span></p></div></div></div>'''
        self.assertEqual(parse_card('1', path, sample)['cardTypeCode'], 'supportStaff')
        with self.assertRaises(ValueError):
            parse_card('1', path, sample.replace('スタッフ', '不明'))

class CandidateTest(unittest.TestCase):
    def test_no_partial_or_conflicting_candidate(self):
        from scripts.official_build import compare
        card = dict(id='1', cardNumber='hBP01-001', imageUrl='https://hololive-official-cardgame.com/wp-content/images/cardlist/A/a.png',
                    rarityCode='C', cardTypeCode='supportStaff', cardSets=['A'], translations={'ja': {'name': '名', 'abilityText': '効果'}})
        self.assertFalse(compare([card], [card])['errors'])
        for rows in [[], [card, card], [dict(card, id='2')], [dict(card, rarityCode='')], [dict(card, cardTypeCode='unknown')]]:
            self.assertTrue(compare(rows, [card])['errors'])

class ColorsTest(unittest.TestCase):
    def test_single_multicolor_icon(self):
        from scripts.official_cards import colors
        from scripts.collect_card_previews import Parser
        self.assertEqual(colors(Parser('<dd><img alt="青赤"></dd>').root), ['blue', 'red'])

class RecoveryTest(unittest.TestCase):
    def test_retry_and_no_partial_cache(self):
        from scripts import official_fetch as mod
        from unittest.mock import Mock, patch
        from tempfile import TemporaryDirectory
        from pathlib import Path
        with TemporaryDirectory() as tmp, patch.object(mod, 'CACHE', Path(tmp)), patch.object(mod.time, 'sleep') as sleep:
            fetch = mod.Fetch(False)
            fetch.connection = Mock()
            limited = Mock(status=429)
            limited.getheader.return_value = '9'
            malformed = Mock(status=200)
            malformed.read.return_value = b'<html>maintenance</html>'
            fetch.connection.getresponse.side_effect = [limited, malformed]
            with self.assertRaises(ValueError):
                fetch.get('sample', '/cardlist/', mod.detail)
            sleep.assert_any_call(9)
            self.assertFalse((Path(tmp) / 'sample.html').exists())

    def test_resume_ignores_older_generation(self):
        from scripts.official_fetch import reusable
        self.assertFalse(reusable('resume', 100, 200, 10))
        self.assertTrue(reusable('resume', 201, 200, 10))
        self.assertFalse(reusable('full', 201, 200, 10))
        self.assertTrue(reusable('update', 100, 200, 10))

class ApprovalTest(unittest.TestCase):
    def test_invalid_or_unreviewed_candidate_never_replaces_db(self):
        from scripts import official_build as build
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        with TemporaryDirectory() as tmp:
            db = Path(tmp) / 'db.json'
            db.write_text('known good')
            candidate = Path(tmp) / 'candidate.json'
            candidate.write_text('{')
            with patch.object(build, 'DB', db), patch.object(build, 'CANDIDATE', candidate), \
                    patch.object(build, 'build', return_value=('[]', {'errors': ['missing']})), \
                    patch('sys.argv', ['build', 'approve']):
                with self.assertRaisesRegex(ValueError, 'candidate'):
                    build.main()
            self.assertEqual(db.read_text(), 'known good')

    def test_lost_arts_and_qa_block_refresh(self):
        from scripts.official_build import compare
        card = dict(id='1', cardNumber='hBP01-001', imageUrl='https://hololive-official-cardgame.com/wp-content/images/cardlist/A/a.png',
                    rarityCode='C', cardTypeCode='character', colorCodes=['white'], cardSets=['A'],
                    translations={'ja': {'name': '名', 'qa_items': [{'title': 'Q1'}]}}, arts=[{'damage': 0}])
        bad = dict(card, arts=[], translations={'ja': {'name': '名'}})
        self.assertTrue(compare([bad], [card])['errors'])


class RetryTest(unittest.TestCase):
    def test_transient_failure_logs_status_and_waits(self):
        from unittest.mock import Mock, patch
        from scripts.official_fetch import Fetch
        fetch = Fetch(False)
        fetch.connection = Mock()
        fetch.connection.getresponse.return_value = Mock(status=503)
        fetch.connection.getresponse.return_value.getheader.return_value = '7'
        with patch('scripts.official_fetch.time.sleep') as sleep, patch('builtins.print') as log:
            with self.assertRaisesRegex(RuntimeError, '503'):
                fetch.get('retry-test', '/test', lambda _: None)
            self.assertIn('503', str(log.call_args_list))
            self.assertGreater(fetch.connection.request.call_count, 4)
            self.assertIn(7, [c.args[0] for c in sleep.call_args_list])
