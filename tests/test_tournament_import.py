import json
import unittest

from scripts.export_tournament_decks import meta_records


class TournamentImportTest(unittest.TestCase):
    def test_preserves_ranked_format_and_stage(self):
        for placement, rank in [
            ("Trio Qualifier 1st A Block (team)", 1), ("Qualifier 2nd", 2),
            ("Individual B 3rd", 3), ("Preliminary 4th", 4), ("Trio Finals 5th", 5),
            ("6th (player)", 6), ("Top 8", None),
        ]:
            entry = dict(deck_code="EXAMPLE", placement=placement, event_date="2026-11-10",
                         title="", event="WGP", oshi="", oshi_cards=[], main_deck=[], cheer_deck=[])
            rows = list(meta_records(json.dumps([entry]), set()))
            if rank is None:
                self.assertEqual(rows, [])
            else:
                self.assertEqual((rows[0][0]["rank"], rows[0][0]["placement"]), (rank, placement))
