import sys
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from football_public_refresh import normalize_schedule, season_year
from football_public_portraits import run as refresh_portraits
from football_player_media import MediaBackoff


class PublicRefreshTests(unittest.TestCase):
    @patch('football_public_portraits.check_storage')
    @patch('football_public_portraits.wikidata_portraits',side_effect=MediaBackoff('maxlag'))
    def test_portrait_backoff_preserves_cursor(self, portraits, storage):
        conn=Mock()
        conn.execute.return_value.fetchone.return_value=None
        conn.execute.return_value.fetchall.return_value=[('Q42',1,2026)]
        refresh_portraits(conn)
        conn.transaction.assert_not_called()
        portraits.assert_called_once_with([('Q42',1,2026)],strict=True)

    def test_season_rollover(self):
        self.assertEqual(season_year(date(2027,6,30)),2026)
        self.assertEqual(season_year(date(2027,7,1)),2027)

    def test_missing_scores_are_unknown_and_kickoff_is_local(self):
        raw={'matches':[{'team1':'A','team2':'B','date':'2026-08-15','time':'15:00'},
                        {'team1':'B','team2':'A','date':'2027-01-10','score':{'ft':[0,1]}}]}
        first,second=normalize_schedule(raw,'Europe/London')
        self.assertIsNone(first['hg'])
        self.assertEqual(first['kickoff'].utcoffset().total_seconds(),3600)
        self.assertEqual(second['hg'],0)

    def test_repeated_pair_cannot_overwrite_a_fixture(self):
        game={'team1':'A','team2':'B','date':'2026-08-15'}
        with self.assertRaises(ValueError):
            normalize_schedule({'matches':[game,game]},'Europe/London')
